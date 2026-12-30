import {configurationController,modelFailure} from './modelRecovery'
import {ModelIssue} from './ModelIssue'
import type {ActionReport} from '../tabs/tabRecovery'
import { Button, MenuButton, Notice, Recovery, RecoveryLayer } from '../ui'
import {useCallback,useEffect,useId,useLayoutEffect,useMemo,useRef,useState,useSyncExternalStore} from 'react'
import {appError,isEffortLevel,isProviderName,isRecord,modelCatalogOutdatedMs,providerNames,unavailableConfiguration,
  type AgentInventoryState,type ChatConfiguration,type ChatModelCatalogSnapshot,type Data,type EffortLevel,type HandoffMode,type ProviderName} from '@mirai/contracts'
import {Icon} from '../Icon'
import type {Session} from '../navigation'
import {t} from '../settings/text'
import {detectedAgents,agentOptionLabel} from '../settings/useAgentInventory'
import {handoffController} from './handoffRecovery'
import {HandoffIssue} from './HandoffIssue'
import {HandoffStatus,latestHandoff,type HandoffAttempt,type HandoffRecovery} from './HandoffStatus'
import {effortLabel,ModelCatalogPanel,PickerAgentMark,type CatalogAgent,type PickerSelection} from './ModelCatalogPanel'
import {PickerHandoffReview,type PickerReview} from './PickerHandoffReview'
import {modelKey,needsEffortRefresh,pickerAgentName,type PickerModel} from './pickerRules'
import {freshModelCatalog,modelCatalogKey,requestModelCatalog,useModelCatalog,type CatalogRevisions} from './useModelCatalog'

type Catalog=CatalogLoad&{models?:PickerModel[];current?:string;currentEffort?:EffortLevel;confirmedAt?:number}
type CatalogLoad={error?:ActionReport;revision?:string}
type Options={session:Session;connected:boolean;inventory?:AgentInventoryState;catalogRevisions?:CatalogRevisions}

export function catalogModels(data:Data,provider:ProviderName):PickerModel[]{
  const confirmed=isRecord(data.effortConfirmedAt)?data.effortConfirmedAt:{}
  return Array.isArray(data.models)?data.models.filter(isRecord).flatMap(entry=>{
    if(typeof entry.value!=='string'||typeof entry.displayName!=='string')return []
    const effortConfirmedAt=Object.hasOwn(confirmed,entry.value)?confirmed[entry.value]:undefined
    return [{provider,value:entry.value,displayName:entry.displayName,description:String(entry.description??''),
      efforts:Array.isArray(entry.efforts)?entry.efforts.filter(isEffortLevel):undefined,
      effortConfirmedAt:typeof effortConfirmedAt==='number'?effortConfirmedAt:undefined,
      defaultEffort:isEffortLevel(entry.defaultEffort)?entry.defaultEffort:undefined,legacy:entry.legacy===true}]
  }):[]
}

function configuration({model,effort}:PickerSelection):ChatConfiguration|undefined{
  return isProviderName(model.provider)?{provider:model.provider,model:model.value,effort}:undefined
}

function switchBlocker(session:Session,attempt?:HandoffAttempt){
  if(attempt?.state==='pending')return t('handoffInProgressBlocker')
  if(attempt?.state==='uncertain')return t('uncertainDeliveryBlocker')
  if(session.pendingRequests.length)return t('pendingRequestBlocker')
  if(session.running)return t('turnInProgressBlocker')
  if(session.queue.items.length)return t('queuedMessageBlocker')
  if(session.tasks.some(task=>task.state==='running'))return t('taskInProgressBlocker')
}

export function useProviderModelPicker({session,connected,inventory,catalogRevisions}:Options){
  const provider=session.provider??'claude'
  const [loads,setLoads]=useState<Partial<Record<ProviderName,CatalogLoad>>>({})
  const snapshots=useModelCatalog(session.target)
  const catalogs=useMemo(()=>{
    const result:Partial<Record<ProviderName,Catalog>>={}
    for(const id of Object.keys(providerNames) as ProviderName[]){
      const local=loads[id],revision=catalogRevisions?.[id]
      const stored=snapshots.get(modelCatalogKey(id,revision))
      const localCurrent=local?.revision===revision?local:undefined
      if(stored&&(revision===undefined||stored.catalogRevision===revision)&&Array.isArray(stored.models))result[id]={
        ...localCurrent,models:catalogModels(stored,id),revision,
        current:typeof stored.current==='string'&&stored.current!=='default'?stored.current:undefined,
        currentEffort:isEffortLevel(stored.currentEffort)?stored.currentEffort:undefined,
        confirmedAt:typeof stored.catalogConfirmedAt==='number'?stored.catalogConfirmedAt:undefined,
      }
      else if(localCurrent)result[id]=localCurrent
    }
    return result
  },[loads,snapshots,catalogRevisions])
  const catalogRequests=useRef(new Set<string>())
  const [open,setOpen]=useState(false)
  const [,updateCatalogAge]=useState(0)
  const [draft,setDraft]=useState<PickerSelection>()
  const [mode,setMode]=useState<HandoffMode>()
  const [review,setReview]=useState<PickerReview>()
  const [initialFilter,setInitialFilter]=useState<string>()
  const [preparing,setPreparing]=useState(false)
  const [controller]=useState(()=>configurationController(session.target,req=>window.mirai!.command(req)))
  const state=useSyncExternalStore(controller.subscribe,controller.snapshot)
  const applying=state.busy
  const [transfer]=useState(()=>handoffController(session.target,req=>window.mirai!.command(req)))
  const delivery=useSyncExternalStore(transfer.subscribe,transfer.snapshot)
  const locked=!!(applying||state.issue||delivery.busy||delivery.issue)
  const [localAttempt,setLocalAttempt]=useState<HandoffAttempt>()
  const [effortLookup,setEffortLookup]=useState<{key:string;loading?:boolean;error?:ActionReport}>()
  const element=useRef<HTMLDivElement|null>(null)
  const preparation=useRef(0)
  const effortRequest=useRef(0)
  const confirmedEffortDemand=useRef<string|undefined>(undefined)
  const reviewId=useRef<string|undefined>(undefined)
  const configurationJob=useRef<Promise<boolean>|null>(null)
  const nextOpen=useRef<HandoffRecovery|undefined>(undefined)
  const [target]=useState(session.target)
  const codexDefault=provider==='codex'&&(!session.model||session.model==='default')
  const resolved=codexDefault?catalogs.codex:undefined
  const actual:ChatConfiguration={provider,model:resolved?.current??session.model??'default',effort:session.effort??resolved?.currentEffort}
  const started=session.events.some(event=>event.kind==='chat.message'||event.kind==='turn.started')
  const currentCatalog=snapshots.get(modelCatalogKey(provider,catalogRevisions?.[provider]))
  const initialIssue=!started&&!session.ended?unavailableConfiguration({model:session.model,effort:session.effort},
    session.initialConfiguration&&!catalogs[provider]?.error?currentCatalog as ChatModelCatalogSnapshot|undefined:undefined,
    inventory?.clients.find(client=>client.id===provider)?.status):undefined
  const issueId=useId()
  const initialError=initialIssue?t(initialIssue==='agent'?'defaultUnavailableAgent':initialIssue==='model'?'defaultUnavailableModel':'defaultUnavailableEffort'):undefined
  const detected=useMemo(()=>detectedAgents(inventory),[inventory])
  const agents:CatalogAgent[]=detected.map(client=>{
    const result=catalogs[client.id]
    const label=providerNames[client.id]
    const identity={id:client.id,label,inventoryStatus:client.status,fullLabel:agentOptionLabel(client)}
    if(client.status!=='ready')return {...identity,state:'unavailable',message:agentOptionLabel(client).slice(providerNames[client.id].length).replace(/^ · /,'')||t('loading')}
    return {...identity,state:result?.models?'ready':result?.error?'error':'loading',
      issue:result?.error,message:result?.error?t('defaultModelCatalogError'):undefined,models:initialIssue&&result?.models&&!result.models.some(row=>row.value==='default')?
        [{provider:client.id,value:'default',displayName:t('defaultFromProvider'),description:''},...result.models]:result?.models,outdated:result?.confirmedAt!==undefined&&Date.now()-result.confirmedAt>=modelCatalogOutdatedMs}
  })
  const makeSelection=(value:ChatConfiguration):PickerSelection=>({
    model:catalogs[value.provider]?.models?.find(model=>model.value===value.model)??{
      provider:value.provider,value:value.model,displayName:(value.provider===provider&&value.model===session.model?session.modelLabel:undefined)??
        (value.model==='default'?t('defaultModel'):value.model),description:'',
    },
    effort:value.effort,
  })
  const confirmed=makeSelection(actual)
  const selection=state.selection?{...makeSelection(state.selection),useAgentDefault:state.selection.useAgentDefault}:draft?{...draft,model:makeSelection(configuration(draft)??actual).model}:confirmed
  const destination=agents.find(agent=>agent.id===selection.model.provider)
  const effortKey=JSON.stringify([modelKey(selection.model),isProviderName(selection.model.provider)?catalogRevisions?.[selection.model.provider]:undefined])
  const currentEffortKey=useRef(effortKey)
  useLayoutEffect(()=>{currentEffortKey.current=effortKey},[effortKey])
  const effortLoading=effortLookup?.key===effortKey&&effortLookup.loading===true
  const effortError=effortLookup?.key===effortKey?effortLookup.error:undefined
  const changed=modelKey(selection.model)!==modelKey(confirmed.model)||selection.effort!==confirmed.effort
  const needsHandoff=started&&selection.model.provider!==confirmed.model.provider
  const savedAttempt=latestHandoff(session.events)
  const attempt=localAttempt&&(!savedAttempt||savedAttempt.id!==localAttempt.id)?localAttempt:savedAttempt
  const blocked=switchBlocker(session,attempt)
  const transferBlocked=attempt?.state==='pending'||attempt?.state==='uncertain'||
    !!(delivery.job?.action==='handoff.confirm'&&(delivery.busy||delivery.issue?.outcome==='unknown'))
  const canOpen=connected&&!session.ended&&!transferBlocked
  const modelAvailable=destination?.models?.some(model=>model.value===selection.model.value)
  const selectionIssue=changed&&(destination?.state==='unavailable'||destination?.state==='error')?destination.message:
    changed&&(!destination||destination.state==='ready'&&!modelAvailable)?t('pickerModelUnavailable'):undefined
  const disabled=preparing||locked||!!destination?.issue||effortLoading||!canOpen||destination?.state!=='ready'||
    !modelAvailable||!!effortError||needsHandoff&&!!blocked
  const restorePickerFocus=useCallback(()=>{
    requestAnimationFrame(()=>{
      if(document.activeElement!==document.body)return
      const popup=element.current
      if(popup?.matches(':popover-open')){
        const button=popup.querySelector<HTMLElement>('.recovery-list :is(.model-issue,.handoff-issue) button')
        if(button)button.focus()
        else popup.querySelector<HTMLElement>('.picker-search input')?.focus()
      }else{
        const action=popup?.closest('.conversation-body')?.querySelector<HTMLElement>('.handoff-issue button,[data-handoff]:enabled')
        if(action)action.focus()
        else (popup?.previousElementSibling as HTMLElement|null)?.focus()
      }
    })
  },[])
  const cancel=useCallback((id:string)=>{void transfer.run('handoff.cancel',{id}).then(()=>restorePickerFocus())},[transfer,restorePickerFocus])
  useEffect(()=>()=>{preparation.current++;effortRequest.current++;if(reviewId.current)cancel(reviewId.current)},[cancel])

  const loadCatalog=useCallback(async(id:ProviderName,retry=false)=>{
    const revision=catalogRevisions?.[id]
    const key=JSON.stringify([id,revision])
    const cached=freshModelCatalog(target,id,revision)
    if(!retry&&cached&&(!codexDefault||id!=='codex'||cached.current))return
    if(catalogRequests.current.has(key))return
    catalogRequests.current.add(key)
    setLoads(previous=>({...previous,[id]:{revision}}))
    try{
      if(!retry)await requestModelCatalog(target,id,revision,'snapshot').catch(()=>undefined)
      await requestModelCatalog(target,id,revision,retry?'retry':'refresh')
    }catch(error){
      setLoads(previous=>previous[id]?.revision!==revision?previous:{...previous,[id]:{revision,error:modelFailure(id,'chat.models',error)}})
    }finally{catalogRequests.current.delete(key)}
  },[target,catalogRevisions,codexDefault])

  useEffect(()=>{
    if(!open||!connected)return
    for(const client of detected)if(client.status==='ready')void loadCatalog(client.id)
  },[open,connected,detected,loadCatalog])
  useEffect(()=>{
    if(connected&&session.initialConfiguration&&!started&&detected.some(client=>client.id===provider&&client.status==='ready'))void loadCatalog(provider)
  },[connected,session.initialConfiguration,started,detected,provider,loadCatalog])

  useEffect(()=>{
    if(!open)return
    const now=Date.now()
    const deadlines=[...Object.values(catalogs).map(row=>row.confirmedAt),selection.model.effortConfirmedAt]
      .flatMap(time=>time===undefined?[]:[time+modelCatalogOutdatedMs-now]).filter(delay=>delay>0).sort((a,b)=>a-b)
    if(!deadlines.length)return
    let timer:ReturnType<typeof setTimeout>|undefined
    let previous=0
    const schedule=()=>{
      const next=deadlines.find(delay=>delay>previous)
      if(next===undefined)return
      timer=setTimeout(()=>{previous=next;updateCatalogAge(value=>value+1);schedule()},next-previous)
    }
    schedule()
    return ()=>clearTimeout(timer)
  },[open,catalogs,selection.model.effortConfirmedAt])

  const discoverEffort=useCallback((model:PickerModel,retry=false,adoptDefault=false)=>{
    const {provider,value}=model
    if(!isProviderName(provider))return
    const token=++effortRequest.current
    const revision=catalogRevisions?.[provider]
    const key=JSON.stringify([modelKey(model),revision])
    setEffortLookup({key,loading:model.efforts===undefined})
    void requestModelCatalog(target,provider,revision,retry?'retry':'refresh',{model:value}).then(data=>{
      if(token!==effortRequest.current||currentEffortKey.current!==key)return
      const result=catalogModels(data,provider).find(item=>item.value===value)
      if(result?.efforts===undefined)throw appError('invalidEffort')
      if(adoptDefault)setDraft(previous=>previous&&modelKey(previous.model)===modelKey(model)&&previous.effort===undefined
        ? {...previous,effort:result.defaultEffort}:previous)
      setEffortLookup(undefined)
    }).catch(error=>{
      if(token===effortRequest.current&&currentEffortKey.current===key)setEffortLookup({key,error:modelFailure(provider,'chat.models',error)})
    })
  },[target,catalogRevisions])

  useEffect(()=>{
    if((!open&&(!session.initialConfiguration||started||!session.effort))||!connected||draft||!modelAvailable||!needsEffortRefresh(confirmed.model)||confirmedEffortDemand.current===effortKey)return
    confirmedEffortDemand.current=effortKey
    discoverEffort(confirmed.model)
  },[open,connected,session.initialConfiguration,session.effort,started,draft,modelAvailable,confirmed.model,effortKey,discoverEffort])

  function focusSearch(){
    requestAnimationFrame(()=>element.current?.querySelector<HTMLInputElement>('.picker-search input')?.focus())
  }
  function leaveReview(){
    preparation.current++
    if(reviewId.current)cancel(reviewId.current)
    reviewId.current=undefined
    setReview(undefined)
    setPreparing(false)
    setMode(undefined)
  }
  function close(){
    element.current?.hidePopover()
  }
  function resetSelection(){
    effortRequest.current++
    confirmedEffortDemand.current=undefined
    setDraft(undefined)
    setEffortLookup(undefined)
    leaveReview()
  }

  function closePicker(){
    setOpen(false)
    if(!controller.snapshot().selection&&!transfer.snapshot().issue)resetSelection()
  }

  function choose(model:PickerModel){
    if(locked)return
    const key=modelKey(model)
    if(key===modelKey(selection.model))return
    effortRequest.current++
    setEffortLookup(undefined)
    const same=key===modelKey(confirmed.model)
    setDraft({model,effort:same?confirmed.effort:model.defaultEffort})
    if(needsEffortRefresh(model))discoverEffort(model,false,!same&&model.efforts===undefined)
  }

  function apply(){
    const choice=configuration(selection)
    if(!choice||configurationJob.current||disabled)return
    const expected={provider,model:session.model??'default',effort:session.effort}
    configurationJob.current=controller.apply(choice,expected,catalogs[choice.provider]?.revision,selection.useAgentDefault).then(ok=>{
      if(ok){resetSelection();close()}
      restorePickerFocus()
      return ok
    }).finally(()=>{configurationJob.current=null})
  }
  async function reviewConfiguration(){
    const restore=state.issue?.outcome==='unchanged'&&state.selection
    if(await controller.review()){resetSelection();close()}
    else if(!controller.snapshot().issue){
      if(restore)setDraft({...makeSelection(restore),useAgentDefault:restore.useAgentDefault})
      else resetSelection()
      if(!open&&canOpen)element.current?.showPopover()
    }
    restorePickerFocus()
  }
  async function resolveTransfer(){
    const token=preparation.current
    const ready=await transfer.recover()
    if(ready){
      if(token!==preparation.current){cancel(ready.id);return}
      const value=makeSelection(ready.choice)
      setDraft(value)
      reviewId.current=ready.id
      setMode(undefined)
      setReview({id:ready.id,resume:ready.resume,selection:value})
      if(!element.current?.matches(':popover-open'))element.current?.showPopover()
    }else if(!transfer.snapshot().issue&&(delivery.job?.action==='handoff.prepare'||delivery.issue?.outcome==='changed')&&!open&&canOpen){
      if(delivery.job?.choice)setDraft(makeSelection(delivery.job.choice))
      element.current?.showPopover()
    }
    restorePickerFocus()
  }
  const transferIssue=delivery.issue&&<HandoffIssue issue={delivery.issue} pending={delivery.result==='pending'} busy={delivery.busy}
    recover={()=>void resolveTransfer()}/>
  const failure=state.issue?<ModelIssue issue={state.issue} busy={applying} recover={()=>void reviewConfiguration()}/>:transferIssue

  async function prepare(value:PickerSelection,chosenMode?:HandoffMode,replace?:string){
    const choice=configuration(value)
    if(!choice||locked)return
    const token=++preparation.current
    setPreparing(true)
    try{
      const response=await transfer.run('handoff.prepare',{...choice,replace},choice,provider)
      if(!response){restorePickerFocus();return}
      if(token!==preparation.current){cancel(response.id);return}
      reviewId.current=response.id
      setMode(chosenMode)
      setReview({id:response.id,resume:response.resume,selection:value})
    }finally{
      if(token===preparation.current)setPreparing(false)
    }
  }

  function openPicker(){
    setOpen(true)
    const recovery=nextOpen.current
    nextOpen.current=undefined
    setInitialFilter(state.selection?.provider??recovery?.attempt.configuration?.provider)
    if(recovery?.attempt.configuration&&recovery.action!=='catalog'){
      const value=makeSelection(recovery.attempt.configuration)
      setDraft(value)
      const replacement=recovery.action==='newConversation'?recovery.attempt.id:undefined
      const chosen=recovery.action==='history'||recovery.action==='summary'?recovery.action:recovery.action==='retrySummary'?'summary':undefined
      void prepare(value,chosen,replacement)
    }
  }

  function submitReview(){
    if(!review||!mode||!reviewId.current||disabled||transfer.snapshot().busy)return
    const choice=configuration(review.selection)
    if(!choice)return
    const id=review.id
    reviewId.current=undefined
    close()
    setLocalAttempt({id,state:'pending',configuration:choice,mode,source:provider})
    void transfer.run('handoff.confirm',{id,mode,catalogRevision:catalogs[choice.provider]?.revision},choice,provider)
      .finally(()=>{setLocalAttempt(undefined);restorePickerFocus()})
  }

  async function recover(recovery:HandoffRecovery){
    if(!connected||locked)return
    if(recovery.action==='check'){
      const {id,configuration,source,state}=recovery.attempt
      await transfer.run(state==='pending'?'handoff.status':'handoff.check',{id},configuration,source)
      restorePickerFocus()
      return
    }
    if(!recovery.attempt.configuration)return
    nextOpen.current=recovery
    element.current?.showPopover()
  }

  const showModel=!codexDefault||actual.model!=='default'
  const summary=[providerNames[actual.provider],showModel&&confirmed.model.displayName,
    actual.effort&&effortLabel(actual.effort)].filter(Boolean).join(' · ')
  const picker=<MenuButton buttonLabel={summary} label={t('pickerTitle')} placement="above" role="dialog"
    menuClassName="model-catalog-menu" className={`composer-chip picker-trigger${initialIssue?' picker-unavailable':''}`} disabled={!canOpen}
    descriptionId={initialError?issueId:undefined} title={initialError??(transferBlocked?blocked:summary)}
    popupRef={popup=>{element.current=popup}} onOpen={openPicker} onClose={closePicker} onEscape={()=>{
      if(!review&&!preparing)return false
      leaveReview()
      focusSearch()
      return true
    }} button={<>{initialIssue&&<span className="picker-issue-icon"><Icon name="alert"/></span>}<PickerAgentMark provider={actual.provider}/><span className="picker-provider">{providerNames[actual.provider]}</span>
      {showModel&&<><span className="picker-dot">·</span><b>{confirmed.model.displayName}</b></>}
      {actual.effort&&<><span className="picker-dot">·</span>
        <span className="picker-trigger-effort">{effortLabel(actual.effort)}</span></>}<Icon name="chevron"/></>}>
    {()=> <RecoveryLayer localSource>
      <ModelCatalogPanel agents={agents} checkingAgents={inventory?.status==='checking'} confirmed={confirmed} selection={selection} initialFilter={initialFilter}
        hidden={!!review} locked={locked} failure={failure} onResetSelection={()=>{if(!locked)resetSelection()}} onSelect={choose} onEffort={(effort:EffortLevel)=>{if(locked)return;setDraft({model:selection.model,effort})}}
        onRetry={id=>{if(isProviderName(id))void loadCatalog(id,true)}} loadingEffort={effortLoading} error={selectionIssue}
        effortOutdated={selection.model.effortConfirmedAt!==undefined&&Date.now()-selection.model.effortConfirmedAt>=modelCatalogOutdatedMs}
        effortIssue={modelAvailable?effortError:undefined}
        onEffortRetry={()=>discoverEffort(selection.model,true,changed&&selection.model.efforts===undefined)}
        onUseDefault={()=>{if(locked)return;effortRequest.current++;setEffortLookup(undefined);setDraft({model:selection.model,useAgentDefault:true})}}
        notice={(needsHandoff||!!blocked&&started)&&<div className="picker-switch-notice" role="status"><span aria-hidden="true">⇄</span><div>
          <strong>{blocked?`${t('switchUnavailablePrefix')} ${blocked}`:t('pickerContextRequired')}</strong>
          {needsHandoff&&<small>{t('pickerDestination',pickerAgentName(selection.model.provider),selection.model.displayName)}</small>}
          {blocked&&<small>{t('switchAfterBlock')}</small>}
        </div></div>}
        action={<Button variant="primary" disabled={!changed||disabled} onClick={()=>{
          if(needsHandoff)void prepare(selection)
          else apply()
        }}>{preparing||applying?t('loading'):t(needsHandoff?'pickerReviewSwitch':'apply')}</Button>}/>
      {review&&<PickerHandoffReview review={review} origin={confirmed} mode={mode} onMode={setMode}
        onBack={()=>{leaveReview();focusSearch()}} onConfirm={submitReview} disabled={disabled} error={blocked?t('switchUnavailablePrefix')+' '+blocked:selectionIssue}/>}
    </RecoveryLayer>}
  </MenuButton>
  const consultationError=!started&&session.initialConfiguration?catalogs[provider]?.error:undefined
  const initialEffort=!started&&session.initialConfiguration&&session.effort&&!draft?effortError:undefined
  const initialFailure=consultationError??initialEffort
  const status=<>{!open&&failure&&<Recovery>{failure}</Recovery>}
    {!open&&!state.issue&&initialError&&<Recovery><div id={issueId} className="composer-configuration-issue">
      <Notice tone="error" actions={<Button size="sm" disabled={!canOpen} onClick={()=>element.current?.showPopover()}>{t('pickerTitle')}</Button>}>
        <span role="alert">{initialError}</span>
      </Notice>
    </div></Recovery>}
    {!open&&!state.issue&&initialFailure&&<Recovery><div className="composer-configuration-query">
      <ModelIssue issue={initialFailure} effort={!!initialEffort&&!consultationError} stale={!!consultationError&&!!catalogs[provider]?.models}
        recover={()=>{if(consultationError)void loadCatalog(provider,true);else discoverEffort(confirmed.model,true)}}/></div></Recovery>}
    {!delivery.issue&&<HandoffStatus attempt={attempt} disabled={!connected||session.ended||!!blocked&&attempt?.state!=='uncertain'&&attempt?.state!=='pending'}
      busy={locked||preparing} onRecover={recovery=>void recover(recovery)}/>}</>
  return {picker,status,configurationJob,transferBlocked,initialIssue:initialIssue||initialFailure||state.issue||applying,openModels:()=>{if(canOpen)element.current?.showPopover()}}
}

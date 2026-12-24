import { Button, MenuButton } from '../ui'
import {useCallback,useEffect,useId,useLayoutEffect,useMemo,useRef,useState} from 'react'
import {ApplicationError,command,isEffortLevel,isProviderName,isRecord,modelCatalogOutdatedMs,modelCatalogRefreshMs,providerNames,unavailableConfiguration,
  type AgentInventoryState,type ChatConfiguration,type ChatModelCatalogSnapshot,type Data,type EffortLevel,type HandoffMode,type ProviderName} from '@mirai/contracts'
import {Icon} from '../Icon'
import type {Session} from '../navigation'
import {t} from '../settings/text'
import {detectedAgents,agentOptionLabel} from '../settings/useAgentInventory'
import {errorText} from '../ui/useAction'
import {HandoffStatus,latestHandoff,type HandoffAttempt,type HandoffRecovery} from './HandoffStatus'
import {effortLabel,ModelCatalogPanel,PickerAgentMark,type CatalogAgent,type PickerSelection} from './ModelCatalogPanel'
import {PickerHandoffReview,type PickerReview} from './PickerHandoffReview'
import {modelKey,pickerAgentName,type PickerModel} from './pickerRules'
import {freshModelCatalog,modelCatalogKey,requestModelCatalog,useModelCatalog,type CatalogRevisions} from './useModelCatalog'

type Catalog=CatalogLoad&{models?:PickerModel[];current?:string;currentEffort?:EffortLevel;confirmedAt?:number}
type CatalogLoad={error?:string;revision?:string}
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

const hasModelSpecificEffort=(provider:string)=>provider==='antigravity'||provider==='opencode'||provider==='copilot'
const needsEffortRefresh=(model:PickerModel)=>model.efforts===undefined
  ? hasModelSpecificEffort(model.provider)
  : model.effortConfirmedAt!==undefined&&Date.now()-model.effortConfirmedAt>=modelCatalogRefreshMs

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
      if(stored&&stored.catalogRevision===revision&&Array.isArray(stored.models))result[id]={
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
  const [applying,setApplying]=useState(false)
  const [checking,setChecking]=useState(false)
  const [error,setError]=useState('')
  const [chatError,setChatError]=useState('')
  const [localAttempt,setLocalAttempt]=useState<HandoffAttempt>()
  const [effortLookup,setEffortLookup]=useState<{key:string;loading?:boolean;error?:string}>()
  const element=useRef<HTMLDivElement|null>(null)
  const preparation=useRef(0)
  const effortRequest=useRef(0)
  const confirmedEffortDemand=useRef<string|undefined>(undefined)
  const reviewId=useRef<string|undefined>(undefined)
  const configurationJob=useRef<Promise<boolean>|null>(null)
  const transferJob=useRef(false)
  const nextOpen=useRef<HandoffRecovery|{action:'review';attempt:HandoffAttempt}|undefined>(undefined)
  const [target]=useState(session.target)
  const request=useCallback((action:string,payload:Data)=>window.mirai!.command(command(action,target,payload)),[target])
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
      message:result?.error,models:initialIssue&&result?.models&&!result.models.some(row=>row.value==='default')?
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
  const selection=draft?{...draft,model:makeSelection(configuration(draft)??actual).model}:confirmed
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
  const transferBlocked=attempt?.state==='pending'||attempt?.state==='uncertain'
  const canOpen=connected&&!session.ended&&!transferBlocked
  const modelAvailable=destination?.models?.some(model=>model.value===selection.model.value)
  const selectionIssue=changed&&(destination?.state==='unavailable'||destination?.state==='error')?destination.message:
    changed&&(!destination||destination.state==='ready'&&!modelAvailable)?t('pickerModelUnavailable'):undefined
  const disabled=preparing||applying||effortLoading||!canOpen||destination?.state!=='ready'||
    !modelAvailable||!!effortError||needsHandoff&&!!blocked
  const cancel=useCallback((id:string)=>{void request('handoff.cancel',{id}).catch(()=>{})},[request])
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
      if(!retry)await requestModelCatalog(target,id,revision,'snapshot')
      await requestModelCatalog(target,id,revision,retry?'retry':'refresh')
    }catch(error){
      setLoads(previous=>previous[id]?.revision!==revision?previous:{...previous,[id]:{revision,error:errorText(error)}})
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
      if(data.catalogRevision!==revision||result?.efforts===undefined)throw Error(t('pickerEffortUnavailable'))
      if(adoptDefault)setDraft(previous=>previous&&modelKey(previous.model)===modelKey(model)&&previous.effort===undefined
        ? {...previous,effort:result.defaultEffort}:previous)
      setEffortLookup(undefined)
    }).catch(error=>{
      if(token===effortRequest.current&&currentEffortKey.current===key)setEffortLookup({key,error:errorText(error)})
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
    setError('')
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
    resetSelection()
  }

  function choose(model:PickerModel){
    const key=modelKey(model)
    if(key===modelKey(selection.model))return
    effortRequest.current++
    setError('')
    setEffortLookup(undefined)
    const same=key===modelKey(confirmed.model)
    setDraft({model,effort:same?confirmed.effort:model.defaultEffort})
    if(needsEffortRefresh(model))discoverEffort(model,false,!same&&model.efforts===undefined)
  }

  function apply(){
    const choice=configuration(selection)
    if(!choice||configurationJob.current||disabled)return
    setError('')
    setApplying(true)
    configurationJob.current=request('chat.configure',{...choice,useAgentDefault:selection.useAgentDefault,catalogRevision:catalogs[choice.provider]?.revision}).then(()=>{
      close()
      return true
    }).catch(error=>{setError(errorText(error));return false}).finally(()=>{
      configurationJob.current=null
      setApplying(false)
    })
  }

  async function prepare(value:PickerSelection,chosenMode?:HandoffMode,replace?:string){
    const choice=configuration(value)
    if(!choice)return
    const token=++preparation.current
    setError('')
    setPreparing(true)
    try{
      const response=await request('handoff.prepare',{...choice,replace})
      if(typeof response.id!=='string')throw Error(t('pickerPreparationError',providerNames[provider]))
      if(token!==preparation.current){cancel(response.id);return}
      reviewId.current=response.id
      setMode(chosenMode)
      setReview({id:response.id,resume:response.resume===true,selection:value})
    }catch(error){
      if(token===preparation.current)setError(errorText(error))
    }finally{
      if(token===preparation.current)setPreparing(false)
    }
  }

  function openPicker(){
    setOpen(true)
    const recovery=nextOpen.current
    nextOpen.current=undefined
    setInitialFilter(recovery?.attempt.configuration?.provider)
    if(recovery?.attempt.configuration&&recovery.action!=='catalog'){
      const value=makeSelection(recovery.attempt.configuration)
      setDraft(value)
      const replacement=recovery.action==='newConversation'?recovery.attempt.id:undefined
      const chosen=recovery.action==='history'||recovery.action==='summary'?recovery.action:undefined
      void prepare(value,chosen,replacement)
    }
  }

  async function confirm(id:string,choice:ChatConfiguration,chosenMode:HandoffMode){
    if(transferJob.current)return
    transferJob.current=true
    setChatError('')
    setLocalAttempt({id,state:'pending',configuration:choice,mode:chosenMode,source:provider})
    try{
      await request('handoff.confirm',{id,mode:chosenMode,catalogRevision:catalogs[choice.provider]?.revision})
    }catch(error){
      cancel(id)
      setChatError(errorText(error))
      if(error instanceof ApplicationError&&error.issue.code==='theConversationOrAccessModeChangedGenerateA'){
        // Prepare a fresh review of the same destination without selecting a mode on the user's behalf.
        nextOpen.current={attempt:{id,state:'rejected',configuration:choice},action:'review'}
        element.current?.showPopover()
      }
    }finally{
      transferJob.current=false
      setLocalAttempt(undefined)
    }
  }

  function submitReview(){
    if(!review||!mode||!reviewId.current||disabled||transferJob.current)return
    const choice=configuration(review.selection)
    if(!choice)return
    reviewId.current=undefined
    close()
    void confirm(review.id,choice,mode)
  }

  async function recover(recovery:HandoffRecovery){
    if(!connected||checking||transferJob.current)return
    setChatError('')
    if(recovery.action==='check'){
      setChecking(true)
      try{
        const value=await request('handoff.check',{id:recovery.attempt.id})
        if(value.state==='uncertain')setChatError(t('destinationDeliveryUnconfirmed'))
      }catch(error){setChatError(errorText(error))}
      finally{setChecking(false)}
      return
    }
    const choice=recovery.attempt.configuration
    if(!choice)return
    if(recovery.action==='retrySummary'){
      if(preparing)return
      setPreparing(true)
      try{
        const value=await request('handoff.prepare',choice)
        if(typeof value.id==='string')await confirm(value.id,choice,'summary')
      }catch(error){setChatError(errorText(error))}
      finally{setPreparing(false)}
      return
    }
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
    {()=> <>
      <ModelCatalogPanel agents={agents} checkingAgents={inventory?.status==='checking'} confirmed={confirmed} selection={selection} initialFilter={initialFilter}
        hidden={!!review} onResetSelection={resetSelection} onSelect={choose} onEffort={(effort:EffortLevel)=>{setError('');setDraft({model:selection.model,effort})}}
        onRetry={id=>{if(isProviderName(id))void loadCatalog(id,true)}} loadingEffort={effortLoading} error={error||selectionIssue}
        effortOutdated={selection.model.effortConfirmedAt!==undefined&&Date.now()-selection.model.effortConfirmedAt>=modelCatalogOutdatedMs}
        effortError={modelAvailable?effortError:undefined}
        onEffortRetry={()=>discoverEffort(selection.model,true,changed&&selection.model.efforts===undefined)}
        onUseDefault={()=>{effortRequest.current++;setEffortLookup(undefined);setDraft({model:selection.model,useAgentDefault:true})}}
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
        onBack={()=>{leaveReview();focusSearch()}} onConfirm={submitReview} disabled={disabled} error={blocked?t('switchUnavailablePrefix')+' '+blocked:error||selectionIssue}/>}
    </>}
  </MenuButton>
  const consultationError=!started&&session.initialConfiguration?catalogs[provider]?.error:undefined
  const status=<>{initialError&&<p id={issueId} className="composer-configuration-issue" role="alert">{initialError}</p>}
    {consultationError&&<div className="composer-configuration-query" role="status">{t('defaultModelCatalogError')} {consultationError} <Button variant="ghost" onClick={()=>void loadCatalog(provider,true)}>{t('pickerRetryCatalog')}</Button></div>}<HandoffStatus attempt={attempt} disabled={!connected||session.ended||!!blocked&&attempt?.state!=='uncertain'}
    busy={checking||preparing} error={attempt?.state==='uncertain'?chatError:undefined} onRecover={recovery=>void recover(recovery)}/>
    {chatError&&attempt?.state!=='uncertain'&&<p className="chat-note composer-error" role="alert">{chatError}</p>}</>
  return {picker,status,configurationJob,transferBlocked,initialIssue}
}

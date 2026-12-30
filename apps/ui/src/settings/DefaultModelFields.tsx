import {Button,LoadingStatus} from '../ui'
import {DefaultModelCatalog} from './DefaultModelCatalog'
import {useEffect,useRef,useState} from 'react'
import {isEffortLevel,unavailableConfiguration,type ChatModelCatalogSnapshot,type ProviderName} from '@mirai/contracts'
import {defaultModelKey,defaultEffortKey} from '../../../../packages/contracts/src/catalog'
import {catalogModels} from '../chat/ProviderModelPicker'
import {hasModelSpecificEffort,needsEffortRefresh,orderedEfforts} from '../chat/pickerRules'
import {modelCatalogKey,requestModelCatalog,useModelCatalog} from '../chat/useModelCatalog'
import {catalogFailure,confirmedEfforts} from './catalogRecovery'
import {CatalogFailure} from './CatalogFailure'
import type {ActionReport} from '../tabs/tabRecovery'
import {ResetAction} from './settingsReset'
import {updateSettings,useProfile} from './profile'
import {t} from './text'
import type {useAgentInventory} from './useAgentInventory'

export function DefaultModelFields({provider,agents,version,onValidity,allowReset=false,onModelLabel}:{version?:string;allowReset?:boolean;onModelLabel?:(label:string|undefined)=>void;provider:ProviderName;agents:ReturnType<typeof useAgentInventory>;onValidity?:(valid:boolean)=>void}){
  const {target,catalogRevisions,inventory}=agents
  const revision=catalogRevisions?.[provider]
  const agentStatus=inventory?.clients.find(client=>client.id===provider)?.status
  const ready=agentStatus==='ready'
  const {values,autosaves,pending}=useProfile(),modelKey=defaultModelKey(provider),effortKey=defaultEffortKey(provider)
  const model=typeof values[modelKey]==='string'?String(values[modelKey]):'default'
  const effort=isEffortLevel(values[effortKey])?values[effortKey]:'default'
  const snapshots=useModelCatalog(target),data=snapshots.get(modelCatalogKey(provider,revision))
  const models=data?catalogModels(data,provider):[]
  const effective=typeof data?.current==='string'&&data.current!=='default'?data.current:undefined
  const selected=models.find(row=>row.value===(model==='default'?effective??'default':model))
  const modelLabel=model==='default'?undefined:selected?.displayName??model
  useEffect(()=>onModelLabel?.(modelLabel),[modelLabel,onModelLabel])
  const defaultRow=models.find(row=>row.value===(effective??'default'))
  const key=JSON.stringify([target,provider,revision])
  const [load,setLoad]=useState<{key:string;loading?:boolean;error?:ActionReport}>()
  const [selectionFailure,setSelectionFailure]=useState<{scope:string;value:string;issue:ActionReport}>()
  const [retry,setRetry]=useState(0)
  const changeGeneration=useRef(0)
  const [choosing,setChoosing]=useState<'checking'|'saving'>()
  const busy=allowReset&&!!(pending[modelKey]||pending[effortKey]||pending['mirai.sessions.defaultAgent'])||agents.checking||!!choosing||autosaves.sessions?.phase==='saving'
  const [effortRetry,setEffortRetry]=useState(0)
  const [effortLoad,setEffortLoad]=useState<{key:string;loading?:boolean;error?:ActionReport}>()
  const status=load?.key===key?load:undefined
  const effortTarget=selected?.value,effortScope=JSON.stringify([key,effortTarget])
  const specificEffort=hasModelSpecificEffort(provider)
  const needsEfforts=!!selected?.value&&specificEffort&&needsEffortRefresh(selected)
  const effortStatus=effortLoad?.key===effortScope?effortLoad:undefined

  useEffect(()=>{
    setChoosing(undefined)
    setSelectionFailure(undefined)
    if(!target||!ready)return
    let active=true
    setLoad(old=>({key,loading:true,error:old?.key===key?old.error:undefined}))
    void (async()=>{
      try{
        if(!retry)await requestModelCatalog(target,provider,revision,'snapshot').catch(()=>{})
        await requestModelCatalog(target,provider,revision,retry?'retry':'refresh')
        if(active)setLoad({key})
      }catch(error){if(active)setLoad(old=>({key,error:catalogFailure(provider,error,old?.error)}))}
    })()
    return ()=>{active=false;changeGeneration.current++}
  },[target,ready,key,provider,revision,retry])
  useEffect(()=>{
    if(!target||!ready||!needsEfforts||!effortTarget)return
    let active=true
    setEffortLoad(old=>({key:effortScope,loading:true,error:old?.key===effortScope?old.error:undefined}))
    void requestModelCatalog(target,provider,revision,effortRetry?'retry':'refresh',{model:effortTarget}).then(reply=>{
      if(!active)return
      const row=catalogModels(reply,provider).find(item=>item.value===effortTarget)
      confirmedEfforts(row)
      setEffortLoad({key:effortScope})
    }).catch(error=>{if(active)setEffortLoad(old=>({key:effortScope,error:catalogFailure(provider,error,old?.error)}))})
    return ()=>{active=false}
  },[target,ready,needsEfforts,effortTarget,effortScope,provider,revision,effortRetry])

  const levels=orderedEfforts(selected?.efforts??[]).filter(value=>value!=='default')
  const modelDefaultName=defaultRow?.displayName??effective
  const effortDefault=model==='default'&&isEffortLevel(data?.currentEffort)?data.currentEffort:selected?.defaultEffort
  const loading=ready&&(!status||status.loading)
  const modelInList=model==='default'||models.some(row=>row.value===model)
  const issue=unavailableConfiguration({model,effort},status?.error?undefined:data as ChatModelCatalogSnapshot|undefined,agentStatus)
  const rejected=selectionFailure?.scope===effortScope?selectionFailure:undefined
  const valid=!rejected&&ready&&!busy&&!issue&&(model==='default'||modelInList&&!loading&&!status?.error)&&(effort==='default'||levels.includes(effort))
  useEffect(()=>onValidity?.(valid),[onValidity,valid])

  async function chooseModel(value:string){
    if(busy)return
    const generation=++changeGeneration.current
    try{
      const id=value==='default'?effective??'default':value
      let row=models.find(item=>item.value===id)
      if(effort!=='default'&&target&&specificEffort&&(!row||needsEffortRefresh(row))){
        setChoosing('checking')
        try{
          const reply=await requestModelCatalog(target,provider,revision,rejected?'retry':'refresh',{model:id})
          row=confirmedEfforts(catalogModels(reply,provider).find(item=>item.value===id))
        }catch(error){
          if(generation===changeGeneration.current)setSelectionFailure({scope:effortScope,value,issue:catalogFailure(provider,error,rejected?.issue)})
          return
        }
      }
      if(generation!==changeGeneration.current)return
      setSelectionFailure(undefined)
      const nextEffort=effort==='default'||row?.efforts?.includes(effort)?effort:'default'
      setChoosing('saving')
      await updateSettings({[modelKey]:value,...nextEffort!==effort&&{[effortKey]:nextEffort==='default'?undefined:nextEffort}})
    }finally{if(generation===changeGeneration.current)setChoosing(undefined)}
  }
  const resetKeys=model!=='default'&&effort!=='default'&&!defaultRow?.efforts?.includes(effort)?[modelKey,effortKey]:[modelKey]
  function unavailable(kind:'model'|'effort'){
    return issue===kind&&<div data-unavailable={kind}>
      <p role="alert">{t(kind==='model'?'defaultUnavailableModel':'defaultUnavailableEffort')}</p>
      {allowReset&&<Button size="sm" aria-disabled={!!loading} onClick={()=>{if(!loading)setRetry(value=>value+1)}}>{t('refresh')}</Button>}
    </div>
  }
  const modelError=unavailable('model')
  const effortError=unavailable('effort')
  return <DefaultModelCatalog version={version} provider={provider} models={models} model={model} defaultName={modelDefaultName}
    effort={effort} levels={levels} defaultEffort={effortDefault} disabled={busy||!ready||allowReset&&!!(loading||status?.error)} effortBlocked={allowReset&&!!(issue==='model'||needsEfforts&&(effortStatus?.error||effortStatus?.loading))} loading={!!loading}
    onModel={value=>void chooseModel(value)}
    onEffort={value=>{setSelectionFailure(undefined);void updateSettings({[effortKey]:value==='default'?undefined:value})}}
    recovery={status?.error?<CatalogFailure settings={allowReset} issue={status.error} busy={loading} retry={()=>setRetry(value=>value+1)}/>:
      rejected?<CatalogFailure settings={allowReset} effort issue={rejected.issue} busy={busy} retry={()=>void chooseModel(rejected.value)}/>:
      needsEfforts&&effortStatus?.error?<CatalogFailure settings={allowReset} effort issue={effortStatus.error} busy={effortStatus.loading} retry={()=>setEffortRetry(value=>value+1)}/>:null}
    modelReset={allowReset&&<ResetAction keys={resetKeys} label={t('defaultModel')} disabled={busy}/>}
    effortReset={allowReset&&<ResetAction keys={[effortKey]} label={t('defaultReasoning')} disabled={busy}/>}
    modelStatus={<>
      {modelError}
      {loading&&!models.length&&<LoadingStatus label={t('defaultModelLoading')}/>}
    </>}
    effortStatus={<>
      {effortError}
      {(choosing==='checking'||needsEfforts&&effortStatus?.loading&&!levels.length)&&<LoadingStatus key={effortScope} label={t('defaultReasoningLoading')}/>}
    </>}/>
}

// Start discovering models while the first step is visible. The picker shares
// these requests and snapshots, including any in-flight effort probe.
export function usePreloadDefaultModels({target,inventory,catalogRevisions}:ReturnType<typeof useAgentInventory>){
  useEffect(()=>{
    if(!target)return
    let active=true
    const providers=inventory?.clients.filter(client=>client.status==='ready').map(client=>client.id)??[]
    for(const provider of providers)void (async()=>{
      const revision=catalogRevisions?.[provider]
      await requestModelCatalog(target,provider,revision,'snapshot').catch(()=>{})
      if(!active)return
      const reply=await requestModelCatalog(target,provider,revision,'refresh')
      if(!active||!hasModelSpecificEffort(provider))return
      const models=catalogModels(reply,provider)
      // Bound speculative work even when the provider advertises hundreds of models.
      models.sort((a,b)=>Number(b.value===reply.current)-Number(a.value===reply.current))
      const pending=models.filter(needsEffortRefresh)
      for(const model of pending.slice(0,2)){
        if(!active)return
        await requestModelCatalog(target,provider,revision,'refresh',{model:model.value}).catch(()=>{})
      }
    })().catch(()=>{})
    return ()=>{active=false}
  },[target,inventory,catalogRevisions])
}

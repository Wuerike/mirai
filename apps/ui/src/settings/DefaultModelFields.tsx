import {Button,LoadingStatus} from '../ui'
import {DefaultModelCatalog} from './DefaultModelCatalog'
import {useEffect,useRef,useState} from 'react'
import {isEffortLevel,modelCatalogRefreshMs,unavailableConfiguration,type ChatModelCatalogSnapshot,type ProviderName} from '@mirai/contracts'
import {defaultModelKey,defaultEffortKey} from '../../../../packages/contracts/src/catalog'
import {catalogModels} from '../chat/ProviderModelPicker'
import {orderedEfforts} from '../chat/pickerRules'
import {modelCatalogKey,requestModelCatalog,useModelCatalog} from '../chat/useModelCatalog'
import {errorText} from '../ui/useAction'
import {ResetAction} from './settingsReset'
import {updateSettings,useProfile} from './profile'
import {t} from './text'
import type {useAgentInventory} from './useAgentInventory'

export function DefaultModelFields({provider,agents,version,onValidity,allowReset=false,onModelLabel}:{version?:string;allowReset?:boolean;onModelLabel?:(label:string|undefined)=>void;provider:ProviderName;agents:ReturnType<typeof useAgentInventory>;onValidity?:(valid:boolean)=>void}){
  const {target,catalogRevisions,inventory}=agents
  const revision=catalogRevisions?.[provider]
  const agentStatus=inventory?.clients.find(client=>client.id===provider)?.status
  const ready=agentStatus==='ready'
  const {values,autosaves}=useProfile(),modelKey=defaultModelKey(provider),effortKey=defaultEffortKey(provider)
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
  const [load,setLoad]=useState<{key:string;loading?:boolean;error?:string}>()
  const [retry,setRetry]=useState(0)
  const changeGeneration=useRef(0)
  const [choosing,setChoosing]=useState<'checking'|'saving'>()
  const busy=agents.checking||!!choosing||autosaves.sessions?.phase==='saving'
  const [effortRetry,setEffortRetry]=useState(0)
  const [effortLoad,setEffortLoad]=useState<{key:string;loading?:boolean;error?:string}>()
  const status=load?.key===key?load:undefined
  const effortTarget=selected?.value,effortScope=JSON.stringify([key,effortTarget])
  const specificEffort=provider==='antigravity'||provider==='opencode'||provider==='copilot'
  const needsEfforts=!!effortTarget&&specificEffort&&(selected?.efforts===undefined||selected.effortConfirmedAt!==undefined&&Date.now()-selected.effortConfirmedAt>=modelCatalogRefreshMs)
  const effortStatus=effortLoad?.key===effortScope?effortLoad:undefined

  useEffect(()=>{
    setChoosing(undefined)
    if(!target||!ready)return
    let active=true
    setLoad({key,loading:true})
    void (async()=>{
      try{
        if(!retry)await requestModelCatalog(target,provider,revision,'snapshot')
        await requestModelCatalog(target,provider,revision,retry?'retry':'refresh')
        if(active)setLoad({key})
      }catch(error){if(active)setLoad({key,error:errorText(error)})}
    })()
    return ()=>{active=false;changeGeneration.current++}
  },[target,ready,key,provider,revision,retry])
  useEffect(()=>{
    if(!target||!ready||!needsEfforts||!effortTarget)return
    let active=true
    setEffortLoad({key:effortScope,loading:true})
    void requestModelCatalog(target,provider,revision,effortRetry?'retry':'refresh',{model:effortTarget}).then(reply=>{
      if(!active)return
      const row=catalogModels(reply,provider).find(item=>item.value===effortTarget)
      setEffortLoad({key:effortScope,error:row?.efforts===undefined?t('pickerEffortUnavailable'):undefined})
    }).catch(error=>{if(active)setEffortLoad({key:effortScope,error:errorText(error)})})
    return ()=>{active=false}
  },[target,ready,needsEfforts,effortTarget,effortScope,provider,revision,effortRetry])

  const levels=orderedEfforts(selected?.efforts??[]).filter(value=>value!=='default')
  const modelDefaultName=defaultRow?.displayName??effective
  const effortDefault=model==='default'&&isEffortLevel(data?.currentEffort)?data.currentEffort:selected?.defaultEffort
  const loading=ready&&(!status||status.loading)
  const modelInList=model==='default'||models.some(row=>row.value===model)
  const issue=unavailableConfiguration({model,effort},status?.error?undefined:data as ChatModelCatalogSnapshot|undefined,agentStatus)
  const valid=ready&&!busy&&!issue&&(model==='default'||modelInList&&!loading&&!status?.error)&&(effort==='default'||levels.includes(effort))
  useEffect(()=>onValidity?.(valid),[onValidity,valid])

  async function chooseModel(value:string){
    if(busy)return
    const generation=++changeGeneration.current
    try{
      const id=value==='default'?effective??'default':value
      let row=models.find(item=>item.value===id)
      if(effort!=='default'&&row&&row.efforts===undefined&&target&&specificEffort){
        setChoosing('checking')
        try{const reply=await requestModelCatalog(target,provider,revision,'refresh',{model:id});row=catalogModels(reply,provider).find(item=>item.value===id)}catch{}
      }
      if(generation!==changeGeneration.current)return
      const nextEffort=effort==='default'||row?.efforts?.includes(effort)?effort:'default'
      setChoosing('saving')
      await updateSettings({[modelKey]:value,...nextEffort!==effort&&{[effortKey]:nextEffort==='default'?undefined:nextEffort}})
    }finally{if(generation===changeGeneration.current)setChoosing(undefined)}
  }
  const resetKeys=model!=='default'&&effort!=='default'&&!defaultRow?.efforts?.includes(effort)?[modelKey,effortKey]:[modelKey]
  const modelError=issue==='model'&&<p role="alert">{t('defaultUnavailableModel')}</p>
  const effortError=issue==='effort'&&<p role="alert">{t('defaultUnavailableEffort')}</p>
  return <DefaultModelCatalog version={version} provider={provider} models={models} model={model} defaultName={modelDefaultName}
    effort={effort} levels={levels} defaultEffort={effortDefault} disabled={busy||!ready} loading={!!loading}
    onModel={value=>void chooseModel(value)}
    onEffort={value=>void updateSettings({[effortKey]:value==='default'?undefined:value})}
    modelReset={allowReset&&<ResetAction keys={resetKeys} label={t('defaultModel')} disabled={busy}/>}
    effortReset={allowReset&&<ResetAction keys={[effortKey]} label={t('defaultReasoning')} disabled={busy}/>}
    modelStatus={<>
      {modelError}
      {loading&&!models.length&&<LoadingStatus label={t('defaultModelLoading')}/>}
      {status?.error&&<div role="alert" className="save-failure">{t('defaultModelCatalogError')} {status.error} <Button variant="ghost" onClick={()=>setRetry(value=>value+1)}>{t('retryProjectPreparation')}</Button></div>}
    </>}
    effortStatus={<>
      {effortError}
      {(choosing==='checking'||needsEfforts&&effortStatus?.loading&&!levels.length)&&<LoadingStatus key={effortScope} label={t('defaultReasoningLoading')}/>}
      {effortStatus?.error&&<div role="alert" className="save-failure">{effortStatus.error} <Button variant="ghost" onClick={()=>setEffortRetry(value=>value+1)}>{t('retryProjectPreparation')}</Button></div>}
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
      if(!active||provider!=='antigravity'&&provider!=='opencode'&&provider!=='copilot')return
      const models=catalogModels(reply,provider)
      // Bound speculative work even when the provider advertises hundreds of models.
      models.sort((a,b)=>Number(b.value===reply.current)-Number(a.value===reply.current))
      const pending=models.filter(model=>model.efforts===undefined||
        model.effortConfirmedAt!==undefined&&Date.now()-model.effortConfirmedAt>=modelCatalogRefreshMs)
      for(const model of pending.slice(0,2)){
        if(!active)return
        await requestModelCatalog(target,provider,revision,'refresh',{model:model.value}).catch(()=>{})
      }
    })().catch(()=>{})
    return ()=>{active=false}
  },[target,inventory,catalogRevisions])
}

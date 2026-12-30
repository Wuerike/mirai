import {command,providerNames,type AgentClient,type AgentInventoryState,type ProviderName,type Target} from '@mirai/contracts'
import {useCallback,useEffect,useEffectEvent,useMemo,useRef,useState} from 'react'
import {checkedInventory,detectionIssue,checkAgents} from './agentDetection'
import type {ActionReport} from '../tabs/tabRecovery'
import {t} from './text'
import type {CatalogRevisions} from '../chat/useModelCatalog'

interface Snapshot {
  scope: {key:string}
  inventory?: AgentInventoryState
  completed?: {inventory:AgentInventoryState;catalogRevisions?:CatalogRevisions}
  checking: boolean
  catalogRevisions?: CatalogRevisions
  error?: boolean
  issue?:ActionReport
  statusIssue?:ActionReport
}

export function useAgentInventory(target:Target|undefined,key:string|undefined,watch:boolean,distribution?:string) {
  // A reconnect starts a new lifetime even when the environment key is the same.
  const scope=useMemo(()=>key?{key}:undefined,[key])
  const [state,setState]=useState<Snapshot>()
  const current=state?.scope===scope?state:undefined

  const activeDetection=useRef<typeof scope>(undefined)
  const environment=distribution&&target?target.environmentId+':wsl:'+distribution:target?.environmentId
  const detect=useCallback(async()=>{
    if(!scope||!target||!environment||activeDetection.current===scope)return
    activeDetection.current=scope
    setState(previous=>({
      ...(previous?.scope===scope?previous:{scope}),checking:true,error:undefined,
    }))
    try{
      const reply=await checkAgents(window.mirai!.command(command('providers.detect',target)),30000)
      const inventory=checkedInventory(reply.inventory,environment)
      setState(previous=>{
        if(previous?.scope!==scope)return previous
        if(older(previous.inventory,inventory))return {...previous,checking:false}
        const catalogRevisions=revisions(previous.catalogRevisions,reply.catalogRevisions as CatalogRevisions|undefined)
        return {...previous,checking:false,inventory,catalogRevisions,completed:{inventory,catalogRevisions},
          issue:detectionIssue('providers.detect',{inventory},previous.issue),statusIssue:undefined}
      })
    }catch(error){
      setState(previous=>previous?.scope===scope?{...previous,checking:false,error:true,
        issue:detectionIssue('providers.detect',{error},previous.issue)}:previous)
    }finally{if(activeDetection.current===scope)activeDetection.current=undefined}
  },[scope,target,environment])
  const detectOnEntry=useEffectEvent(detect)
  useEffect(()=>{if(scope)void detectOnEntry()},[scope])

  const interval=watch||current?.checking||current?.inventory?.status==='checking'?260:1000
  useEffect(()=>{
    if(!scope||!target||!environment)return
    let active=true,failures=0,timer:ReturnType<typeof setTimeout>
    const refresh=async()=>{
      try{
        const reply=await checkAgents(window.mirai!.command(command('providers.status',target)),5000)
        if(!active)return
        const snapshot=reply.inventory===null?null:checkedInventory(reply.inventory,environment)
        failures=0
        setState(previous=>{
          if(previous?.scope!==scope)return previous
          if(snapshot&&older(previous.inventory,snapshot))return previous
          const inventory=snapshot&&(!previous.inventory||snapshot.generation!==previous.inventory.generation||
            snapshot.status!==previous.inventory.status||snapshot.clients.length!==previous.inventory.clients.length)?snapshot:previous.inventory
          const catalogRevisions=revisions(previous.catalogRevisions,reply.catalogRevisions as CatalogRevisions|undefined)
          if(inventory===previous.inventory&&catalogRevisions===previous.catalogRevisions)
            return previous.statusIssue?{...previous,statusIssue:undefined}:previous
          const completed=inventory&&inventory.status!=='checking'?{inventory,catalogRevisions}:previous.completed
          const updated=inventory&&inventory!==previous.inventory&&inventory.status!=='checking'
          return {...previous,inventory,completed,catalogRevisions,error:updated?undefined:previous.error,statusIssue:undefined,
            issue:updated?detectionIssue('providers.status',{inventory},previous.issue):previous.issue}
        })
      }catch(error){
        if(!active)return
        if(++failures>=2)setState(previous=>previous?.scope===scope&&!previous.statusIssue?{...previous,
          statusIssue:detectionIssue('providers.status',{error},previous.statusIssue)}:previous)
      }
      if(active)timer=setTimeout(()=>void refresh(),failures>=2?3000:interval)
    }
    void refresh()
    return ()=>{active=false;clearTimeout(timer)}
  },[scope,target,interval,environment])

  return {target,completed:current?.error?undefined:current?.completed,
    inventory:current?.error?undefined:current?.inventory,catalogRevisions:current?.catalogRevisions,detect,
    checking:!!scope&&(!current||current.checking||!current.error&&current.inventory?.status==='checking'),
    ...((current?.issue??current?.statusIssue)&&{issue:current?.issue??current?.statusIssue}),
    error:current?.error?t('guideDetectionHint'):''}
}

function revisions(previous:CatalogRevisions|undefined,next:CatalogRevisions|undefined){
  if(!next||previous&&providers.every(id=>previous[id]===next[id]))return previous
  return next
}

function older(previous:AgentInventoryState|undefined,next:AgentInventoryState) {
  if(!previous||previous.environmentId!==next.environmentId)return false
  if(previous.generation!==next.generation)return previous.generation>next.generation
  return next.status==='checking'&&(previous.status!=='checking'||previous.clients.length>next.clients.length)
}

const providers=Object.keys(providerNames) as ProviderName[]
type AgentOption={id:ProviderName;status?:AgentClient['status']}

export const selectableAgent=(client:AgentOption)=>client.status==='ready'||client.status==='login'

export function detectedAgents(inventory?:AgentInventoryState) {
  return inventory?.clients.filter(selectableAgent)??[]
}

export function agentOptions(inventory?:AgentInventoryState):AgentOption[]{
  return providers.map(id=>inventory?.clients.find(client=>client.id===id)??{id})
}

const statusLabels={login:'agentSetupLoginPending',missing:'agentOptionMissing',
  incompatible:'agentOptionIncompatible',failed:'agentOptionFailed'} as const

export function agentOptionLabel(client:AgentOption){
  const label=providerNames[client.id]
  return client.status&&client.status!=='ready'?`${label} · ${t(statusLabels[client.status])}`:label
}

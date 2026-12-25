import {command,providerNames,type AgentClient,type AgentInstallation,type AgentInventoryState,type ProviderName,type Target} from '@mirai/contracts'
import {useCallback,useEffect,useEffectEvent,useMemo,useState} from 'react'
import {errorText} from '../ui/useAction'
import {t} from './text'
import type {CatalogRevisions} from '../chat/useModelCatalog'

interface Snapshot {
  scope: {key:string}
  inventory?: AgentInventoryState
  completed?: {inventory:AgentInventoryState;catalogRevisions?:CatalogRevisions}
  installations: AgentInstallation[]
  checking: boolean
  catalogRevisions?: CatalogRevisions
  error?: unknown
}

export function useAgentInventory(target:Target|undefined,key:string|undefined,watch:boolean) {
  // A reconnect starts a new lifetime even when the environment key is the same.
  const scope=useMemo(()=>key?{key}:undefined,[key])
  const [state,setState]=useState<Snapshot>()
  const current=state?.scope===scope?state:undefined

  const detect=useCallback(async()=>{
    if(!scope||!target)return
    setState(previous=>({
      ...(previous?.scope===scope?previous:{scope,installations:[]}),checking:true,error:undefined,
    }))
    try{
      const reply=await window.mirai!.command(command('providers.detect',target))
      const inventory=reply.inventory as AgentInventoryState
      setState(previous=>{
        if(previous?.scope!==scope)return previous
        if(older(previous.inventory,inventory))return {...previous,checking:false}
        const catalogRevisions=revisions(previous.catalogRevisions,reply.catalogRevisions as CatalogRevisions|undefined)
        return {...previous,checking:false,inventory,catalogRevisions,completed:{inventory,catalogRevisions}}
      })
    }catch(error){
      setState(previous=>previous?.scope===scope?{...previous,checking:false,error}:previous)
    }
  },[scope,target])
  const detectOnEntry=useEffectEvent(detect)
  useEffect(()=>{if(scope)void detectOnEntry()},[scope])

  const interval=watch||current?.checking||current?.inventory?.status==='checking'||
    current?.installations.some(operation=>operation.status==='installing')?260:1000
  useEffect(()=>{
    if(!scope||!target)return
    let active=true,timer:ReturnType<typeof setTimeout>
    const refresh=async()=>{
      try{
        const reply=await window.mirai!.command(command('providers.status',target))
        if(!active)return
        const snapshot=reply.inventory as AgentInventoryState|null
        const installations=reply.installations as AgentInstallation[]
        setState(previous=>{
          if(previous?.scope!==scope)return previous
          if(snapshot&&older(previous.inventory,snapshot))return previous
          const inventory=snapshot&&(!previous.inventory||snapshot.generation!==previous.inventory.generation||
            snapshot.status!==previous.inventory.status||snapshot.clients.length!==previous.inventory.clients.length)?snapshot:previous.inventory
          const catalogRevisions=revisions(previous.catalogRevisions,reply.catalogRevisions as CatalogRevisions|undefined)
          const sameOperations=previous.installations.length===installations.length&&previous.installations.every((item,index)=>
            item.operationId===installations[index].operationId&&item.status===installations[index].status)
          if(inventory===previous.inventory&&sameOperations&&catalogRevisions===previous.catalogRevisions)return previous
          const completed=inventory&&inventory.status!=='checking'?{inventory,catalogRevisions}:previous.completed
          return {...previous,installations,inventory,completed,catalogRevisions,error:inventory!==previous.inventory?undefined:previous.error}
        })
      }catch{}
      if(active)timer=setTimeout(()=>void refresh(),interval)
    }
    void refresh()
    return ()=>{active=false;clearTimeout(timer)}
  },[scope,target,interval])

  function acceptInstallation(entry:AgentInstallation){
    setState(previous=>previous&&previous.scope===scope?{
      ...previous,installations:[...previous.installations.filter(item=>item.provider!==entry.provider),entry],
    }:previous)
  }
  return {target,completed:current?.error?undefined:current?.completed,
    inventory:current?.error?undefined:current?.inventory,catalogRevisions:current?.catalogRevisions,installations:current?.installations??[],detect,acceptInstallation,
    checking:!!scope&&(!current||current.checking||current.inventory?.status==='checking'),
    error:current?.error?errorText(current.error):''}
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

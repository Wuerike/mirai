import {command,modelCatalogRefreshMs,type CatalogPolicy,type Data,type ProviderName,type Target} from '@mirai/contracts'
import {checkedCatalog} from './modelRecovery'
import {detailCall} from '../projects/projectDetails'
import {useSyncExternalStore} from 'react'

export type CatalogRevisions=Partial<Record<ProviderName,string>>
const empty:ReadonlyMap<string,Data>=new Map()
const snapshots=new Map<string,ReadonlyMap<string,Data>>()
const requests=new Map<string,Promise<Data>>()
const warming=new Map<string,Set<ProviderName>>()
const subscribers=new Set<()=>void>()

const targetKey=(target:Target)=>JSON.stringify([target.environmentId,target.workspaceId,target.sessionId,target.conversationId])
export const modelCatalogKey=(provider:ProviderName,revision:string|undefined)=>JSON.stringify([provider,revision])
function subscribe(update:()=>void){subscribers.add(update);return ()=>{subscribers.delete(update)}}

export function useModelCatalog(target:Target|undefined){
  const key=target?targetKey(target):undefined
  return useSyncExternalStore(subscribe,()=>key?snapshots.get(key)??empty:empty,()=>empty)
}

export function requestModelCatalog(target:Target,provider:ProviderName,revision:string|undefined,policy:CatalogPolicy,
  options:{background?:boolean;model?:string}={}){
  const key=targetKey(target)
  if(policy!=='snapshot'&&!options.background)warming.get(key)?.delete(provider)
  const pendingKey=JSON.stringify([key,provider,revision,policy==='snapshot',options.model,options.background===true])
  const pending=requests.get(pendingKey)
  if(pending)return pending
  const request=detailCall(req=>window.mirai!.command(req),command(target.sessionId?'chat.models':'providers.models',target,{provider,catalogPolicy:policy,...options})).then(reply=>{
    checkedCatalog(reply,provider,revision,policy==='snapshot')
    if(!reply.models)return reply
    const entry=modelCatalogKey(provider,revision)
    const next=new Map(snapshots.get(key))
    const old=next.get(entry)
    if(typeof old?.catalogConfirmedAt==='number'&&
      (typeof reply.catalogConfirmedAt!=='number'||old.catalogConfirmedAt>reply.catalogConfirmedAt))return reply
    next.delete(entry)
    next.set(entry,reply)
    if(next.size>32){const oldest=next.keys().next().value;if(oldest!==undefined)next.delete(oldest)}
    snapshots.delete(key)
    snapshots.set(key,next)
    if(snapshots.size>64){const oldest=snapshots.keys().next().value;if(oldest!==undefined)snapshots.delete(oldest)}
    for(const update of subscribers)update()
    return reply
  }).finally(()=>requests.delete(pendingKey))
  requests.set(pendingKey,request)
  return request
}

export function freshModelCatalog(target:Target,provider:ProviderName,revision:string|undefined){
  const data=snapshots.get(targetKey(target))?.get(modelCatalogKey(provider,revision))
  const time=data?.catalogConfirmedAt
  const now=Date.now()
  return typeof time==='number'&&now>=time&&now-time<modelCatalogRefreshMs?data:undefined
}

export function preloadModelCatalog(target:Target,provider:ProviderName,ready:readonly ProviderName[],revisions?:CatalogRevisions){
  let current=true
  const key=targetKey(target)
  const remaining=new Set(ready)
  warming.set(key,remaining)
  const read=async(id:ProviderName)=>{
    const revision=revisions?.[id]
    if(!freshModelCatalog(target,id,revision))await requestModelCatalog(target,id,revision,'snapshot')
    if(current&&id===provider)await requestModelCatalog(target,id,revision,'refresh',{background:true})
  }
  for(const id of ready)void read(id).catch(()=>{})

  // Avoid starting processes for tabs we only pass through. Keep a single secondary
  // request in flight and leave agents without an isolated probe for explicit use.
  const warm=async()=>{
    for(const id of ['codex','opencode','copilot','claude'] as const){
      if(!current)return
      if(id===provider||!remaining.has(id)||freshModelCatalog(target,id,revisions?.[id]))continue
      await requestModelCatalog(target,id,revisions?.[id],'refresh',{background:true}).catch(()=>{})
    }
  }
  const timer=setTimeout(()=>void warm(),350)
  return ()=>{current=false;clearTimeout(timer);warming.delete(key)}
}

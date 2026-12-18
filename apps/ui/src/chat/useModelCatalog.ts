import {command,type CatalogPolicy,type Data,type ProviderName,type Target} from '@mirai/contracts'
import {useSyncExternalStore} from 'react'

export type CatalogRevisions=Partial<Record<ProviderName,string>>
const empty:ReadonlyMap<string,Data>=new Map()
const snapshots=new Map<string,ReadonlyMap<string,Data>>()
const requests=new Map<string,Promise<Data>>()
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
  const pendingKey=JSON.stringify([key,provider,revision,policy==='snapshot',options.model,options.background===true])
  const pending=requests.get(pendingKey)
  if(pending)return pending
  const request=window.mirai!.command(command(target.sessionId?'chat.models':'providers.models',target,{provider,catalogPolicy:policy,...options})).then(reply=>{
    if(revision!==undefined&&reply.catalogRevision!==revision)return reply
    const entry=modelCatalogKey(provider,typeof reply.catalogRevision==='string'?reply.catalogRevision:undefined)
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

export function preloadModelCatalog(target:Target,provider:ProviderName,ready:readonly ProviderName[],revisions?:CatalogRevisions){
  let current=true
  void Promise.allSettled(ready.map(id=>requestModelCatalog(target,id,revisions?.[id],'snapshot'))).then(()=>{
    if(current&&ready.includes(provider))void requestModelCatalog(target,provider,revisions?.[provider],'refresh',{background:true}).catch(()=>{})
  })
  return ()=>{current=false}
}

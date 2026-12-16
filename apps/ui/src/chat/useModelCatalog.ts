import {command,type CatalogPolicy,type Data,type ProviderName,type Target} from '@mirai/contracts'
import {useSyncExternalStore} from 'react'

export type CatalogRevisions=Partial<Record<ProviderName,string>>
type Snapshots=Partial<Record<ProviderName,Data>>
const empty:Snapshots={}
const snapshots=new Map<string,Snapshots>()
const requests=new Map<string,Promise<Data>>()
const subscribers=new Set<()=>void>()

const targetKey=(target:Target)=>JSON.stringify([target.environmentId,target.workspaceId,target.sessionId,target.conversationId])
function subscribe(update:()=>void){subscribers.add(update);return ()=>{subscribers.delete(update)}}

export function useModelCatalog(target:Target){
  const key=targetKey(target)
  return useSyncExternalStore(subscribe,()=>snapshots.get(key)??empty,()=>empty)
}

export function requestModelCatalog(target:Target,provider:ProviderName,revision:string|undefined,policy:CatalogPolicy,
  options:{background?:boolean;model?:string}={}){
  const key=targetKey(target)
  const pendingKey=JSON.stringify([key,provider,revision,policy==='snapshot',options.model])
  const pending=requests.get(pendingKey)
  if(pending)return pending
  const request=window.mirai!.command(command('chat.models',target,{provider,catalogPolicy:policy,...options})).then(reply=>{
    if(revision!==undefined&&reply.catalogRevision!==revision)return reply
    const previous=snapshots.get(key)??empty
    const old=previous[provider]
    if(old?.catalogRevision===reply.catalogRevision&&typeof old?.catalogConfirmedAt==='number'&&
      (typeof reply.catalogConfirmedAt!=='number'||old.catalogConfirmedAt>reply.catalogConfirmedAt))return reply
    snapshots.delete(key)
    snapshots.set(key,{...previous,[provider]:reply})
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

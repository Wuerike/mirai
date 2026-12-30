import {command,type AgentInventoryState,type ProviderName,type Target} from '@mirai/contracts'
import {useLayoutEffect,useRef,useState,useSyncExternalStore} from 'react'
import {closeLogin} from './loginTerminal'
import {openAgentLogin,type LoginFailure} from './loginRecovery'

// The guide and the standalone dialog may replace one another during a
// request. Keep only the pending command and sanitized report, never output.
const pending=new Map<string,LoginFailure>()
const busy=new Set<string>()
const listeners=new Set<()=>void>()
let revision=0
const snapshot=()=>revision
function subscribe(listener:()=>void){
  listeners.add(listener)
  return ()=>{listeners.delete(listener)}
}
function publish(){revision++;for(const listener of listeners)listener()}

export function rememberLoginClose(target:Target,provider:ProviderName,operationId:string,issue:LoginFailure['issue']){
  const scope=JSON.stringify([target.environmentId,target.workspaceId])
  const request=command('providers.loginClose',target,{operationId},operationId)
  pending.set(scope+'/'+provider,{request,issue})
  publish()
}

export function useAgentLogin(target:Target|undefined,inventory?:AgentInventoryState){
  useSyncExternalStore(subscribe,snapshot)
  const scope=JSON.stringify([target?.environmentId,target?.workspaceId])
  const key=(provider:ProviderName)=>scope+'/'+provider
  const mounted=useRef<string>(undefined)
  const [started,setStarted]=useState<{scope:string;provider:ProviderName;operationId:string}>()
  useLayoutEffect(()=>{
    mounted.current=scope
    return ()=>{mounted.current=undefined}
  },[scope])
  useLayoutEffect(()=>{
    let changed=false
    for(const client of inventory?.clients??[]){
      if(client.status==='ready'&&pending.get(scope+'/'+client.id)?.issue.operation!=='providers.loginClose'&&pending.delete(scope+'/'+client.id))changed=true
    }
    if(changed)publish()
  },[scope,inventory])

  async function start(provider:ProviderName){
    if(!target||busy.has(scope))return
    const id=key(provider)
    const previous=pending.get(id)
    busy.add(scope)
    publish()
    try{
      if(previous?.issue.operation==='providers.loginClose'){
        const issue=await closeLogin(request=>window.mirai!.command(request),target,provider,previous.request.operationId,previous.issue)
        if(issue)pending.set(id,{...previous,issue})
        else pending.delete(id)
        return
      }
      const result=await openAgentLogin(request=>window.mirai!.command(request),target,provider,previous)
      if('issue' in result)pending.set(id,result)
      else if(mounted.current===scope){
        pending.delete(id)
        setStarted({...result,scope,provider})
      }else{
        const request={...command('providers.login',target,{provider}),operationId:result.operationId}
        pending.set(id,{request,issue:{provider,intent:'agentLogin',operation:'providers.login',cause:'unknown',
          outcome:'unknown',attempts:[{operation:'providers.login',result:'ok'}]}})
      }
    }finally{
      busy.delete(scope)
      publish()
    }
  }
  return {start,busy:busy.has(scope),signIn:started?.scope===scope?started:undefined,back:()=>setStarted(undefined),
    issue:(provider:ProviderName)=>pending.get(key(provider))?.issue,
    dismiss:(provider:ProviderName)=>{pending.delete(key(provider));publish()}}
}

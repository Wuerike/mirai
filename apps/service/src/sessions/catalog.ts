import { appError, isEffortLevel, isProviderName, providerNames, type ChatConfiguration, type Command, type Data, type ProviderName } from '@mirai/contracts'
import type { Chats, ChatSession } from './chats'
import type { ChatProvider } from '../providers/provider'

/** Read a disposable session's catalog and the model selected by the provider at startup. */
export async function probeCatalog(chats:Chats,session:ChatSession,provider:ProviderName,model?:string,thread?:string,stop?:AbortSignal) {
  const deadline=AbortSignal.timeout(45_000)
  const signal=stop?AbortSignal.any([deadline,stop]):deadline
  let app:ChatProvider|undefined
  let cancel!:()=>void
  const cancelled=new Promise<never>((_,reject)=>{
    cancel=()=>reject(appError('agentDisconnected',providerNames[provider]))
    if(signal.aborted)cancel()
    else signal.addEventListener('abort',cancel,{once:true})
  })
  const run=async()=>{
    const factory=await chats.requireInstalled({...session,provider})
    signal.throwIfAborted()
    app=factory(session.cwd,()=>{},{mode:'ask-for-approval',mediated:true,ask:async()=>({decision:'deny'})})
    await app.open(thread,[],undefined,{summary:true,signal})
    signal.throwIfAborted()
    const models=await app.models()
    const openedModel=app.openedModel
    if(!model||!models.some(item=>item.value===model))return {models,openedModel}
    signal.throwIfAborted()
    await app.setModel(model)
    signal.throwIfAborted()
    return {models:await app.models(),openedModel}
  }
  try{return await Promise.race([run(),cancelled])}
  finally{signal.removeEventListener('abort',cancel);await app?.close()}
}

export async function sessionCatalog(chats:Chats,request:Command) {
  const session=chats.session(request.target)
  const provider=request.payload.provider
  if(provider===undefined)return {models:await (await chats.connect(session)).models(),current:session.model??'default'}
  if(!isProviderName(provider))throw appError('invalidAgent')
  const model=typeof request.payload.model==='string'?request.payload.model:undefined
  // A resumed Codex thread may have a different model from a fresh one.
  const thread=provider==='codex'&&session.provider===provider&&!model&&(!session.model||session.model==='default')
    ? session.thread_id??undefined : undefined
  const active=thread?await chats.connectedProvider(session.id)?.catch(()=>undefined):undefined
  const {models,openedModel}=active?{models:await active.models(),openedModel:active.openedModel}:
    await probeCatalog(chats,session,provider,model,thread).catch(async error=>{
      if(!thread)throw error
      const {models}=await probeCatalog(chats,session,provider,model)
      return {models,openedModel:undefined}
    })
  const latest=chats.session(request.target)
  if(provider!==(latest.provider??'claude'))return {provider,models}
  const explicit=latest.model&&latest.model!=='default'?latest.model:undefined
  const effective=provider===(session.provider??'claude')&&!explicit?openedModel:undefined
  const currentEffort=latest.effort??effective?.effort
  return {provider,models,current:explicit??effective?.model??'default',...(currentEffort?{currentEffort}:{})}
}

export function configuration(payload:Data):ChatConfiguration {
  const {provider,model,effort}=payload
  if(!isProviderName(provider))throw appError('invalidAgent')
  if(typeof model!=='string'||!model.trim())throw appError('invalidModel')
  if(effort!==undefined&&!isEffortLevel(effort))throw appError('invalidEffort')
  return {provider,model,...effort===undefined?{}:{effort}}
}

export async function validateConfiguration(chats:Chats,session:ChatSession,choice:ChatConfiguration) {
  const {models}=await probeCatalog(chats,session,choice.provider,choice.effort?choice.model:undefined)
  const model=models.find(entry=>entry.value===choice.model)
  if(!model&&choice.model!=='default')throw appError('invalidModel')
  if(choice.effort&&!model?.efforts?.includes(choice.effort))throw appError('invalidEffort')
  return model
}

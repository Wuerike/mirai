import { appError, isProviderName, type ChatModel, type Command, type ProviderName } from '@mirai/contracts'
import type { Chats, ChatSession } from './delegate'

/** Query another agent without replacing or starting the session's own connection. */
export async function probeCatalog(chats:Chats,session:ChatSession,provider:ProviderName,model?:string):Promise<ChatModel[]> {
  const factory=await chats.requireInstalled({...session,provider})
  const app=factory(session.cwd,()=>{},{
    mode:'read-only',mediated:true,policy:()=>({'read-only':[],'workspace-write':[]}),ask:async()=>({decision:'deny'}),
  })
  try{
    await app.open(undefined,[],undefined,{summary:true})
    const models=await app.models()
    if(!model||!models.some(item=>item.value===model))return models
    await app.setModel(model)
    return await app.models()
  }finally{app.close()}
}

export async function sessionCatalog(chats:Chats,request:Command) {
  const session=chats.session(request.target)
  const provider=request.payload.provider
  if(provider===undefined)return {models:await (await chats.connect(session)).models(),current:session.model??'default'}
  if(!isProviderName(provider))throw appError('invalidAgent')
  const model=typeof request.payload.model==='string'?request.payload.model:undefined
  const models=await probeCatalog(chats,session,provider,model)
  chats.session(request.target)
  return {provider,models,...provider===(session.provider??'claude')?{current:session.model??'default'}:{}}
}

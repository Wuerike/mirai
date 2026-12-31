import { appError, command, unavailableConfiguration, isEffortLevel, isProviderName, providerNames, type CatalogPolicy,type ChatConfiguration,type ChatModel,type ChatModelCatalogSnapshot,type Command,type Data,type ProviderName,type Target } from '@mirai/contracts'
import type { Chats, ChatSession } from './chats'
import type { ChatProvider } from '../providers/provider'
import {providerEnvironment,providerSetupFor} from '../providers/setup'
import {catalogFresh,ModelCatalogCache,type CatalogContext} from './modelCatalogCache'
import {archived} from '../lifecycle/archive'
import {RpcRequestError} from '../providers/rpc'
import {parse} from 'node:path'
import {homedir} from 'node:os'
import {wslLocation} from '../providers/program'
import {usableWorkingDirectory} from '../workspaces/folder'

const caches=new WeakMap<Chats,ModelCatalogCache>()
type OpenedModel=ChatProvider['openedModel']
const observedDefaults=new WeakMap<Chats,Map<string,OpenedModel>>()

function cacheFor(chats:Chats){
  let cache=caches.get(chats)
  if(!cache){cache=new ModelCatalogCache(chats.store.dir);caches.set(chats,cache)}
  return cache
}

export function closeSessionCatalog(chats:Chats){return caches.get(chats)?.close()}

async function boundedCatalog<T>(provider:ProviderName,stop:AbortSignal|undefined,run:(signal:AbortSignal)=>Promise<T>) {
  const deadline=AbortSignal.timeout(45_000)
  const signal=stop?AbortSignal.any([deadline,stop]):deadline
  let cancel!:()=>void
  const cancelled=new Promise<never>((_,reject)=>{
    cancel=()=>reject(appError('agentDisconnected',providerNames[provider]))
    if(signal.aborted)cancel()
    else signal.addEventListener('abort',cancel,{once:true})
  })
  try{return await Promise.race([run(signal),cancelled])}
  finally{signal.removeEventListener('abort',cancel)}
}

/** Read a disposable session's catalog and the model selected by the provider at startup. */
export async function probeCatalog(chats:Chats,session:Pick<ChatSession,'cwd'>,provider:ProviderName,model?:string,thread?:string,stop?:AbortSignal,
  {onlyCurrent=false,detached=false,background=false,selectOnOpen=false,scope}:{
    onlyCurrent?:boolean;detached?:boolean;background?:boolean;selectOnOpen?:boolean;scope?:CatalogContext
  }={}) {
  let app:ChatProvider|undefined
  const cache=scope&&!thread&&!onlyCurrent&&!selectOnOpen?cacheFor(chats):undefined
  try{return await boundedCatalog(provider,stop,async signal=>{
    signal.throwIfAborted()
    if(model&&scope)app=cache?.takeProbe(scope)
    if(!app){
      const factory=await chats.requireInstalled({...session,provider})
      signal.throwIfAborted()
      app=factory(session.cwd,()=>{},{mode:'ask-for-approval',mediated:true,ask:async()=>({decision:'deny'})})
      if(detached&&app.readModelCatalog){
        try{return {models:await app.readModelCatalog(signal),openedModel:undefined,detachedCatalog:true}}
        catch(error){if(background||!(error instanceof RpcRequestError)||error.code!==-32601)throw error}
      }
      signal.throwIfAborted()
      if((scope||onlyCurrent)&&(!thread||provider==='codex')&&app.createCatalogProbe)app=app.createCatalogProbe()
      await app.open(thread,[],undefined,{summary:true,signal,catalogProbe:!thread,...selectOnOpen&&{model}})
      signal.throwIfAborted()
      if(onlyCurrent)return {models:[],openedModel:app.openedModel}
    }
    const openedModel=app.openedModel
    let models=await app.models()
    if(!selectOnOpen&&model&&models.some(item=>item.value===model)){
      signal.throwIfAborted()
      await app.setModel(model)
      signal.throwIfAborted()
      models=await app.models()
    }
    signal.throwIfAborted()
    if(scope&&(!model||models.some(row=>row.value===model&&row.efforts!==undefined))&&
      models.some(row=>row.efforts===undefined)&&cache?.keepProbe(scope,app))app=undefined
    return {models,openedModel}
  })}finally{await app?.close()}
}

function catalogPolicy(value:unknown):CatalogPolicy|undefined {
  if(value===undefined||value==='snapshot'||value==='refresh'||value==='retry')return value
  throw appError('invalidOperation')
}

// Only disposable catalog probes may leave the activity. Stay in the same WSL distribution.
async function catalogLocation(cwd:string){
  if(await usableWorkingDirectory(cwd))return {cwd}
  if(wslLocation(cwd))return {cwd:parse(cwd).root}
  const home=homedir()
  return {cwd:await usableWorkingDirectory(home)?home:parse(process.execPath).root}
}

function contextFor(chats:Chats,target:Target,session:Pick<ChatSession,'cwd'>,provider:ProviderName){
  return providerSetupFor(chats.store).catalogContext(providerEnvironment(chats.store,target),session.cwd,provider)
}

async function probeForSession(chats:Chats,session:ChatSession,provider:ProviderName,thread:string|undefined,signal:AbortSignal,background:boolean,scope:CatalogContext){
  if(thread){
    const active=await boundedCatalog(provider,signal,async()=>chats.connectedProvider(session.id)?.catch(()=>undefined))
    try{
      if(active?.openedModel)return {models:await boundedCatalog(provider,signal,()=>active.models()),openedModel:active.openedModel}
      return await probeCatalog(chats,session,provider,undefined,thread,signal,{scope})
    }catch(error){if(signal.aborted)throw error}
  }
  const needsDefault=provider==='codex'&&session.provider===provider&&(!session.model||session.model==='default')
  const result=await probeCatalog(chats,session,provider,undefined,undefined,signal,{detached:!needsDefault,background,scope})
  return thread?{...result,openedModel:undefined}:result
}

async function cachedCatalog(chats:Chats,request:Command,cwd:string,provider:ProviderName,policy:CatalogPolicy,session?:ChatSession):Promise<ChatModelCatalogSnapshot> {
  if(request.target.workspaceId&&archived(chats.store,request.target.workspaceId))throw appError('activityArchived')
  const location=await catalogLocation(cwd)
  const scope=contextFor(chats,request.target,location,provider)
  const cache=cacheFor(chats)
  const model=request.payload.model
  if(model!==undefined&&(typeof model!=='string'||!model))throw appError('invalidModel')
  const isCurrent=provider===(session?.provider??'claude')
  const useSessionDefault=!!session&&(provider==='codex'||!!session.effort)&&isCurrent&&(!session.model||session.model==='default')
  const observeDefault=!session||useSessionDefault
  const thread=useSessionDefault&&location.cwd===cwd?session?.thread_id??undefined:undefined
  const defaults=observedDefaults.get(chats)??new Map<string,OpenedModel>()
  if(observeDefault)observedDefaults.set(chats,defaults)
  const currentKey=JSON.stringify([session?.conversation,thread,scope.key,scope.revision])
  const remember=(value:OpenedModel)=>{
    if(!observeDefault||!scope.current())return
    defaults.set(currentKey,value)
    const oldest=defaults.keys().next().value
    if(defaults.size>64&&oldest!==undefined)defaults.delete(oldest)
  }
  if(policy!=='snapshot'){
    const force=policy==='retry'
    // The folder can disappear or return between listing models and selecting an effort.
    if(!model||!await cache.snapshot(scope)){
      const background=request.payload.background===true
      // The active conversation must not wait behind speculative work for another agent.
      const result=await cache.refresh(scope,async signal=>{
        const observed=session?await probeForSession(chats,{...session,...location},provider,thread,signal,background,scope):
          await probeCatalog(chats,location,provider,undefined,undefined,signal,{detached:provider!=='codex'||background,background,scope})
        if(session||!('detachedCatalog' in observed&&observed.detachedCatalog))remember(observed.openedModel)
        else if(!background){
          const opened=await probeCatalog(chats,location,provider,undefined,undefined,signal,{onlyCurrent:true}).catch(()=>undefined)
          remember(opened?.openedModel)
        }
        return observed.models
      },{force,background:background&&!(session&&isCurrent)})
      if(observeDefault&&result&&!defaults.has(currentKey)&&(!background||session)){
        const active=session&&location.cwd===cwd?await boundedCatalog(provider,cache.signal,async()=>chats.connectedProvider(session.id)?.catch(()=>undefined)):undefined
        if(active?.openedModel)remember(active.openedModel)
        else if(scope.current()){
          const opened=await probeCatalog(chats,location,provider,undefined,thread,cache.signal,{onlyCurrent:true}).catch(()=>undefined)
          remember(opened?.openedModel)
        }
      }
    }
    if(model){
      if(!(await cache.snapshot(scope))?.models.some(row=>row.value===model))throw appError('invalidModel')
      await cache.refreshEffort(scope,model,async signal=>{
        const row=(await probeCatalog(chats,location,provider,model,undefined,signal,{scope})).models.find(item=>item.value===model)
        if(row?.efforts===undefined)throw appError('agentAcpOperationUnavailable',providerNames[provider])
        return {levels:[...row.efforts],defaultEffort:row.defaultEffort}
      },force)
    }
  }
  const catalog=await cache.snapshot(scope)
  const latest=session?chats.session(request.target):undefined
  const effective=defaults.get(currentKey)
  const efforts=new Map(catalog?.efforts.map(row=>[row.model,row]))
  const models=catalog?.models.map(row=>{
    const effort=efforts.get(row.value)
    return effort?{...row,efforts:effort.levels,...effort.defaultEffort?{defaultEffort:effort.defaultEffort}:{}}:row
  })
  const reply:ChatModelCatalogSnapshot={provider,catalogRevision:scope.revision,
    ...catalog&&{models,catalogConfirmedAt:catalog.confirmedAt,effortConfirmedAt:Object.fromEntries(catalog.efforts.map(row=>[row.model,row.confirmedAt]))}}
  if(latest&&provider!==(latest.provider??'claude'))return reply
  const explicit=latest?.model&&latest.model!=='default'?latest.model:undefined
  const currentEffort=latest?.effort??(!explicit?effective?.effort:undefined)
  return {...reply,current:explicit??effective?.model??'default',...(currentEffort?{currentEffort}:{})}
}

export async function environmentCatalog(chats:Chats,request:Command){
  const {target,payload}=request
  if(Object.keys(target).some(key=>key!=='environmentId'&&key!=='workspaceId'))throw appError('invalidAccess')
  if(!isProviderName(payload.provider))throw appError('invalidAgent')
  const environment=providerEnvironment(chats.store,target)
  const cwd=target.workspaceId?chats.store.sql.prepare('SELECT path FROM workspaces WHERE id=? AND ready=1').get(target.workspaceId)?.path:environment.cwd
  if(typeof cwd!=='string')throw appError('activityUnavailable')
  return cachedCatalog(chats,request,cwd,payload.provider,catalogPolicy(payload.catalogPolicy)??'refresh')
}

export async function sessionCatalog(chats:Chats,request:Command) {
  const session=chats.session(request.target)
  const provider=request.payload.provider
  const policy=catalogPolicy(request.payload.catalogPolicy)
  if(policy){
    if(!isProviderName(provider))throw appError('invalidAgent')
    return cachedCatalog(chats,request,session.cwd,provider,policy,session)
  }
  if(archived(chats.store,session.workspace))throw appError('activityArchived')
  const location=await catalogLocation(session.cwd)
  if(provider===undefined){
    const models=location.cwd===session.cwd?await (await chats.connect(session)).models():
      (await probeCatalog(chats,location,session.provider??'claude')).models
    return {models,current:session.model??'default'}
  }
  if(!isProviderName(provider))throw appError('invalidAgent')
  const model=typeof request.payload.model==='string'?request.payload.model:undefined
  // A resumed Codex thread may have a different model from a fresh one.
  const thread=location.cwd===session.cwd&&provider==='codex'&&session.provider===provider&&!model&&(!session.model||session.model==='default')
    ? session.thread_id??undefined : undefined
  const active=thread?await chats.connectedProvider(session.id)?.catch(()=>undefined):undefined
  const {models,openedModel}=active?{models:await active.models(),openedModel:active.openedModel}:
    await probeCatalog(chats,location,provider,model,thread).catch(async error=>{
      if(!thread)throw error
      const {models}=await probeCatalog(chats,location,provider,model)
      return {models,openedModel:undefined}
    })
  const latest=chats.session(request.target)
  if(provider!==(latest.provider??'claude'))return {provider,models}
  const explicit=latest.model&&latest.model!=='default'?latest.model:undefined
  const effective=provider===(session.provider??'claude')&&!explicit?openedModel:undefined
  const currentEffort=latest.effort??effective?.effort
  return {provider,models,current:explicit??effective?.model??'default',...(currentEffort?{currentEffort}:{})}
}

/** Check inherited choices before the first prompt enters the execution queue. */
export async function validateInitialAvailability(chats:Chats,session:ChatSession){
  const {store}=chats,target=chats.target(session),provider=session.provider??'claude'
  if(store.sql.prepare(`SELECT 1 FROM events WHERE json_extract(target,'$.sessionId')=? AND json_extract(target,'$.conversationId')=?
    AND kind IN ('chat.message','turn.started') LIMIT 1`).get(session.id,session.conversation))return
  const status=providerSetupFor(store).agentStatus(providerEnvironment(store,target),provider)
  if(unavailableConfiguration({},undefined,status)==='agent')throw appError('providerUnavailable',providerNames[provider])
  if((!session.model||session.model==='default')&&(!session.effort||session.effort==='default'))return
  const inherited=store.sql.prepare(`SELECT 1 FROM events WHERE json_extract(target,'$.sessionId')=? AND json_extract(target,'$.conversationId')=?
    AND kind='session.opened' AND (json_extract(payload,'$.model') IS NOT NULL OR json_extract(payload,'$.effort') IS NOT NULL)`).get(session.id,session.conversation)
  if(!inherited)return
  const request=command('chat.models',target,{provider,catalogPolicy:'refresh'})
  let catalog=await cachedCatalog(chats,request,session.cwd,provider,'refresh',session).catch(()=>undefined)
  if(unavailableConfiguration(session,catalog)==='model')throw appError('invalidModel')
  const model=session.model&&session.model!=='default'?session.model:catalog?.current
  if(session.effort&&session.effort!=='default'&&model&&catalog?.models?.some(row=>row.value===model)&&!catalogFresh(catalog.effortConfirmedAt?.[model])){
    catalog=await cachedCatalog(chats,{...request,payload:{...request.payload,model}},session.cwd,provider,'refresh',session).catch(()=>undefined)
  }
  if(unavailableConfiguration(session,catalog)==='effort')throw appError('invalidEffort')
}

export function configuration(payload:Data):ChatConfiguration {
  const {provider,model,effort}=payload
  if(!isProviderName(provider))throw appError('invalidAgent')
  if(typeof model!=='string'||!model.trim())throw appError('invalidModel')
  if(effort!==undefined&&!isEffortLevel(effort))throw appError('invalidEffort')
  return {provider,model,...effort===undefined?{}:{effort}}
}

export function initialSessionConfiguration(payload:Data){
  const {provider,model,effort}=configuration({provider:payload.provider??'claude',model:payload.model===undefined?'default':payload.model,effort:payload.effort})
  return {provider,model:model==='default'?undefined:model,effort:effort==='default'?undefined:effort}
}

function validateModel(choice:ChatConfiguration,model:ChatModel|undefined){
  if(!model&&choice.model!=='default')throw appError('invalidModel')
  if(choice.effort&&!model?.efforts?.includes(choice.effort))throw appError('invalidEffort')
  return model
}

export async function validateDelegation(chats:Chats,session:ChatSession,choice:ChatConfiguration){
  const {models}=await probeCatalog(chats,await catalogLocation(session.cwd),choice.provider,choice.model==='default'?undefined:choice.model,
    undefined,undefined,{selectOnOpen:true})
  validateModel(choice,models.find(row=>row.value===choice.model))
}

export async function validateConfiguration(chats:Chats,session:ChatSession,choice:ChatConfiguration,revision?:unknown) {
  const cache=caches.get(chats)
  // A concurrent listing can finish while the filesystem checks the working directory.
  const original=cache?contextFor(chats,chats.target(session),session,choice.provider):undefined
  const pending=original&&cache?.listing(original)?.catch(()=>undefined)
  const location=await catalogLocation(session.cwd)
  const scope=original&&location.cwd!==session.cwd?contextFor(chats,chats.target(session),location,choice.provider):original
  if(revision!==undefined&&(!scope||revision!==scope.revision))throw appError('invalidOperation')
  if(cache&&scope){
    const listed=await (scope===original&&pending?pending:cache.listing(scope)?.catch(()=>undefined))
    const catalog=listed??(revision!==undefined?await cache.snapshot(scope):undefined)
    if(catalog&&catalogFresh(catalog.confirmedAt)&&scope.current()){
      const selected=catalog.models.find(row=>row.value===choice.model)
      if(!choice.effort)return validateModel(choice,selected)
      const effort=await cache.effortRequest(scope,choice.model)?.catch(()=>undefined)??catalog.efforts.find(row=>row.model===choice.model)
      if(selected&&scope.current()&&catalogFresh(effort?.confirmedAt))return validateModel(choice,{...selected,efforts:effort?.levels})
    }
  }
  const {models}=await probeCatalog(chats,location,choice.provider,choice.effort?choice.model:undefined)
  if(scope&&!scope.current())throw appError('invalidOperation')
  return validateModel(choice,models.find(entry=>entry.value===choice.model))
}

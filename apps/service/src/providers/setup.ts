import {ApplicationError,appError,isProviderName,providerNames,type AgentClient,type AgentInstallation,type AgentInventoryState,type Command,type ProviderName,type Target} from '@mirai/contracts'
import {createHash,randomUUID} from 'node:crypto'
import {homedir} from 'node:os'
import type {Store} from '../storage/database'
import {AgentInventory,type AgentEnvironment,type inspectAgent} from './inventory'
import {installAgent,installationPreview} from './install'
import {wslLocation,type resolveAgentProgram} from './program'
import {ProviderLogins} from './login'

export interface ProviderSetupOptions {
  install?: typeof installAgent
  inspect?: typeof inspectAgent
  resolveLogin?: typeof resolveAgentProgram
}

interface InstallationJob {
  state: AgentInstallation
  controller: AbortController
  owner: object
  pending: Promise<void>
}

const setups=new WeakMap<Store,ProviderSetup>()
export function providerSetupFor(store:Store,options?:ProviderSetupOptions){
  let setup=setups.get(store)
  if(!setup){setup=new ProviderSetup(store,options);setups.set(store,setup)}
  return setup
}

export function providerEnvironment(store:Store,target:Target):AgentEnvironment{
  if(!target.workspaceId)return {id:target.environmentId,cwd:homedir()}
  const cwd=store.sql.prepare('SELECT path FROM workspaces WHERE id=? AND ready=1').get(target.workspaceId)?.path
  if(typeof cwd!=='string')throw appError('activityUnavailable')
  const distribution=wslLocation(cwd)?.[1]
  return distribution?{id:target.environmentId+':wsl:'+distribution.toLowerCase(),cwd:'\\\\wsl.localhost\\'+distribution+'\\'}:
    {id:target.environmentId,cwd:homedir()}
}

class ProviderSetup {
  private readonly inventory:AgentInventory
  private readonly logins:ProviderLogins
  private readonly detections=new Map<string,Promise<AgentInventoryState>>()
  private readonly jobs=new Map<string,InstallationJob>()
  private readonly catalogServiceId=randomUUID()
  private readonly catalogRevisions=new Map<string,number>()
  private readonly catalogClients=new Map<string,AgentClient>()
  private closed=false

  constructor(private readonly store:Store,private readonly options:ProviderSetupOptions={}){
    this.inventory=new AgentInventory(options.inspect)
    this.logins=new ProviderLogins(options.resolveLogin,async environment=>{
      await this.detections.get(environment.id)
      return this.detect(environment)
    })
  }

  get busy(){return this.jobs.size>0||this.logins.busy}

  private revision(key:string){return this.catalogRevisions.get(key)??0}

  private invalidateCatalog(key:string){
    this.catalogClients.delete(key)
    this.catalogRevisions.set(key,this.revision(key)+1)
  }

  catalogContext(environment:AgentEnvironment,cwd:string,provider:ProviderName){
    const agentKey=JSON.stringify([environment.id,provider])
    const agent=this.catalogClients.get(agentKey)
    const epoch=this.revision(agentKey)
    const persistent=agent?.status==='ready'&&!!agent.catalogIdentity&&!!agent.version
    const key=createHash('sha256').update(JSON.stringify([
      environment.id,cwd,provider,agent?.version,persistent?agent?.catalogIdentity:[this.catalogServiceId,epoch],
    ])).digest('hex')
    return {key,persistent,revision:`${this.catalogServiceId}:${epoch}`,current:()=>!this.closed&&this.revision(agentKey)===epoch}
  }

  agentStatus(environment:AgentEnvironment,provider:ProviderName){
    return this.inventory.read(environment.id)?.clients.find(client=>client.id===provider)?.status
  }

  private catalogStatus(environment:AgentEnvironment){
    return Object.fromEntries(Object.keys(providerNames).map(id=>[id,`${this.catalogServiceId}:${this.revision(JSON.stringify([environment.id,id]))}`]))
  }

  private publicInventory(snapshot:AgentInventoryState|null){
    return snapshot&&{...snapshot,clients:snapshot.clients.map(({catalogIdentity:_,...client})=>client)}
  }

  release(owner:object){
    for(const job of this.jobs.values())if(job.owner===owner)job.controller.abort()
    this.logins.release(owner)
  }

  async close(){
    this.closed=true
    for(const job of this.jobs.values())job.controller.abort()
    await Promise.allSettled([this.logins.close(),...this.detections.values(),...Array.from(this.jobs.values(),job=>job.pending)])
  }

  private detect(environment:AgentEnvironment):Promise<AgentInventoryState>{
    if(this.closed)return Promise.reject(appError('serviceDisconnected'))
    const pending=this.detections.get(environment.id)
    if(pending)return pending
    const installing=Array.from(this.jobs.values()).filter(job=>job.state.environmentId===environment.id)
    if(installing.length)return Promise.all(installing.map(job=>job.pending)).then(()=>this.detect(environment))
    const epochs=this.catalogStatus(environment)
    const result=this.inventory.detect(environment).then(snapshot=>{
      const latest=this.catalogStatus(environment)
      for(const client of snapshot.clients){
        if(epochs[client.id]!==latest[client.id])continue
        const key=JSON.stringify([environment.id,client.id])
        const previous=this.catalogClients.get(key)
        if(previous?.catalogIdentity!==client.catalogIdentity||previous?.version!==client.version||previous?.status!==client.status)
          this.catalogRevisions.set(key,this.revision(key)+1)
        this.catalogClients.set(key,client)
      }
      return snapshot
    }).finally(()=>this.detections.delete(environment.id))
    this.detections.set(environment.id,result)
    return result
  }

  private status(environment:AgentEnvironment,operationId?:string){
    const rows=this.store.sql.prepare(`SELECT payload FROM events WHERE sequence IN (
      SELECT MAX(sequence) FROM events WHERE kind='providers.installation' AND json_extract(payload,'$.environmentId')=?
      AND (? IS NULL OR operation_id=?) GROUP BY json_extract(payload,'$.provider')) ORDER BY sequence`)
      .all(environment.id,operationId??null,operationId??null)
    return rows.map(row=>{
      const installation=JSON.parse(String(row.payload)) as AgentInstallation
      if(installation.status==='installing'&&this.jobs.get(installation.environmentId+'/'+installation.provider)?.state.operationId!==installation.operationId)
        return {...installation,status:'failed' as const,issue:appError('agentInstallInterrupted').issue}
      return installation
    })
  }

  async request(request:Command,owner:object){
    const {payload,target}=request
    if(Object.keys(target).some(key=>key!=='environmentId'&&key!=='workspaceId'))throw appError('invalidAccess')
    const environment=providerEnvironment(this.store,target)
    if(request.action.startsWith('providers.login')){
      if(this.closed)throw appError('serviceDisconnected')
      if(request.action==='providers.login'&&isProviderName(payload.provider)&&this.jobs.has(environment.id+'/'+payload.provider))
        throw appError('operationInProgress')
      const starting=request.action==='providers.login'&&isProviderName(payload.provider)&&!this.logins.running(environment,payload.provider)
      const result=this.logins.request(request,environment,owner)
      if(starting)this.invalidateCatalog(JSON.stringify([environment.id,payload.provider]))
      return result
    }
    if(request.action==='providers.detect'||request.action==='providers.status'){
      if(Object.keys(payload).length)throw appError('invalidAccess')
      if(request.action==='providers.detect')return {inventory:this.publicInventory(await this.detect(environment)),catalogRevisions:this.catalogStatus(environment)}
      return {inventory:this.publicInventory(this.inventory.read(environment.id)??null),installations:this.status(environment),catalogRevisions:this.catalogStatus(environment)}
    }
    const provider=payload.provider
    if(!isProviderName(provider))throw appError('unknownProvider')
    if(request.action==='providers.installPreview')return installationPreview(provider,environment)
    const key=environment.id+'/'+provider
    const active=this.jobs.get(key)
    if(request.action==='providers.cancelInstall'){
      if(Object.keys(payload).some(key=>key!=='provider'&&key!=='operationId')||!active||active.state.operationId!==payload.operationId)throw appError('invalidAccess')
      active.controller.abort()
      return {cancelled:true}
    }
    if(request.action!=='providers.install'||Object.keys(payload).some(key=>key!=='provider'&&key!=='confirmed'))throw appError('invalidAccess')
    if(payload.confirmed!==true)throw appError('agentInstallConfirmationRequired')
    if(this.closed)throw appError('serviceDisconnected')
    if(this.store.receipt(request))return {installation:this.status(environment,request.operationId)[0]}
    if(active)return {installation:active.state}
    if(this.logins.running(environment,provider))throw appError('operationInProgress')
    const controller=new AbortController()
    const state:AgentInstallation={operationId:request.operationId,environmentId:environment.id,provider,status:'installing'}
    const record=(update:AgentInstallation)=>this.store.append(request,'providers.installation',{...update})
    const accepted=this.store.once(request,()=>{record(state);return {installation:state}})
    this.invalidateCatalog(JSON.stringify([environment.id,provider]))
    const detected=this.detections.get(environment.id)
    const pending=Promise.resolve(detected).then(async()=>{
      try{
        controller.signal.throwIfAborted()
        const result=await (this.options.install??installAgent)(provider,environment,true,controller.signal)
        record({...state,status:'installed',...result})
      }catch(error){
        const issue=controller.signal.aborted?appError('agentInstallInterrupted').issue:
          error instanceof ApplicationError && error.issue.code.startsWith('agentInstall')?{code:error.issue.code,args:[]}:
          appError('agentInstallFailed').issue
        record({...state,status:'failed',issue})
      }finally{
        this.jobs.delete(key)
        if(!this.closed)void this.detect(environment).catch(()=>{})
      }
    })
    this.jobs.set(key,{state,controller,owner,pending})
    return accepted
  }
}

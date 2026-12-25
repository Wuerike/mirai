import {appError,isProviderName,providerNames,type AgentClient,type AgentInventoryState,type Command,type ProviderName,type Target} from '@mirai/contracts'
import {createHash,randomUUID} from 'node:crypto'
import {homedir} from 'node:os'
import type {Store} from '../storage/database'
import {AgentInventory,type AgentEnvironment,type inspectAgent} from './inventory'
import {wslLocation,type resolveAgentProgram} from './program'
import {ProviderLogins} from './login'

export interface ProviderSetupOptions {
  inspect?: typeof inspectAgent
  resolveLogin?: typeof resolveAgentProgram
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
  private readonly catalogServiceId=randomUUID()
  private readonly catalogRevisions=new Map<string,number>()
  private readonly catalogClients=new Map<string,AgentClient>()
  private closed=false

  constructor(private readonly store:Store,options:ProviderSetupOptions={}){
    this.inventory=new AgentInventory(options.inspect)
    this.logins=new ProviderLogins(options.resolveLogin,async environment=>{
      await this.detections.get(environment.id)
      return this.detect(environment)
    })
  }

  get busy(){return this.logins.busy}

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

  private catalogRevision(key:string){return `${this.catalogServiceId}:${this.revision(key)}`}

  private catalogStatus(environment:AgentEnvironment){
    return Object.fromEntries(Object.keys(providerNames).map(id=>[id,this.catalogRevision(JSON.stringify([environment.id,id]))]))
  }

  private publicInventory(snapshot:AgentInventoryState|null){
    return snapshot&&{...snapshot,clients:snapshot.clients.map(({catalogIdentity:_,...client})=>client)}
  }

  release(owner:object){
    this.logins.release(owner)
  }

  async close(){
    this.closed=true
    await Promise.allSettled([this.logins.close(),...this.detections.values()])
  }

  private detect(environment:AgentEnvironment):Promise<AgentInventoryState>{
    if(this.closed)return Promise.reject(appError('serviceDisconnected'))
    const pending=this.detections.get(environment.id)
    if(pending)return pending
    const epochs=this.catalogStatus(environment)
    const result=this.inventory.detect(environment,client=>{
      const key=JSON.stringify([environment.id,client.id])
      if(epochs[client.id]!==this.catalogRevision(key))return
      const previous=this.catalogClients.get(key)
      if(previous?.catalogIdentity!==client.catalogIdentity||previous?.version!==client.version||previous?.status!==client.status)
        this.catalogRevisions.set(key,this.revision(key)+1)
      this.catalogClients.set(key,client)
    }).finally(()=>this.detections.delete(environment.id))
    this.detections.set(environment.id,result)
    return result
  }

  async request(request:Command,owner:object){
    const {payload,target}=request
    if(Object.keys(target).some(key=>key!=='environmentId'&&key!=='workspaceId'))throw appError('invalidAccess')
    const environment=providerEnvironment(this.store,target)
    if(request.action.startsWith('providers.login')){
      if(this.closed)throw appError('serviceDisconnected')
      const starting=request.action==='providers.login'&&isProviderName(payload.provider)&&!this.logins.running(environment,payload.provider)
      const result=this.logins.request(request,environment,owner)
      if(starting)this.invalidateCatalog(JSON.stringify([environment.id,payload.provider]))
      return result
    }
    if(request.action==='providers.detect'||request.action==='providers.status'){
      if(Object.keys(payload).length)throw appError('invalidAccess')
      if(request.action==='providers.detect')return {inventory:this.publicInventory(await this.detect(environment)),catalogRevisions:this.catalogStatus(environment)}
      return {inventory:this.publicInventory(this.inventory.read(environment.id)??null),catalogRevisions:this.catalogStatus(environment)}
    }
    throw appError('unknownCommand',request.action)
  }
}

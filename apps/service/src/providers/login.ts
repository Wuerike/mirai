import {appError,isProviderName,type AgentInventoryState,type AgentLoginView,type Command,type ProviderName} from '@mirai/contracts'
import {spawn,type IPty} from '@lydell/node-pty'
import type {AgentEnvironment} from './inventory'
import {resolveAgentProgram} from './program'

const maxOutput=16384
const loginArgs=(id:ProviderName,guest:boolean)=>id==='antigravity'?['acp','--login']:id==='claude'||id==='opencode'?['auth','login']:
  id==='copilot'&&guest?['login','--device-code']:['login']

interface Login {
  id:string
  environmentId:string
  owner:object
  controller:AbortController
  status:AgentLoginView['status']
  output:string
  cursor:number
  lastInputId?:string
  pty?:IPty
  pending?:Promise<void>
}

/** Authentication traffic lives only in the owning desktop connection and never enters the event store. */
export class ProviderLogins {
  private readonly sessions=new Map<string,Login>()

  constructor(private readonly resolve=resolveAgentProgram,
    private readonly refresh:(environment:AgentEnvironment)=>Promise<AgentInventoryState>){}

  get busy(){return Array.from(this.sessions.values()).some(login=>login.status==='running')}
  running(environment:AgentEnvironment,provider:ProviderName){return this.sessions.get(environment.id+'/'+provider)?.status==='running'}

  private discard(key:string,login:Login){
    this.sessions.delete(key)
    login.output=''
    login.lastInputId=undefined
    login.controller.abort()
  }

  release(owner:object){
    for(const [key,login] of this.sessions)if(login.owner===owner)this.discard(key,login)
  }

  async close(){
    const jobs=[]
    for(const [key,login] of this.sessions){jobs.push(login.pending);this.discard(key,login)}
    await Promise.allSettled(jobs)
  }

  private async run(provider:ProviderName,environment:AgentEnvironment,login:Login){
    const {signal}=login.controller
    const timeout=setTimeout(()=>login.controller.abort(),15*60_000)
    timeout.unref()
    try{
      const program=await this.resolve(provider,environment.cwd,environment.env)
      signal.throwIfAborted()
      const pty=spawn(program.command,[...program.prefix,...loginArgs(provider,!!program.distribution)],{
        useConptyDll:process.platform==='win32',cwd:program.processCwd,env:program.env,cols:78,rows:14,name:'xterm-256color',
      })
      login.pty=pty
      const output=pty.onData(data=>{
        if(signal.aborted)return
        login.cursor+=data.length
        login.output=(login.output+data).slice(-maxOutput)
      })
      const code=await new Promise<number>(resolve=>{
        const stop=()=>{
          exit.dispose()
          try{pty.kill()}catch{}
          resolve(-1)
        }
        const exit=pty.onExit(({exitCode})=>{
          signal.removeEventListener('abort',stop)
          resolve(exitCode)
        })
        signal.addEventListener('abort',stop,{once:true})
      })
      output.dispose()
      login.pty=undefined
      signal.throwIfAborted()
      const inventory=await this.refresh(environment)
      login.status=code===0&&inventory.clients.some(client=>client.id===provider&&client.status==='ready')?'complete':'failed'
    }catch{login.status='failed'}
    finally{clearTimeout(timeout)}
  }

  request(request:Command,environment:AgentEnvironment,owner:object){
    const {payload}=request
    if(request.action==='providers.loginStatus'){
      if(!isProviderName(payload.provider)||typeof payload.operationId!=='string'||!payload.operationId||
        Object.keys(payload).some(key=>key!=='provider'&&key!=='operationId'))throw appError('invalidAccess')
      const active=this.sessions.get(environment.id+'/'+payload.provider)
      // Other connections can learn only whether the provider is busy.
      if(!active||active.status!=='running'&&(active.owner!==owner||active.id!==payload.operationId))return {state:'none'}
      if(active.owner!==owner)return {state:'busy'}
      return {state:'owned',operationId:active.id}
    }
    if(request.action==='providers.login'){
      if(!isProviderName(payload.provider)||Object.keys(payload).some(key=>key!=='provider'))throw appError('invalidAccess')
      const key=environment.id+'/'+payload.provider
      const active=this.sessions.get(key)
      if(active?.status==='running'){
        if(active.owner!==owner)throw appError('operationInProgress')
        return {operationId:active.id}
      }
      if(active)this.discard(key,active)
      const login:Login={id:request.operationId,environmentId:environment.id,owner,controller:new AbortController(),status:'running',output:'',cursor:0}
      this.sessions.set(key,login)
      login.pending=this.run(payload.provider,environment,login)
      return {operationId:login.id}
    }
    const active=[...this.sessions.entries()].find(([,login])=>login.environmentId===environment.id&&login.owner===owner&&login.id===payload.operationId)
    if(!active)throw appError('invalidAccess')
    const [key,login]=active
    if(request.action==='providers.loginClose'){
      if(Object.keys(payload).some(key=>key!=='operationId'))throw appError('invalidAccess')
      this.discard(key,login)
      return {closed:true}
    }
    if(request.action==='providers.loginWrite'){
      if(typeof payload.input!=='string'||!payload.input||payload.input.length>4096||
        Object.keys(payload).some(key=>key!=='operationId'&&key!=='input'))throw appError('invalidAccess')
      if(login.lastInputId===request.operationId)return {accepted:true}
      if(!login.pty||login.status!=='running'||login.controller.signal.aborted)throw appError('invalidAccess')
      login.pty.write(payload.input)
      login.lastInputId=request.operationId
      return {accepted:true}
    }
    const after=payload.after
    if(request.action!=='providers.loginRead'||typeof after!=='number'||!Number.isSafeInteger(after)||after<0||after>login.cursor)throw appError('invalidCursor')
    const output=login.output.slice(Math.max(0,after-(login.cursor-login.output.length)))
    const view:AgentLoginView={cursor:login.cursor,output,status:login.status,
      inputReady:!!login.pty&&login.status==='running'&&!login.controller.signal.aborted,
      ...(login.lastInputId&&{lastInputId:login.lastInputId}),
      ...(after<login.cursor-login.output.length&&{truncated:true}),
      ...(login.status==='failed'&&{issue:appError('agentLoginFailed').issue})}
    return {...view}
  }
}

import { AcpxConversation } from './acpx'
import { acpxAdapter } from './acpxAdapter'
import manifest from '../../package.json'
import { ApplicationError, appError } from "@mirai/contracts"
import {promisify} from 'node:util'
import {execFile,type ChildProcess} from 'node:child_process'
import {once} from 'node:events'
import {randomUUID} from 'node:crypto'
import {isEffortLevel,isRecord,type AccessMode,type ChatModel,type Data,type EffortLevel} from '@mirai/contracts'
import {currentAccess,providerMessageText,ProviderRejected,type NativeCommands, type ChatProvider,type Content,type OpenOptions,type Permissions,type ProviderEvent} from './provider'
import {LineRpc,RpcRequestError,type AgentLaunch} from './rpc'
import {sessionMcp} from './mcp'
import {isGlobalSessionTool} from '../sessions/permissions'
import {CodexComposerRpc} from './codexComposerRpc'
import {CodexComposerData,readSkills,type CodexMcpSession} from './codexComposer'

import {matchingNativeDirectory,resolveAgentProgram,startAgentProgram,type AgentProgram} from './program'

function codexRejection(data:unknown){
  const code=isRecord(data)?data.codexErrorInfo:data
  if(code==='contextWindowExceeded')return 'context'
  if(code==='usageLimitExceeded'||code==='rateLimitExceeded'||code==='sessionBudgetExceeded'||code==='apiKeySpendLimitExceeded')return 'quota'
}

const restrictedFeatures = {
  'features.shell_tool':false, 'features.unified_exec':false, 'features.multi_agent':false, 'features.multi_agent_v2':false,
  'features.hooks':false, 'features.browser_use':false,
  'features.computer_use':false, 'features.skill_mcp_dependency_install':false, web_search:'disabled',
}
const localOnly = {...restrictedFeatures, 'features.apps':false, 'features.plugins':false, mcp_servers:{}}

export const launchCodex=async(cwd:string,env?:NodeJS.ProcessEnv,restricted=false,signal?:AbortSignal)=>{
  return launchCodexProgram(await resolveAgentProgram('codex',cwd,env),restricted,signal)
}

async function launchCodexProgram(program:AgentProgram,restricted:boolean,signal?:AbortSignal){
  signal?.throwIfAborted()
  const overrides=restricted ? Object.entries(localOnly).flatMap(([key,value])=>['-c',
    `${key}=${typeof value==='object'?'{}':JSON.stringify(value)}`]) : []
  const child=startAgentProgram(program,[...overrides,'app-server'])
  try{await once(child,'spawn',{signal})}catch(error){child.kill();throw error}
  return {cwd:program.cwd,child,distribution:program.distribution}
}

type CodexLaunch=(cwd:string,env?:NodeJS.ProcessEnv,restricted?:boolean,signal?:AbortSignal)=>
  ReturnType<AgentLaunch> | ReturnType<typeof launchCodex>
const codexThreadId=/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i
const codexInitialize={clientInfo:{name:'mirai',version:manifest.version},capabilities:{experimentalApi:true}}

async function withRestrictedCodex<T>(program:AgentProgram, read:(rpc:LineRpc)=>Promise<T>, signal?:AbortSignal) {
  const {child}=await launchCodexProgram(program,true,signal)
  const rpc=new LineRpc(child,'Codex',async()=>{throw appError('invalidAccess')},()=>{},false)
  const stop=()=>rpc.close()
  signal?.addEventListener('abort',stop,{once:true})
  try {
    signal?.throwIfAborted()
    await rpc.request('initialize',codexInitialize,8000)
    rpc.notify('initialized')
    return await read(rpc)
  } finally {
    signal?.removeEventListener('abort',stop)
    await rpc.closeAndWait({graceful:true})
  }
}

export async function readCodexSkills(cwd:string,refresh:boolean){
  const program=await resolveAgentProgram('codex',cwd)
  try {
    return await withRestrictedCodex(program,rpc=>
      readSkills({request:(method,params={})=>rpc.request(method,params,12000)},program.cwd,refresh))
  } catch {throw appError('codexComposerUnavailable')}
}

function supportsModernSessionOperations(userAgent:unknown) {
  const version=typeof userAgent==='string'?/^mirai\/(\d+)\.(\d+)\.(\d+)(?:\s|$)/.exec(userAgent):null
  if(!version)return false
  const [major,minor,patch]=version.slice(1).map(Number)
  return major>0||minor>177||minor===177&&patch>=4
}

interface NativeCompaction {
  start:(turnId:string)=>void
  reject:(error:Error)=>void
  turnId?:string
  completedItem:boolean
}

// ACP's model config option uses the catalog id. Native turn/start uses the model slug.
async function codexModels(rpc:Pick<LineRpc,'request'>,acp:boolean,selection?:{model:string}):Promise<ChatModel[]>{
  const selectedSlug=selection?.model
  const rows=new Map<string,ChatModel>()
  const cursors=new Set<string>()
  let cursor:string|undefined
  do{
    const result=await rpc.request('model/list',cursor?{cursor}:{},12_000)
    if(!Array.isArray(result.data))throw appError('agentInvalidReply','Codex')
    for(const model of result.data){
      if(!isRecord(model))throw appError('agentInvalidReply','Codex')
      if(model.hidden===true)continue
      const value=acp?model.id:model.model
      if(typeof value!=='string'||!value.trim()||typeof model.displayName!=='string')throw appError('agentInvalidReply','Codex')
      if(selection&&selectedSlug===model.model)selection.model=value
      if(rows.has(value))continue
      const efforts=Array.isArray(model.supportedReasoningEfforts)?model.supportedReasoningEfforts.filter(isRecord)
        .map(option=>option.reasoningEffort).filter(isEffortLevel):undefined
      const defaultEffort=isEffortLevel(model.defaultReasoningEffort)&&efforts?.includes(model.defaultReasoningEffort)?model.defaultReasoningEffort:undefined
      rows.set(value,{value,displayName:model.displayName,description:String(model.description??''),
        ...efforts&&{efforts},...defaultEffort&&{defaultEffort}})
    }
    if(result.nextCursor==null)break
    if(typeof result.nextCursor!=='string'||!result.nextCursor||cursors.has(result.nextCursor))throw appError('agentInvalidReply','Codex')
    cursor=result.nextCursor
    cursors.add(cursor)
  }while(cursor)
  return [...rows.values()]
}

export class Codex implements ChatProvider {
  readonly reopenOnAccessChange = true
  openedModel?:{model:string;effort?:EffortLevel}
  private rpc?:LineRpc
  private closing?:Promise<void>
  private thread=''
  private turn=''
  private at=0
  private sending=false
  private canCompact=false
  private compaction?:NativeCompaction
  private model?:string
  private effort?:EffortLevel
  private catalog?:ChatModel[]
  private tools=new Set<string>()
  private results=new Map<string,(result:Data)=>void>()
  private mcp?: Awaited<ReturnType<typeof sessionMcp>>
  constructor(private cwd:string,private emit:(event:ProviderEvent)=>void,private permissions:Permissions,private launch:CodexLaunch=launchCodex,private catalogProbe=false){}
  async open(id?:string,tools:Data[]=[],instructions?:string,options:OpenOptions={}){
    const full = !options.summary && currentAccess(this.permissions).mode==='full-access'
    const {cwd,child,distribution}=await this.launch(this.cwd,undefined,!full,options.signal)
    if(options.signal?.aborted){child.kill();options.signal.throwIfAborted()}
    const rpc=new LineRpc(child,'Codex',(m,p,i)=>this.receive(m,p,i),(text,issue)=>this.emit({kind:'disconnected',threadId:this.thread,text,issue}),false)
    this.rpc=rpc
    this.tools=new Set(tools.map(tool=>String(tool.name)))
    const init=await rpc.request('initialize',codexInitialize)
    this.canCompact=!options.summary&&supportsModernSessionOperations(init.userAgent)
    rpc.notify('initialized')
    const auth=await rpc.request('account/read',{refreshToken:false})
    if(!auth.account && auth.requiresOpenaiAuth!==false)throw appError('codexRequiresSignInRunCodexLoginIn')
    const mcpServers: Data = {}
    if (id && options.legacyCatalog && tools.length) {
      this.mcp = await sessionMcp(tools, (tool,args) => new Promise(resolve => {
        if (!this.turn) { resolve({ success: false, text: appError('codexToolOutsideTheSession').message }); return }
        const callId = crypto.randomUUID()
        this.results.set(callId, result => {
          const items = Array.isArray(result.contentItems) ? result.contentItems : []
          resolve({ success: result.success === true, text: String(items[0]?.text ?? '') })
        })
        this.emit({ kind:'tool', threadId:this.thread, turnId:this.turn, tool, args, callId, requestId:callId })
      }), false)
      const { command, args } = this.mcp.definition
      const executable = distribution
        ? (await promisify(execFile)('wsl.exe', ['--distribution', distribution, '--exec', 'wslpath', '-a', '-u', command], { encoding: 'utf8', windowsHide: true, timeout: 12_000 })).stdout.trim()
        : command
      mcpServers.mirai = { command:executable, args }
    }
    const config = { 'features.agent_message_board':false, 'features.agent_message_board_mcp':false,
      ...(full ? {'features.shell_tool':true,'features.unified_exec':true} : localOnly), ...(Object.keys(mcpServers).length && {mcp_servers:mcpServers}) }
    const guidance = full ? instructions : [
      instructions, 'Use mirai_file for local reads, searches and text edits. Use mirai_exec for terminal commands and network access. Mirai handles approvals for writes and commands.',
    ].filter(Boolean).join('\n')
    const common = { cwd, approvalPolicy:'never', sandbox:full?'danger-full-access':'read-only',
      developerInstructions:guidance, model:options.model, config, ...(!full && {environments:[]}) }
    const response=await rpc.request(id?'thread/resume':'thread/start',{...common,...id?
      {threadId:id,...(options.summary&&{excludeTurns:true})}:{dynamicTools:tools,ephemeral:options.summary??false}})
    if(!isRecord(response.thread)||typeof response.thread.id!=='string'||(id && response.thread.id!==id))throw appError('invalidCodexConversationReference')
    this.openedModel=typeof response.model==='string'&&response.model?{model:response.model,
      ...(isEffortLevel(response.reasoningEffort)?{effort:response.reasoningEffort}:{})}:undefined
    if(this.catalogProbe)this.catalog=await codexModels(rpc,true,this.openedModel)
    this.model=options.model
    this.effort=options.effort
    this.thread=response.thread.id
    return this.thread
  }
  private async receive(method:string,p:Data,id?:string|number):Promise<Data|void>{
    if(p.threadId!==this.thread || !this.thread){if(id!==undefined)throw appError('incorrectCodexConversation');return}
    const turn=isRecord(p.turn)?p.turn:{}
    const turnId=typeof p.turnId==='string'?p.turnId:String(turn.id??'')
    const threadId=this.thread
    if(method==='turn/started'){
      this.turn=turnId;this.at=Date.now()
      if(this.compaction&&!this.compaction.turnId&&turnId){
        this.compaction.turnId=turnId
        this.compaction.start(turnId)
      }
      this.emit({kind:'started',threadId,turnId,at:this.at})
    }else if(method==='turn/completed'){
      if(this.turn===turnId)this.turn=''
      const compact=!!this.compaction&&turnId===this.compaction.turnId?this.compaction:undefined
      if(compact)this.compaction=undefined
      const missingBoundary=compact&&turn.status==='completed'&&!compact.completedItem
      if(compact?.completedItem&&turn.status==='completed'){
        this.emit({kind:'compacted',threadId,turnId})
      }
      this.emit({kind:'completed',threadId,turnId,status:turn.status==='completed'&&!missingBoundary?'completed':turn.status==='interrupted'?'interrupted':'failed',
        durationMs:Date.now()-this.at,at:Date.now(),...isRecord(turn.error)?{
          text:String(turn.error.message),rejection:codexRejection(turn.error)??'other',
        }:missingBoundary?{text:appError('codexCompactionUnconfirmed').message,issue:appError('codexCompactionUnconfirmed').issue}:{}})
    }else if(method==='item/completed'&&isRecord(p.item)&&p.item.type==='contextCompaction'){
      if(this.compaction&&turnId===this.compaction.turnId)this.compaction.completedItem=true
    }else if(method==='item/completed' && isRecord(p.item) && p.item.type==='agentMessage'){
      this.emit({kind:'item',threadId,turnId,item:{kind:'text',itemId:String(p.item.id),text:String(p.item.text),streaming:false,at:Date.now()}})
    }else if(method==='item/tool/call' && id!==undefined && isGlobalSessionTool(p.tool)){
      return { success:false, contentItems:[{type:'inputText',text:appError('sessionCommunicationActivityOnly').message}] }
    }else if(method==='item/tool/call' && id!==undefined && turnId===this.turn && this.tools.has(String(p.tool)) && isRecord(p.arguments)){
      const args=p.arguments
      return new Promise(resolve=>{
        this.results.set(String(id),resolve)
        this.emit({kind:'tool',threadId,turnId,tool:String(p.tool),args,callId:String(p.callId),requestId:String(id)})
      })
    }else if(method==='item/permissions/requestApproval')return {permissions:{},scope:'turn'}
    else if(method==='item/commandExecution/requestApproval'||method==='item/fileChange/requestApproval'){
      return {decision:'decline'}
    }else if(id!==undefined)throw appError('codexToolOutsideTheSession')
  }
  get running(){return this.sending||!!this.turn}
  async send(thread:string,content:Content,options:{priority?:'now'}={}){
    if(!this.rpc||thread!==this.thread)throw appError('codexSessionUnavailable')
    const guidance=!this.running && content.turnInstructions
    const input=[...guidance?[{type:'text',text:guidance,text_elements:[]}]:[],
      {type:'text',text:providerMessageText(content),text_elements:[]},...(content.images??[]).map(i=>({type:'image',url:'data:'+i.mediaType+';base64,'+i.data}))]
    if(this.running){
      if(!this.turn||options.priority!=='now')throw appError('codexTurnInProgress')
      await this.rpc.request('turn/steer',{threadId:thread,expectedTurnId:this.turn,input})
      return this.turn
    }
    this.sending=true
    try{
      const full=currentAccess(this.permissions).mode==='full-access'
      const res=await this.rpc.request('turn/start',{threadId:thread,input,model:this.model,effort:this.effort==='default'?null:this.effort,approvalPolicy:'never',
        sandboxPolicy:full ? {type:'dangerFullAccess'} : {type:'readOnly',networkAccess:false},
        ...(!full && {environments:[]})})
      if(!isRecord(res.turn)||typeof res.turn.id!=='string')throw appError('invalidCodexTurn')
      return res.turn.id
    }catch(error){
      const rejection=error instanceof RpcRequestError?codexRejection(error.data):undefined
      if(rejection&&error instanceof Error)throw new ProviderRejected(error.message,rejection)
      throw error
    }finally{this.sending=false}
  }
  readonly nativeCommands: NativeCommands = {
    list: () => this.commands(),
    supportsImages: false,
    execute: (thread,content) => this.runCommand(thread,content),
  }
  async runCommand(thread:string,content:Content){
    if(!this.rpc||thread!==this.thread)throw appError('codexSessionUnavailable')
    if(!this.canCompact||providerMessageText(content).trim()!=='/compact')throw appError('agentNativeCommandUnavailable')
    if(content.images?.length)throw appError('agentNativeCommandImagesUnavailable')
    if(this.running)throw appError('codexTurnInProgress')
    this.sending=true
    let start!:(turnId:string)=>void,reject!:(error:Error)=>void
    const started=new Promise<string>((resolve,fail)=>{start=resolve;reject=fail})
    const compaction:NativeCompaction={start,reject,completedItem:false}
    this.compaction=compaction
    const timeout=setTimeout(()=>compaction.reject(appError('codexCompactionUnconfirmed')),10_000)
    try{
      const [turn]=await Promise.all([started,this.rpc.request('thread/compact/start',{threadId:thread},10_000)])
      return turn
    }catch(error){
      if(this.compaction===compaction&&!compaction.turnId)this.compaction=undefined
      if(error instanceof RpcRequestError&&error.code===-32601){
        this.canCompact=false
        this.emit({kind:'commandsChanged',threadId:thread})
        throw appError('agentNativeCommandUnavailable')
      }
      throw error
    }finally{
      clearTimeout(timeout)
      this.sending=false
    }
  }
  async history(thread:string){
    if(!this.rpc||thread!==this.thread)throw appError('invalidCodexConversation')
    const data=await this.rpc.request('thread/read',{threadId:thread,includeTurns:true})
    return isRecord(data.thread)&&Array.isArray(data.thread.turns)?data.thread.turns.filter(isRecord):[]
  }
  async findHandoffReceipt(thread:string,marker:string,turnId?:string){
    const turn=(await this.history(thread)).find(entry=>entry.status==='completed'&&(!turnId||entry.id===turnId)&&
      Array.isArray(entry.items)&&entry.items.some(item=>isRecord(item)&&item.type==='userMessage'&&Array.isArray(item.content)&&
        item.content.some(part=>isRecord(part)&&typeof part.text==='string'&&part.text.startsWith(marker))))
    return typeof turn?.id==='string'?turn.id:undefined
  }
  async interrupt(){if(this.turn)await this.rpc?.request('turn/interrupt',{threadId:this.thread,turnId:this.turn})}
  toolResult(id:number|string,text:string,success:boolean){
    this.results.get(String(id))?.({contentItems:[{type:'inputText',text}],success})
    this.results.delete(String(id))
  }
  setAccess(mode:AccessMode,mediated:boolean){Object.assign(this.permissions,{mode,mediated})}
  async setModel(model?:string){this.model=model}
  async setEffort(effort?:EffortLevel){this.effort=effort}
  async models():Promise<ChatModel[]>{
    if(!this.rpc)throw appError('agentInvalidReply','Codex')
    return this.catalog??codexModels(this.rpc,false)
  }
  async commands(){
    return this.canCompact&&this.rpc?[{name:'compact',description:'Compact conversation context',argumentHint:''}]:[]
  }
  async close() {
    const rpc=this.rpc
    if (!rpc) return this.closing
    this.rpc=undefined
    this.compaction?.reject(appError('connectionClosed'))
    this.compaction=undefined
    this.mcp?.close()
    this.mcp=undefined
    this.turn=''
    for (const id of this.results.keys()) this.toolResult(id,'Sessão encerrada',false)
    this.closing=rpc.closeAndWait({graceful:true})
    await this.closing
  }
}

export class CodexAcpx extends AcpxConversation {
  readonly reopenOnAccessChange=true
  private composerData?:CodexComposerData
  private mcpManager?:{rpc:LineRpc; ready:Promise<CodexMcpSession>}
  private readonly internalMcpName:string
  private opening?:Data
  private readonly composerRpc=new CodexComposerRpc((method,params)=>{
    if(method==='opening'&&!this.thread){
      if(params.method!=='model/list'||this.opening?.reason==='ok'||!this.opening)this.opening=params
      return
    }
    if(!this.thread)return
    if(method==='skills/changed'){
      this.composerData?.invalidateSkills()
      this.emit({kind:'codexComposerChanged',threadId:this.thread,panel:'skills'})
    }else if(method==='thread/tokenUsage/updated'){
      if(params.threadId===this.thread)this.composerData?.tokenUsage(params.tokenUsage)
    }else if((!params.threadId||params.threadId===this.thread)&&this.access().mode==='full-access'){
      this.notifyMcp(method,params,()=>this.composerRpc.request('config/mcpServer/reload'))
    }
  })

  private notifyMcp(method:string,params:Data,reload:()=>Promise<Data>){
    if(!this.thread||params.name===this.internalMcpName||params.name==='mirai')return
    if(method==='mcpServer/startupStatus/updated'){
      this.emit({kind:'codexComposerChanged',threadId:this.thread,panel:'mcp'})
    }else if(method==='mcpServer/oauthLogin/completed'){
      const threadId=this.thread, serverName=params.name
      if(typeof serverName!=='string'||!serverName)return
      const environmentId=typeof params.environmentId==='string'?params.environmentId:undefined
      const notify=(login:'complete'|'failed')=>{
        if(threadId===this.thread)this.emit({kind:'codexComposerChanged',threadId,panel:'mcp',login,serverName,environmentId})
      }
      if(params.success===true)void reload().then(()=>notify('complete'),()=>notify('failed'))
      else notify('failed')
    }
  }

  constructor(cwd:string,emit:(event:ProviderEvent)=>void,permissions:Permissions,
    private source=(path:string)=>resolveAgentProgram('codex',path),adapter=acpxAdapter){
    const mcpName='mirai_'+randomUUID().replaceAll('-','').slice(0,16)
    super(cwd,'codex',emit,async options=>{
      const program=await source(cwd)
      options.signal?.throwIfAborted()
      const full=!options.summary&&currentAccess(permissions).mode==='full-access'
      const config={
        approval_policy:'never',sandbox_mode:full?'danger-full-access':'read-only',
        'features.agent_message_board':false,'features.agent_message_board_mcp':false,
        ...(full?{'features.shell_tool':true,'features.unified_exec':true}:localOnly),
      }
      const shim=!program.distribution&&program.command===process.execPath&&program.prefix.length>0
      const launched=await adapter(program,'codex-acp.mjs',{
        CODEX_PATH:shim?process.execPath:program.binary,CODEX_CONFIG:JSON.stringify(config),
        MIRAI_CODEX_RESTRICTED:full?'0':'1',
        MIRAI_CODEX_MCP_NAME:mcpName,
        ...(shim&&{MIRAI_CODEX_LAUNCHER:JSON.stringify([program.command,...program.prefix])}),
      })
      return {...launched,mcpName}
    },permissions)
    this.internalMcpName=mcpName
  }

  override createCatalogProbe(){
    if(!this.permissions)throw appError('invalidAccess')
    return new Codex(this.cwd,this.emit,this.permissions,async(cwd,_env,_restricted,signal)=>
      launchCodexProgram(await this.source(cwd),true,signal),true)
  }

  async readModelCatalog(signal:AbortSignal){
    const program=await this.source(this.cwd)
    signal.throwIfAborted()
    try {
      return await withRestrictedCodex(program,rpc=>codexModels(rpc,true),signal)
    } catch(error) {
      if(error instanceof RpcRequestError&&error.code===401)throw appError('codexCatalogAuth')
      throw error
    }
  }

  override async models(){
    const models=await super.models()
    if(!models.some(model=>model.efforts===undefined))return models
    // A resumed thread owns the selection and may narrow the catalog.
    const native=await codexModels(this.composerRpc,true).catch(()=>[])
    const byId=new Map(native.map(row=>[row.value,row]))
    return models.map(row=>row.efforts===undefined?byId.get(row.value)??row:row)
  }

  protected override attachProcess(child:ChildProcess){
    this.composerRpc.attach(child)
    child.once('close',()=>{void this.closeMcpManager()})
  }

  override async open(id?:string,tools:Data[]=[],instructions='',options:OpenOptions={}){
    const restricted=this.access().mode==='ask-for-approval'
    const guidance='Use mirai_file for local reads, searches and edits. Use mirai_exec for terminal commands and network access. Mirai handles approvals for writes and commands.'
    const thread=await super.open(id,tools,restricted?[instructions,guidance].filter(Boolean).join('\n'):instructions,options)
      .catch(error=>{
        const detail=this.opening
        if(error instanceof ApplicationError||options.signal?.aborted)throw error
        if(isRecord(error)&&error.code===-32000&&String(error.message).startsWith('Authentication required'))
          throw appError('codexRequiresSignInRunCodexLoginIn')
        if((detail?.reason==='missing'||detail?.reason==='unloaded')&&id&&detail.threadId===id&&detail.method==='thread/read')
          throw appError('codexHistoryUnavailable')
        if(detail?.reason==='auth'&&detail.method!=='model/list')throw appError('codexRequiresSignInRunCodexLoginIn')
        if(/AgentStartupError|before initialize completed/.test(String(error)))
          throw appError('codexAdapterStartup',manifest.version,/Dynamic require/.test(String(error))?'ERR_DYNAMIC_REQUIRE':'ACP_INITIALIZE')
        const stage=detail&&detail.reason!=='ok'?detail.method:(id?'session/resume':'session/new')
        throw appError('codexOpenFailed',stage,typeof detail?.code==='number'?detail.code:'ACP')
      })
    try{await this.setNativeMode(restricted||options.summary?'read-only':'agent-full-access')}
    catch(error){await this.close();throw error}
    this.composerData=new CodexComposerData(this.composerRpc,thread,this.program?.cwd??this.cwd,this.internalMcpName)
    return thread
  }

  // With MCP servers, ACP may fail its preliminary thread/read before issuing
  // thread/resume. Confirm the exact missing rollout on an isolated, restricted
  // app-server only after the service has established that no turn was sent.
  readonly historyRecovery = {confirmMissing:(thread:string)=>this.confirmMissingHistory(thread)}

  private async confirmMissingHistory(threadId:string){
    if(!codexThreadId.test(threadId)||this.opening?.threadId!==threadId)return false
    if(this.opening.reason==='missing')return true
    if(this.opening.reason!=='unloaded')return false
    const program=await this.source(this.cwd)
    try {
      await withRestrictedCodex(program,rpc=>rpc.request('thread/resume',
        {threadId,excludeTurns:true,sandbox:'read-only',approvalPolicy:'never',environments:[]},8000))
      return false
    } catch(error) {
      if(error instanceof RpcRequestError&&error.code===401)throw appError('codexRequiresSignInRunCodexLoginIn')
      return error instanceof RpcRequestError&&error.code===-32600&&error.message==='Codex: no rollout found for thread id '+threadId
    }
  }

  async codexComposer(action:string,payload:Data){
    const composer=this.composerData
    if(!composer)throw appError('codexComposerUnavailable')
    if(!action.startsWith('mcp.'))return composer.read(action,payload)
    if(this.access().mode==='full-access')return composer.mcp(action,payload)
    if(!this.program)throw appError('codexComposerUnavailable')
    return composer.mcp(action,payload,await this.openMcpManager(this.program))
  }

  private openMcpManager(program:AgentProgram){
    if(this.mcpManager)return this.mcpManager.ready
    // Tool calls need a native thread. This one serves the panel and never runs a model turn.
    const rpc=new LineRpc(startAgentProgram(program,['app-server']),'Codex',async(method,params,id)=>{
      if(id!==undefined)throw appError('invalidAccess')
      if(this.mcpManager?.rpc===rpc&&this.composerData)
        this.notifyMcp(method,params,()=>rpc.request('config/mcpServer/reload',{},12_000))
    },()=>{
      if(this.mcpManager?.rpc===rpc)this.mcpManager=undefined
    },false)
    const ready=(async()=>{
      await rpc.request('initialize',codexInitialize,8000)
      rpc.notify('initialized')
      const response=await rpc.request('thread/start',{cwd:program.cwd,ephemeral:true,sandbox:'read-only',
        approvalPolicy:'never',config:restrictedFeatures},12_000)
      if(!isRecord(response.thread)||response.thread.ephemeral!==true||typeof response.thread.id!=='string'||
        !matchingNativeDirectory(program.cwd,response.thread.cwd))throw appError('codexComposerUnavailable')
      return {threadId:response.thread.id,request:(method:string,params:Data={})=>rpc.request(method,params,12_000)}
    })().catch(async error=>{
      await rpc.closeAndWait({graceful:true})
      if(this.mcpManager?.rpc===rpc)this.mcpManager=undefined
      throw error
    })
    this.mcpManager={rpc,ready}
    return ready
  }

  private async closeMcpManager(){
    const manager=this.mcpManager
    await manager?.rpc.closeAndWait({graceful:true})
    if(this.mcpManager===manager)this.mcpManager=undefined
  }

  override async close(){
    this.composerData=undefined
    await Promise.all([super.close(),this.closeMcpManager()])
  }

  async preparePrompt(text:string){return await this.composerData?.prompt(text)??text}

  async history(threadId:string){
    if(threadId!==this.thread||!codexThreadId.test(threadId))throw appError('invalidCodexConversation')
    const program=this.program??await this.source(this.cwd)
    const rpc=new LineRpc(startAgentProgram(program,['app-server']),'Codex',async()=>undefined,()=>{},false)
    try{
      const init=await rpc.request('initialize',codexInitialize,8000)
      if(typeof init.codexHome!=='string'||!init.codexHome)throw appError('nativeHistoryUnverified')
      rpc.notify('initialized')
      const response=await rpc.request('thread/read',{threadId,includeTurns:true},8000)
      const thread=response.thread
      if(!isRecord(thread)||thread.id!==threadId||!matchingNativeDirectory(program.cwd,thread.cwd)||!Array.isArray(thread.turns))
        throw appError('nativeHistoryUnverified')
      return thread.turns.filter(isRecord)
    }finally{await rpc.closeAndWait({graceful:true})}
  }
}

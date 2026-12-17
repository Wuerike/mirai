import { AcpxConversation } from './acpx'
import { acpxAdapter } from './acpxAdapter'
import { AcpxMetadata } from './acpxMetadata'
import manifest from '../../package.json'
import { appError } from "@mirai/contracts"
import {promisify} from 'node:util'
import {execFile} from 'node:child_process'
import {once} from 'node:events'
import {randomUUID} from 'node:crypto'
import {isEffortLevel,isRecord,type AccessMode,type ChatModel,type Data,type EffortLevel} from '@mirai/contracts'
import {awaitAgentExit,currentAccess,providerMessageText,ProviderRejected,type ChatProvider,type Content,type OpenOptions,type Permissions,type ProviderEvent,
  type SessionTerminalContext} from './provider'
import {LineRpc,RpcRequestError,type AgentLaunch} from './rpc'
import {sessionMcp} from './mcp'
import {isGlobalSessionTool} from '../sessions/permissions'

import {matchingNativeDirectory,resolveAgentProgram,startAgentProgram,type AgentProgram} from './program'
import type { SessionViewOrigin } from '../sessions/sessionViewState'
import type { NativeViewHistory } from '../sessions/importNativeHistory'

function codexRejection(data:unknown){
  const code=isRecord(data)?data.codexErrorInfo:data
  if(code==='contextWindowExceeded')return 'context'
  if(code==='usageLimitExceeded'||code==='rateLimitExceeded'||code==='sessionBudgetExceeded'||code==='apiKeySpendLimitExceeded')return 'quota'
}

const localOnly = {
  'features.shell_tool':false, 'features.unified_exec':false, 'features.multi_agent':false, 'features.multi_agent_v2':false,
  'features.apps':false, 'features.plugins':false, 'features.hooks':false, 'features.browser_use':false,
  'features.computer_use':false, 'features.skill_mcp_dependency_install':false, web_search:'disabled',
  mcp_servers:{},
}

export const launchCodex=async(cwd:string,env?:NodeJS.ProcessEnv,restricted=false,signal?:AbortSignal)=>{
  const program=await resolveAgentProgram('codex',cwd,env)
  signal?.throwIfAborted()
  const overrides=restricted ? Object.entries(localOnly).flatMap(([key,value])=>['-c',
    `${key}=${typeof value==='object'?'{}':JSON.stringify(value)}`]) : []
  const child=startAgentProgram(program,[...overrides,'app-server'])
  try{await once(child,'spawn',{signal})}catch(error){child.kill();throw error}
  return {cwd:program.cwd,child,distribution:program.distribution,program}
}

type CodexLaunch=(cwd:string,env?:NodeJS.ProcessEnv,restricted?:boolean,signal?:AbortSignal)=>
  ReturnType<AgentLaunch> & {program?:AgentProgram} | ReturnType<typeof launchCodex>
const codexThreadId=/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i
const codexInitialize={clientInfo:{name:'mirai',version:manifest.version},capabilities:{experimentalApi:true}}

function supportsModernSessionOperations(userAgent:unknown) {
  const version=typeof userAgent==='string'?/^mirai\/(\d+)\.(\d+)\.(\d+)(?:\s|$)/.exec(userAgent):null
  if(!version)return false
  const [major,minor,patch]=version.slice(1).map(Number)
  return major>0||minor>177||minor===177&&patch>=4
}

async function codexTerminalPolicy(rpc:LineRpc,cwd:string,threadId:string):Promise<Data> {
  // The app-server can resolve its own defaults and named profiles without a model turn.
  const native=await rpc.request('thread/start',{cwd,ephemeral:true},8000)
  if(!isRecord(native.thread)||native.thread.ephemeral!==true||typeof native.thread.id!=='string'||native.thread.id===threadId)
    throw appError('agentTerminalOriginUnavailable')
  const {approvalPolicy,approvalsReviewer,activePermissionProfile,sandbox}=native
  if(typeof approvalPolicy!=='string'&&!(isRecord(approvalPolicy)&&isRecord(approvalPolicy.granular)))
    throw appError('agentTerminalOriginUnavailable')
  const review=typeof approvalsReviewer==='string'?{approvalsReviewer}:{}
  if(isRecord(activePermissionProfile)&&typeof activePermissionProfile.id==='string'&&activePermissionProfile.id)
    return {threadId,approvalPolicy,...review,permissions:activePermissionProfile.id}
  if(!isRecord(sandbox)||typeof sandbox.type!=='string')throw appError('agentTerminalOriginUnavailable')
  return {threadId,approvalPolicy,...review,sandboxPolicy:sandbox}
}

interface NativeCompaction {
  start:(turnId:string)=>void
  reject:(error:Error)=>void
  turnId?:string
  completedItem:boolean
}

async function codexTerminalMessages(rpc:LineRpc,cwd:string,id:string) {
  const query={threadId:id}
  const {thread}=await rpc.request('thread/read',{...query,includeTurns:false},8000)
  if(!isRecord(thread)||thread.id!==id||!matchingNativeDirectory(cwd,thread.cwd))throw appError('agentTerminalOriginUnavailable')
  const turns:Data[]=[]
  if(thread.historyMode==='legacy'){
    const {thread:full}=await rpc.request('thread/read',{...query,includeTurns:true},8000)
    if(!isRecord(full)||full.id!==id||!matchingNativeDirectory(cwd,full.cwd)||!Array.isArray(full.turns))throw appError('nativeHistoryUnverified')
    turns.push(...full.turns)
  }else{
    const seen=new Set<string>()
    let cursor:string|undefined
    do {
      const page=await rpc.request('thread/turns/list',{...query,limit:100,itemsView:'full',sortDirection:'asc',cursor},8000)
      if(!Array.isArray(page.data)|| (page.nextCursor!=null&&(typeof page.nextCursor!=='string'||!page.nextCursor||seen.has(page.nextCursor))))
        throw appError('nativeHistoryUnverified')
      for(const turn of page.data)turns.push(turn)
      cursor=typeof page.nextCursor==='string'?page.nextCursor:undefined
      if(cursor)seen.add(cursor)
    }while (cursor)
  }
  const messages:NativeViewHistory['messages'][number][]=[]
  for(const turn of turns){
    if(!isRecord(turn)||typeof turn.id!=='string'||!Array.isArray(turn.items)||
        (turn.itemsView!==undefined&&turn.itemsView!=='full'))throw appError('nativeHistoryUnverified')
    for(const item of turn.items){
      if(!isRecord(item))throw appError('nativeHistoryUnverified')
      const role=item.type==='userMessage'?'user':item.type==='agentMessage'&&turn.status==='completed'?'assistant':undefined
      if(!role)continue
      if(typeof item.id!=='string'||!item.id)throw appError('nativeHistoryUnverified')
      const text=role==='user'&&Array.isArray(item.content)?item.content.filter(isRecord)
        .filter(part=>part.type==='text'&&typeof part.text==='string').map(part=>String(part.text)).join('\n'):item.text
      if(typeof text!=='string')throw appError('nativeHistoryUnverified')
      if(!text.trim())continue
      const time=role==='user'?turn.startedAt:turn.completedAt
      messages.push({id:turn.id+':'+item.id,role,text,at:typeof time==='number'?time*1000:0})
    }
  }
  return messages
}

export class Codex implements ChatProvider {
  readonly reopenOnAccessChange = true
  openedModel?:{model:string;effort?:EffortLevel}
  private rpc?:LineRpc
  private closing?:Promise<void>
  private thread=''
  private profile?:string
  private program?:AgentProgram
  private empty=false
  private turn=''
  private at=0
  private sending=false
  private canCompact=false
  private supportsDaemonFlag=false
  private compaction?:NativeCompaction
  private model?:string
  private effort?:EffortLevel
  private tools=new Set<string>()
  private results=new Map<string,(result:Data)=>void>()
  private mcp?: Awaited<ReturnType<typeof sessionMcp>>
  constructor(private cwd:string,private emit:(event:ProviderEvent)=>void,private permissions:Permissions,private launch:CodexLaunch=launchCodex){}
  async open(id?:string,tools:Data[]=[],instructions?:string,options:OpenOptions={}){
    const full = !options.summary && currentAccess(this.permissions).mode==='full-access'
    const {cwd,child,distribution,program}=await this.launch(this.cwd,undefined,!full,options.signal)
    if(options.signal?.aborted){child.kill();options.signal.throwIfAborted()}
    const rpc=new LineRpc(child,'Codex',(m,p,i)=>this.receive(m,p,i),(text,issue)=>this.emit({kind:'disconnected',threadId:this.thread,text,issue}),false)
    this.rpc=rpc
    this.tools=new Set(tools.map(tool=>String(tool.name)))
    const init=await rpc.request('initialize',codexInitialize)
    this.supportsDaemonFlag=supportsModernSessionOperations(init.userAgent)
    this.canCompact=!options.summary&&this.supportsDaemonFlag
    this.profile=typeof init.codexHome==='string'?init.codexHome:undefined
    this.program=program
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
    this.model=options.model
    this.effort=options.effort
    this.thread=response.thread.id
    this.empty=!id&&!options.summary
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
        this.empty=false
        this.emit({kind:'compacted',threadId,turnId})
      }
      this.emit({kind:'completed',threadId,turnId,status:turn.status==='completed'&&!missingBoundary?'completed':turn.status==='interrupted'?'interrupted':'failed',
        durationMs:Date.now()-this.at,at:Date.now(),...isRecord(turn.error)?{
          text:String(turn.error.message),rejection:codexRejection(turn.error)??'other',
        }:missingBoundary?{text:appError('codexCompactionUnconfirmed').message}:{}})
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
    const input=[{type:'text',text:providerMessageText(content),text_elements:[]},...(content.images??[]).map(i=>({type:'image',url:'data:'+i.mediaType+';base64,'+i.data}))]
    if(this.running){
      if(!this.turn||options.priority!=='now')throw appError('codexTurnInProgress')
      await this.rpc.request('turn/steer',{threadId:thread,expectedTurnId:this.turn,input})
      return this.turn
    }
    this.sending=true
    this.empty=false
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
  async prepareTerminal({threadId,title,model,effort}:SessionTerminalContext) {
    const {rpc,program,profile}=this
    if(!rpc||!program||!profile||threadId!==this.thread||!codexThreadId.test(threadId))
      throw appError('agentTerminalOriginUnavailable')
    if(this.empty)await rpc.request('thread/name/set',{threadId,name:title},8000)
    const messages=await codexTerminalMessages(rpc,program.cwd,threadId)
    const policy=this.supportsDaemonFlag?await codexTerminalPolicy(rpc,program.cwd,threadId):undefined
    const args=[...this.supportsDaemonFlag?['--no-daemon']:[],'resume',threadId]
    if(model)args.push('--model',model)
    if(effort)args.push('--config','model_reasoning_effort='+JSON.stringify(effort))
    return {origin:{provider:'codex' as const,threadId,profile,cwd:this.cwd,
      checkpoint:messages.length?{id:messages.at(-1)!.id}:null},program,
      args,
      ...(policy&&{applyNativePolicy:async()=>{await rpc.request('thread/settings/update',policy,8000)}})}
  }
  async readTerminalHistory(origin:SessionViewOrigin) {
    const {threadId,checkpoint:since}=origin
    if(origin.provider!=='codex'||origin.cwd!==this.cwd||!codexThreadId.test(threadId))
      throw appError('agentTerminalOriginUnavailable')
    const {cwd,child}=await this.launch(this.cwd,undefined,true)
    const rpc=new LineRpc(child,'Codex',async()=>undefined,()=>{},false)
    try{
      const init=await rpc.request('initialize',codexInitialize,8000)
      rpc.notify('initialized')
      if(init.codexHome!==origin.profile)throw appError('agentTerminalOriginUnavailable')
      const messages=await codexTerminalMessages(rpc,cwd,threadId)
      const last=since===null?-1:messages.findIndex(m=>m.id===since.id)
      if(since!==null&&last<0)throw appError('nativeHistoryUnverified')
      return {...origin,since,checkpoint:messages.length?{id:messages.at(-1)!.id}:null,complete:true,messages:messages.slice(last+1)}
    }finally{await rpc.closeAndWait()}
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
    const result=await this.rpc?.request('model/list',{})
    if(!Array.isArray(result?.data))throw appError('agentInvalidReply','Codex')
    return result.data.flatMap(model=>{
      if(!isRecord(model))throw appError('agentInvalidReply','Codex')
      if(model.hidden===true)return []
      if(typeof model.model!=='string'||typeof model.displayName!=='string')throw appError('agentInvalidReply','Codex')
      const efforts=Array.isArray(model.supportedReasoningEfforts)?model.supportedReasoningEfforts.filter(isRecord)
        .map(option=>option.reasoningEffort).filter(isEffortLevel):[]
      const defaultEffort=isEffortLevel(model.defaultReasoningEffort)&&efforts.includes(model.defaultReasoningEffort)?model.defaultReasoningEffort:undefined
      return [{value:model.model,displayName:model.displayName,description:String(model.description??''),
        ...(efforts.length?{efforts}:{}),...(defaultEffort?{defaultEffort}:{})}]
    })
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
  private readonly metadata:AcpxMetadata

  constructor(cwd:string,emit:(event:ProviderEvent)=>void,permissions:Permissions,
    private source=(path:string)=>resolveAgentProgram('codex',path),adapter=acpxAdapter){
    const metadata=new AcpxMetadata()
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
      const launch=launched.launchProcess
      return {...launched,mcpName,launchProcess:launch&&((...args)=>metadata.attach(launch(...args)))}
    },permissions)
    this.metadata=metadata
  }

  override async open(id?:string,tools:Data[]=[],instructions='',options:OpenOptions={}){
    const restricted=this.access().mode==='ask-for-approval'
    const guidance='Use mirai_file for local reads, searches and edits. Use mirai_exec for terminal commands and network access. Mirai handles approvals for writes and commands.'
    const thread=await super.open(id,tools,restricted?[instructions,guidance].filter(Boolean).join('\n'):instructions,options)
    try{await this.setNativeMode(restricted||options.summary?'read-only':'agent-full-access')}
    catch(error){await this.close();throw error}
    return thread
  }

  private async native<T>(callback:(rpc:LineRpc,program:AgentProgram,profile:string)=>Promise<T>){
    const program=this.program??await this.source(this.cwd)
    const child=startAgentProgram(program,['app-server'])
    const rpc=new LineRpc(child,'Codex',async()=>undefined,()=>{},false)
    try{
      const init=await rpc.request('initialize',codexInitialize,8000)
      const profile=init.codexHome
      if(typeof profile!=='string'||!profile)throw appError('agentTerminalOriginUnavailable')
      rpc.notify('initialized')
      return await callback(rpc,program,profile)
    }finally{await rpc.closeAndWait({graceful:true})}
  }

  async prepareTerminal({threadId,title,model,effort}:SessionTerminalContext){
    if(!this.program||threadId!==this.thread||!codexThreadId.test(threadId))throw appError('agentTerminalOriginUnavailable')
    if(this.created&&!this.hasPrompted)await this.metadata.setTitle(threadId,title)
    return this.native(async(rpc,program,profile)=>{
      const messages=await codexTerminalMessages(rpc,program.cwd,threadId)
      const policy=await codexTerminalPolicy(rpc,program.cwd,threadId)
      const args=['--no-daemon','resume',threadId]
      if(model)args.push('--model',model)
      if(effort)args.push('--config',`model_reasoning_effort=${JSON.stringify(effort)}`)
      return {
        origin:{provider:'codex' as const,threadId,profile,cwd:this.cwd,checkpoint:messages.length?{id:messages.at(-1)!.id}:null},
        program,args,
        applyNativePolicy:async()=>{
          await awaitAgentExit(this.close())
          await this.native(async(assistant,source,activeProfile)=>{
            if(activeProfile!==profile)throw appError('agentTerminalOriginUnavailable')
            const {thread}=await assistant.request('thread/resume',{threadId,cwd:source.cwd,excludeTurns:true},8000)
            if(!isRecord(thread)||thread.id!==threadId||!matchingNativeDirectory(source.cwd,thread.cwd))
              throw appError('agentTerminalOriginUnavailable')
            await assistant.request('thread/settings/update',policy,8000)
          })
        },
      }
    })
  }

  async readTerminalHistory(origin:SessionViewOrigin){
    const {threadId,checkpoint:since}=origin
    if(origin.provider!=='codex'||origin.cwd!==this.cwd||!codexThreadId.test(threadId))
      throw appError('agentTerminalOriginUnavailable')
    return this.native(async(rpc,program,profile)=>{
      if(profile!==origin.profile)throw appError('agentTerminalOriginUnavailable')
      const messages=await codexTerminalMessages(rpc,program.cwd,threadId)
      const last=since===null?-1:messages.findIndex(message=>message.id===since.id)
      if(since!==null&&last<0)throw appError('nativeHistoryUnverified')
      return {...origin,since,checkpoint:messages.length?{id:messages.at(-1)!.id}:null,complete:true,messages:messages.slice(last+1)}
    })
  }

  async history(threadId:string){
    if(threadId!==this.thread||!codexThreadId.test(threadId))throw appError('invalidCodexConversation')
    return this.native(async(rpc,program)=>{
      const response=await rpc.request('thread/read',{threadId,includeTurns:true},8000)
      const thread=response.thread
      if(!isRecord(thread)||thread.id!==threadId||!matchingNativeDirectory(program.cwd,thread.cwd)||!Array.isArray(thread.turns))
        throw appError('nativeHistoryUnverified')
      return thread.turns.filter(isRecord)
    })
  }
}

import { appError, eventErrorFields } from "@mirai/contracts"
import { randomUUID } from 'node:crypto'
import { stat } from 'node:fs/promises'
import { isDeepStrictEqual } from 'node:util'
import type { ClaudeFrame } from './claudeProtocol'
import { isEffortLevel, isRecord, type AccessMode, type ChatModel, type Data, type EffortLevel } from '@mirai/contracts'
import { getClaudeSession, getClaudeSessionAt, claudeHandoffReceipt, claudeSessionId, claudeTranscriptLocation, claudeTerminalMessages } from './claudeHistory'
import { openClaudeTransport, type ClaudeProgramSource } from './claudeTransport'
import { resolveAgentProgram, type AgentProgram } from './program'
import type { SessionViewOrigin } from '../sessions/sessionViewState'
import { createTranslator, type TimelineEvent } from './translate'
import { isGlobalSessionTool } from '../sessions/permissions'
import type { Question } from '../sessions/requests'

import { accessUnchanged, currentAccess, isNativeCommandName, providerCommandName, providerMessageText, ProviderRejected,
  type ChatProvider, type Content, type NativeCommand, type OpenOptions, type Permissions, type ProviderEvent, type ProviderRejection,
  type SessionTerminalContext } from './provider'

export function questionsOf(input: Record<string, unknown>): Question[] {
  return (Array.isArray(input.questions) ? input.questions.filter(isRecord) : []).map(q => ({ question: String(q.question ?? ''),
    ...(typeof q.header === 'string' ? { header: q.header } : {}), multiSelect: q.multiSelect === true,
    options: (Array.isArray(q.options) ? q.options.filter(isRecord) : []).map(o => ({ label: String(o.label ?? ''),
      ...(typeof o.description === 'string' ? { description: o.description } : {}) })) }))
}

const taskEvents=new Set(['task_started','task_progress','task_updated','task_notification'])

interface Turn {
  id:string; at:number; ids:Set<string>; steers:Set<string>; agent?:boolean; rejection?:ProviderRejection
  accepted:()=>void; reject:(err:Error)=>void; command?:true; hasText?:boolean
}
function commandList(value:unknown):NativeCommand[] {
  return Array.isArray(value)?value.filter(isRecord).flatMap(c=>isNativeCommandName(c.name)?
    [{name:c.name,description:typeof c.description==='string'?c.description:'',
      argumentHint:typeof c.argumentHint==='string'?c.argumentHint:''}]:[]):[]
}

async function requireClaudeProfile(profile:string) {
  if(!await stat(profile).then(info=>info.isDirectory(),()=>false))throw appError('agentTerminalProfileUnavailable')
}
export async function claudeNativePlan(program:AgentProgram,cwd:string,
  {threadId,model,effort}:SessionTerminalContext,hadConversation:boolean){
  if(program.processCwd!==cwd)throw appError('agentTerminalOriginUnavailable')
  const location=await claudeTranscriptLocation(program)
  if(hadConversation)await requireClaudeProfile(location.profile)
  const {exists,messages}=await claudeTerminalMessages(location,threadId)
  if(!exists&&hadConversation)throw appError('agentTerminalOriginUnavailable')
  const origin={provider:'claude' as const,threadId,profile:location.profile,cwd,
    checkpoint:messages.length?{id:messages.at(-1)!.id}:null}
  const args=[exists?'--resume':'--session-id',threadId]
  if(model)args.push('--model',model)
  if(effort)args.push('--effort',effort)
  return {origin,program,args}
}

export async function claudeNativeHistory(program:AgentProgram,cwd:string,origin:SessionViewOrigin){
  const {threadId,checkpoint:since}=origin
  if(origin.provider!=='claude'||origin.cwd!==cwd||program.processCwd!==cwd)
    throw appError('agentTerminalOriginUnavailable')
  const location=await claudeTranscriptLocation(program)
  if(location.profile!==origin.profile)throw appError('agentTerminalOriginUnavailable')
  if(since!==null)await requireClaudeProfile(location.profile)
  const {exists,messages}=await claudeTerminalMessages(location,threadId)
  const last=since===null?-1:messages.findIndex(m=>m.id===since.id)
  if(since!==null&&last<0)throw appError('nativeHistoryUnverified')
  return {exists,history:{...origin,since,checkpoint:messages.length?{id:messages.at(-1)!.id}:null,
    complete:true,messages:messages.slice(last+1)}}
}

/**
 * Whether a frame answers one of the turn's messages: its replayed echo, or a frame Claude Code stamps with the messages it consumed
 * (CLI 2.1.345: `system/init` first, also before a local command's output, which comes ahead of the echo).
 */
function stamped(turn:Turn,event:ClaudeFrame) {
  if(event.type==='user' && event.uuid && turn.ids.has(event.uuid)) return true
  const {user_message_uuid:one,user_message_uuids:all}=event as {user_message_uuid?:string;user_message_uuids?:string[]}
  return (all ?? (one ? [one] : [])).some(id=>turn.ids.has(id))
}

export class Claude implements ChatProvider {
  private thread=''
  private nativeProgram?:AgentProgram
  private verifiedEmpty?:string
  private hadConversation=false
  /** The turn Claude Code's frames go to. */
  private active?: Turn
  /** The person's turn once written, until Claude Code's first frame stamped with its message: frames before that one belong to a turn Claude Code started by itself. */
  private waiting?: Turn
  private process?: Awaited<ReturnType<typeof openClaudeTransport>>
  private closed=false
  private translator:ReturnType<typeof createTranslator>
  private ticker?: NodeJS.Timeout
  private callbacks=new Map<string,(response:{text:string;success:boolean})=>void>()
  private advertisedCommands?:NativeCommand[]
  /** Sent with the next message, in a text block before it: the instructions fixed at open no longer tell the current access mode. */
  private note?:string
  /** Full names of the tools this process registered on Mirai's MCP server. */
  private own=new Set<string>()
  constructor(private cwd:string,private emit:(e:ProviderEvent)=>void,private permissions?:Permissions,private program?:ClaudeProgramSource) {
    this.translator=createTranslator(cwd)
  }

  private async card(tool:string,input:Record<string,unknown>,{signal,agentID}:{signal:AbortSignal;agentID?:string}):Promise<Data> {
    if (isGlobalSessionTool(tool)) return { behavior: 'deny', message: appError('sessionCommunicationActivityOnly').message }
    if(!this.permissions) return {behavior:'deny',message:'Esta sessão não usa ferramentas.'}
    if(this.own.has(tool)||tool==='ToolSearch') return {behavior:'allow',updatedInput:input}
    const question=tool==='AskUserQuestion'
    const kind=tool==='Bash'||tool==='PowerShell' ? 'terminal' : ['Read','Glob','Grep'].includes(tool) ? 'read' : undefined
    const access=currentAccess(this.permissions)
    // A subagent's card (agentID = its task id) waits for that subagent, also after the turn that launched it ended.
    const answer=await this.permissions.ask(this.active?.id??this.waiting?.id,{kind:question ? 'question' : 'approval',tool,input,signal,...(agentID ? {agentId:agentID} : {}),
      ...(question ? {questions:questionsOf(input)} : { ...(kind && { access: kind }),
        ...(tool === 'ExitPlanMode' && { grantable: false }) })})
    if(answer.decision==='answer') return {behavior:'allow',updatedInput:{...input,answers:answer.answers}}
    if (!question && !accessUnchanged(access,currentAccess(this.permissions)))
      return {behavior:'deny',message:appError('accessChangedDuringApproval').message}
    if(answer.decision==='allow'||answer.decision==='allowSession') return {behavior:'allow',updatedInput:input}
    return {behavior:'deny',message:answer.decision==='expired' ? 'O pedido expirou sem resposta da pessoa.' :
      `A pessoa negou a aprovação da ferramenta ${tool}${input.file_path ? ' em '+input.file_path : ''}${answer.message ? ': '+answer.message : '.'}`}
  }

  async open(id?:string,definitions:Data[]=[],instructions?:string,{model,effort,summary,strictResume=true,signal}:OpenOptions={}) {
    const toolFree=summary||!this.permissions
    if(toolFree)this.permissions=undefined
    if(id&&!claudeSessionId.test(id))throw appError('claudeConversationUnavailableForResume')
    const program=this.nativeProgram??await (this.program?.(this.cwd)??resolveAgentProgram('claude',this.cwd))
    let rejected=false
    const reject=()=>{rejected=true}
    let history:Awaited<ReturnType<typeof getClaudeSession>>
    if(id)history=program.fromWindows ? await getClaudeSession(this.cwd,id,program.env,reject)
      : await getClaudeSessionAt(await claudeTranscriptLocation(program),id,reject)
    if(id&&!history&&strictResume&&(rejected||this.verifiedEmpty!==id))
      throw appError(rejected?'claudeTranscriptRejected':'claudeConversationUnavailableForResume')
    this.nativeProgram=program
    this.verifiedEmpty=undefined
    this.hadConversation=!!history
    this.thread=id??randomUUID()
    this.own=new Set(definitions.map(def=>`mcp__mirai__${String(def.name)}`))
    this.process=await openClaudeTransport(this.cwd,{
      ...history?{resume:this.thread}:{sessionId:this.thread},model,effort:effort==='default'?undefined:effort,instructions,summary:toolFree,tools:definitions,
      accessMode:this.permissions && currentAccess(this.permissions).mode,signal,
    },{
      event:frame=>this.receive(frame as unknown as ClaudeFrame),
      control:(request,signal)=>this.control(request,signal),
      tool:(tool,args,meta)=>new Promise(resolve=>{
        const callId=typeof meta['claudecode/toolUseId']==='string'?meta['claudecode/toolUseId']:randomUUID()
        this.callbacks.set(callId,resolve)
        this.emit({kind:'tool',threadId:this.thread,turnId:(this.active??this.waiting)?.id,requestId:callId,callId,tool,args})
      }),
      disconnected:error=>this.disconnected(error),
    },async()=>program)
    if(this.closed){this.process.close();throw appError('claudeConnectionClosed')}
    this.advertisedCommands??=commandList(this.process.initialization.commands)
    return this.thread
  }

  async prepareTerminal(context:SessionTerminalContext) {
    const program=this.nativeProgram
    if(!program||context.threadId!==this.thread)throw appError('agentTerminalOriginUnavailable')
    return claudeNativePlan(program,this.cwd,context,this.hadConversation)
  }

  async readTerminalHistory(origin:SessionViewOrigin) {
    const program=await (this.program?.(this.cwd)??resolveAgentProgram('claude',this.cwd))
    const {history,exists}=await claudeNativeHistory(program,this.cwd,origin)
    this.nativeProgram=program
    this.verifiedEmpty=exists?undefined:origin.threadId
    return history
  }

  private async control(request:Data,signal:AbortSignal):Promise<Data> {
    if(request.subtype==='can_use_tool'&&typeof request.tool_name==='string'&&isRecord(request.input)){
      return this.card(request.tool_name,request.input,{signal,
        agentID:typeof request.agent_id==='string'?request.agent_id:undefined})
    }
    const input=isRecord(request.input)?request.input:{}
    if(request.subtype==='hook_callback'&&input.hook_event_name==='PreSkillShellCommand'){
      if(input.session_id!==this.thread||(input.tool_name!=='Bash'&&input.tool_name!=='PowerShell')||
        !isRecord(input.tool_input)||typeof input.tool_input.command!=='string')throw appError('claudeControlOperationFailed')
      const decision=await this.card(input.tool_name,input.tool_input,{signal})
      return {hookSpecificOutput:{hookEventName:'PreSkillShellCommand',permissionDecision:decision.behavior,
        ...(typeof decision.message==='string'&&{permissionDecisionReason:decision.message})}}
    }
    if(request.subtype!=='hook_callback'||input.hook_event_name!=='PreToolUse'||typeof input.tool_name!=='string')
      throw appError('claudeControlOperationFailed')
    const tool=input.tool_name
    // Claude sends the structured question through can_use_tool.
    if (tool==='AskUserQuestion') return {hookSpecificOutput:{hookEventName:'PreToolUse',permissionDecision:'ask'}}
    const decision=await this.card(tool,isRecord(input.tool_input)?input.tool_input:{},{
      signal,agentID:typeof input.agent_id==='string'?input.agent_id:undefined,
    })
    return {hookSpecificOutput:{hookEventName:'PreToolUse',permissionDecision:decision.behavior,
      ...((typeof decision.message==="string") && {permissionDecisionReason:decision.message})}}
  }

  /** A subagent's items and tasks go without a turn: they belong to the turn of the call that launched it, which may have ended. */
  private forward(events:TimelineEvent[],turnId?:string,rejection?:ProviderRejection) {
    for (const e of events) if (e.kind!=='prompt') {
      const own=turnId && e.kind!=='task' && !(e.kind==='item' && e.item.parentId) ? {turnId} : {}
      this.emit({...e,threadId:this.thread,...own,...e.kind==='completed'&&e.status==='failed'&&rejection?{rejection}:{}})
    }
  }

  private tick(id:string) {
    this.ticker=setInterval(()=>this.forward(this.translator.flush(Date.now()),id),100)
    this.ticker.unref()
  }

  /** A turn Claude Code starts by itself, such as its answer to a finished background subagent. It runs like any other: the queue waits. */
  private agentTurn() {
    const id=randomUUID(), at=Date.now()
    this.emit({kind:'started',threadId:this.thread,turnId:id,at,initiator:'agent'})
    this.active={id,at,ids:new Set(),steers:new Set(),agent:true,accepted:()=>{},reject:()=>{}}
    this.tick(id)
  }

  /** Claude Code took the person's message: a turn it started by itself ends there (the message was folded into it between tool rounds). */
  private take(turn:Turn) {
    const agent=this.active
    if(agent) {
      clearInterval(this.ticker)
      const at=Date.now()
      this.forward([...this.translator.end('unfinished'),{kind:'completed',status:'completed',at,durationMs:at-agent.at}],agent.id)
    }
    this.waiting=undefined
    this.active=turn
    this.tick(turn.id)
  }

  private disconnected(error:Error) {
    if(this.closed)return
    this.close()
    this.emit({kind:'disconnected',threadId:this.thread,...eventErrorFields(error)})
  }

  private receive(event:ClaudeFrame) {
    if(this.closed)return
    if(event.session_id!==this.thread){
      if(event.type==='system'&&event.subtype==='init')this.disconnected(appError('invalidClaudeConversation'))
      return
    }
    if(event.type==='system'&&event.subtype==='commands_changed'&&Array.isArray(event.commands)){
      const commands=commandList(event.commands)
      if(!isDeepStrictEqual(this.advertisedCommands,commands)){
        this.advertisedCommands=commands
        this.emit({kind:'commandsChanged',threadId:this.thread})
      }
      return
    }
    if(event.type==='system' && event.subtype==='compact_boundary') this.emit({kind:'compacted',threadId:this.thread})
    // Subagents (a background one also after its turn ended) are kept apart from the turn's own flow.
    if(('parent_tool_use_id' in event && event.parent_tool_use_id) || (event.type==='system' && taskEvents.has(event.subtype))) {
      this.forward(this.translator.message(event))
      return
    }
    if(this.waiting && stamped(this.waiting,event)) this.take(this.waiting)
    // A replayed user frame outside a turn is the output of a control request such as setModel, not a turn.
    if(!this.active && (event.type==='assistant' || event.type==='stream_event' || (event.type==='user' && !('isReplay' in event && event.isReplay)) || (event.type==='system' && event.subtype==='init'))) this.agentTurn()
    const turn=this.active
    if(!turn) return
    if(!turn.agent && 'user_message_uuid' in event && event.user_message_uuid && !turn.ids.has(event.user_message_uuid)) return
    if(event.type==='assistant'&&event.error)turn.rejection=event.error==='rate_limit'||event.error==='billing_error'?'quota':'other'
    if((event.type==='user' && event.uuid===turn.id) || event.type==='assistant' || event.type==='stream_event') turn.accepted()
    if(event.type==='user' && event.uuid) turn.steers.delete(event.uuid)
    // A steer Claude Code has not taken yet aborts this run and starts another one for it: the turn goes on.
    if(event.type==='result' && turn.steers.size) return
    if(turn.command&&event.type==='user'&&event.isReplay&&typeof event.message.content==='string'){
      const output=/^<local-command-(stdout|stderr)>([\s\S]*?)<\/local-command-\1>$/.exec(event.message.content)
      if(output?.[2].trim()){
        this.commandOutput(turn,output[2].trim(),event.uuid)
        return
      }
    }
    const events=this.translator.message(event)
    if(turn.command&&events.some(e=>e.kind==='item'&&e.item.kind==='text'))turn.hasText=true
    if(event.type==='result') {
      this.active=undefined
      clearInterval(this.ticker)
      if(event.is_error) turn.reject(new ProviderRejected(event.result??appError('claudeTurnFailed',event.subtype).message,turn.rejection??'other'))
      else {
        if(turn.command&&!turn.hasText&&event.num_turns===0&&event.result?.trim())this.commandOutput(turn,event.result,event.uuid)
        turn.accepted()
      }
    }
    this.forward(events,turn.id,event.type==='result'&&event.is_error?turn.rejection??'other':undefined)
  }

  private commandOutput(turn:Turn,text:string,uuid=turn.id){
    turn.hasText=true
    this.forward([{kind:'item',item:{kind:'text',itemId:'claude-command:'+uuid,text,at:Date.now(),streaming:false}}],turn.id)
  }

  /** Starts a turn, or with priority 'now' joins the running one. Refuses while another turn runs: the caller decides when to send. */
  send(thread:string,prompt:Content,options?:{priority?:'now';composed?:boolean}){
    return this.sendTurn(thread,prompt,options)
  }
  async runCommand(thread:string,prompt:Content){
    const name=providerCommandName(providerMessageText(prompt).trimStart())
    if(!(await this.commands()).some(command=>command.name===name))throw appError('agentNativeCommandUnavailable')
    return this.sendTurn(thread,prompt,{command:true})
  }
  private async sendTurn(thread:string,prompt:Content,{priority,composed,command}:{priority?:'now';composed?:boolean;command?:true}={}):Promise<string> {
    if(this.closed || thread!==this.thread || !this.process) throw appError('claudeSessionUnavailable')
    // A message joins the person's turn waiting for Claude Code, else the running one.
    const text=providerMessageText(prompt), {images=[]}=prompt
    if(providerCommandName(text.trimStart())==='clear')throw appError('agentNativeCommandUnavailable')
    const joined=this.waiting ?? this.active
    if(joined && priority!=='now') throw appError('turnInProgress')
    const note=this.note
    this.note=undefined
    const id=randomUUID()
    // Claude reads images before the text block. The note is a block of its own ahead of both: Claude Code reads a "/" command
    // or skill from the last text block, and the model still reads the note (CLI 2.1.345).
    const content=note || images.length ? [...note ? [{type:'text',text:note}] : [],
      ...images.map(i=>({type:'image',source:{type:'base64',media_type:i.mediaType,data:i.data}})),...(text ? [{type:'text',text}] : [])] : text
    const message={type:'user',session_id:thread,uuid:id,parent_tool_use_id:null,message:{role:'user',content},
      ...(priority ? {priority} : {}),...(composed ? {client_composed:true} : {})}
    if(joined) {
      joined.ids.add(id)
      if(priority==='now') joined.steers.add(id)
      this.live().send(message)
      return joined.id
    }
    // The turn starts when it is written: Claude Code may hold its first output until the model answers.
    const at=Date.now()
    this.hadConversation=true
    this.emit({kind:'started',threadId:thread,turnId:id,at})
    return new Promise((resolve,reject)=>{
      this.waiting={id,at,ids:new Set([id]),steers:new Set(),reject,accepted:()=>resolve(id),command}
      this.live().send(message)
    })
  }
  get running() { return !!(this.active || this.waiting) }
  /** Configure the existing conversation before the next turn. */
  async setAccess(mode:AccessMode,mediated:boolean,note:string) {
    if(!this.permissions) return
    await this.process?.setAccessMode(mode)
    this.permissions.mode=mode
    this.permissions.mediated=mediated
    this.note=note
  }
  private live() {
    if(this.closed || !this.process) throw appError('claudeSessionUnavailable')
    return this.process
  }
  async interrupt() { await this.live().request('interrupt') }
  async setModel(model?:string) { await this.live().request('set_model',{model}) }
  async setEffort(effort?:EffortLevel) {
    await this.live().request('apply_flag_settings',{settings:{effortLevel:effort&&effort!=='default'?effort:null}})
  }
  async models():Promise<ChatModel[]> {
    const {models}=this.live().initialization
    if(!Array.isArray(models))throw appError('agentInvalidReply','Claude Code')
    return models.flatMap(model=>{
      if(!isRecord(model)||typeof model.value!=='string'||typeof model.displayName!=='string')throw appError('agentInvalidReply','Claude Code')
      const efforts=Array.isArray(model.supportedEffortLevels)?model.supportedEffortLevels.filter(isEffortLevel):[]
      return [{value:model.value,displayName:model.displayName,description:typeof model.description==='string'?model.description:'',
        ...(efforts.length?{efforts}:{})}]
    })
  }
  async commands() {
    this.live()
    return (this.advertisedCommands??[]).filter(command=>command.name!=='clear')
  }
  // Claude Code rotates its session UUID on /clear.
  terminalCommands(){return (this.advertisedCommands??[]).filter(command=>command.name==='clear')}
  async refreshCommands(){await this.live().request('reload_skills')}
  contextUsage() { return this.live().request('get_context_usage',{detail:'summary'}) }
  async findHandoffReceipt(thread:string,marker:string,turnId?:string){
    const program=this.nativeProgram
    if(thread===this.thread&&program)
      return claudeHandoffReceipt(this.cwd,thread,marker,turnId,program.fromWindows?undefined:await claudeTranscriptLocation(program))
  }

  async history(thread:string):Promise<Data[]> {
    if(thread!==this.thread) throw appError('invalidClaudeConversation')
    const program=this.nativeProgram
    const history=program&&!program.fromWindows
      ? await getClaudeSessionAt(await claudeTranscriptLocation(program),thread)
      : await getClaudeSession(this.cwd,thread)
    const messages=history?.messages??[]
    const open=[this.active?.id,this.waiting?.id].filter(id=>id!==undefined)
    const turns:Data[]=messages.filter(m=>m.type==='user' && !m.parent_tool_use_id && m.session_id===thread && isRecord(m.message))
      .map(m=>{
        const {content}=m.message as Data
        return {id:m.uuid,status:open.includes(m.uuid)?'inProgress':'completed',items:[{type:'userMessage',
          content:typeof content==='string'?[{type:'text',text:content}]:content}]}
      })
    for(const id of open) if(!turns.some(t=>t.id===id)) turns.push({id,status:'inProgress',items:[]})
    return turns
  }
  toolResult(id:number|string,text:string,success:boolean) {
    this.callbacks.get(String(id))?.({text,success})
    this.callbacks.delete(String(id))
  }
  close() {
    this.closed=true
    clearInterval(this.ticker)
    this.active?.reject(appError('claudeConnectionClosed'))
    this.waiting?.reject(appError('claudeConnectionClosed'))
    for(const id of this.callbacks.keys()) this.toolResult(id,'Conexão encerrada',false)
    this.active=this.waiting=undefined
    return this.process?.closeAndWait()
  }
}

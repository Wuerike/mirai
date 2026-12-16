import { appError, eventErrorFields } from "@mirai/contracts"
import { randomUUID } from 'node:crypto'
import type { ClaudeFrame } from './claudeProtocol'
import { isEffortLevel, isRecord, type AccessMode, type ChatModel, type Data, type EffortLevel } from '@mirai/contracts'
import { forkClaudeHistory, getClaudeSession, claudeHandoffReceipt, claudeSessionId } from './claudeHistory'
import { openClaudeTransport, type ClaudeProgramSource } from './claudeTransport'
import { resolveAgentProgram } from './program'
import { createTranslator, type TimelineEvent } from './translate'
import { decidePermission, grantsOf, isGlobalSessionTool, sessionGrantable, type Grant } from '../sessions/permissions'
import type { Question } from '../sessions/requests'

import { accessUnchanged, currentAccess, providerMessageText, ProviderRejected, type ChatProvider, type Content, type OpenOptions, type Permissions, type ProviderEvent, type ProviderRejection } from './provider'

function questionsOf(input: Record<string, unknown>): Question[] {
  return (Array.isArray(input.questions) ? input.questions.filter(isRecord) : []).map(q => ({ question: String(q.question ?? ''),
    ...(typeof q.header === 'string' ? { header: q.header } : {}), multiSelect: q.multiSelect === true,
    options: (Array.isArray(q.options) ? q.options.filter(isRecord) : []).map(o => ({ label: String(o.label ?? ''),
      ...(typeof o.description === 'string' ? { description: o.description } : {}) })) }))
}

const taskEvents=new Set(['task_started','task_progress','task_updated','task_notification'])

interface Turn {id:string; at:number; ids:Set<string>; steers:Set<string>; agent?:boolean; rejection?:ProviderRejection; accepted:()=>void; reject:(err:Error)=>void}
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
  /** The turn Claude Code's frames go to. */
  private active?: Turn
  /** The person's turn once written, until Claude Code's first frame stamped with its message: frames before that one belong to a turn Claude Code started by itself. */
  private waiting?: Turn
  private process?: Awaited<ReturnType<typeof openClaudeTransport>>
  private closed=false
  private translator:ReturnType<typeof createTranslator>
  private ticker?: NodeJS.Timeout
  private callbacks=new Map<string,(response:{text:string;success:boolean})=>void>()
  /** What "Permitir nesta sessão" released while this process lives. */
  private granted:Grant[]=[]
  private grantRevision?:number
  /** Sent with the next message, in a text block before it: the instructions fixed at open no longer tell the current access mode. */
  private note?:string
  /** Full names of the tools this process registered on Mirai's MCP server. */
  private own=new Set<string>()
  constructor(private cwd:string,private emit:(e:ProviderEvent)=>void,private permissions?:Permissions,private program?:ClaudeProgramSource) {
    this.translator=createTranslator(cwd)
  }

  private decide(tool:string,input:Record<string,unknown>) {
    const p=this.permissions
    if (!p) return 'deny'
    const access = currentAccess(p)
    return decidePermission({tool,input,...access,policy:p.policy(),granted:this.grantRevision===access.revision ? this.granted : [],own:this.own})
  }
  /** A card's answer as Claude Code reads it. Suggestions go back for this session only: 'localSettings' writes into the person's project. */
  private async card(tool:string,input:Record<string,unknown>,{signal,suggestions=[],agentID}:{signal:AbortSignal;suggestions?:unknown[];agentID?:string}):Promise<Data> {
    if (isGlobalSessionTool(tool)) return { behavior: 'deny', message: appError('sessionCommunicationActivityOnly').message }
    if(this.decide(tool,input)==='allow') return {behavior:'allow',updatedInput:input}
    if(!this.permissions || this.decide(tool,input)==='deny') return {behavior:'deny',message:'Esta sessão não usa ferramentas.'}
    const question=tool==='AskUserQuestion'
    const access=currentAccess(this.permissions)
    // A subagent's card (agentID = its task id) waits for that subagent, also after the turn that launched it ended.
    const answer=await this.permissions.ask(this.active?.id,{kind:question ? 'question' : 'approval',tool,input,signal,...(agentID ? {agentId:agentID} : {}),
      ...(question ? {questions:questionsOf(input)} : {grantable:sessionGrantable(tool,access.mediated)})})
    if(answer.decision==='answer') return {behavior:'allow',updatedInput:{...input,answers:answer.answers}}
    if (!question && !accessUnchanged(access,currentAccess(this.permissions)))
      return {behavior:'deny',message:appError('accessChangedDuringApproval').message}
    if(answer.decision==='allow') return {behavior:'allow',updatedInput:input}
    if(answer.decision==='allowSession') {
      if (this.grantRevision !== access.revision) this.granted=[]
      this.grantRevision=access.revision
      this.granted.push(...grantsOf(tool,input,suggestions))
      return {behavior:'allow',updatedInput:input}
    }
    return {behavior:'deny',message:answer.decision==='expired' ? 'O pedido expirou sem resposta da pessoa.' :
      `A pessoa negou a aprovação da ferramenta ${tool}${input.file_path ? ' em '+input.file_path : ''}${answer.message ? ': '+answer.message : '.'}`}
  }

  async open(id?:string,definitions:Data[]=[],instructions?:string,{resumeAt,fork,model,effort,summary,strictResume=true}:OpenOptions={}) {
    const toolFree=summary||!this.permissions
    if(toolFree)this.permissions=undefined
    if(id&&!claudeSessionId.test(id))throw appError('claudeConversationUnavailableForResume')
    let rejected=false
    const history=id?await getClaudeSession(this.cwd,id,process.env,()=>{rejected=true}):undefined
    if(id&&!history&&(strictResume||fork||resumeAt))
      throw appError(rejected?'claudeTranscriptRejected':'claudeConversationUnavailableForResume')
    if((fork||resumeAt)&&!(id&&fork&&resumeAt))throw appError('claudeConversationUnavailableForResume')
    const program=await (this.program?.(this.cwd)??resolveAgentProgram('claude',this.cwd))
    this.thread=fork&&id&&resumeAt?await forkClaudeHistory(this.cwd,id,resumeAt):id??randomUUID()
    this.own=new Set(definitions.map(def=>`mcp__mirai__${String(def.name)}`))
    this.process=await openClaudeTransport(this.cwd,{
      ...history?{resume:this.thread}:{sessionId:this.thread},model,effort:effort==='default'?undefined:effort,
      instructions,summary:toolFree,tools:definitions,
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
    return this.thread
  }

  private async control(request:Data,signal:AbortSignal):Promise<Data> {
    if(request.subtype==='can_use_tool'&&typeof request.tool_name==='string'&&isRecord(request.input)){
      return this.card(request.tool_name,request.input,{signal,
        suggestions:Array.isArray(request.permission_suggestions)?request.permission_suggestions.filter(isRecord):[],
        agentID:typeof request.agent_id==='string'?request.agent_id:undefined})
    }
    const input=isRecord(request.input)?request.input:{}
    if(request.subtype!=='hook_callback'||input.hook_event_name!=='PreToolUse'||typeof input.tool_name!=='string')
      throw appError('claudeControlOperationFailed')
    const tool=input.tool_name,decision=this.decide(tool,isRecord(input.tool_input)?input.tool_input:{})
    return {hookSpecificOutput:{hookEventName:'PreToolUse',permissionDecision:decision,...decision==='deny'?
      {permissionDecisionReason:isGlobalSessionTool(tool)?appError('sessionCommunicationActivityOnly').message:'Esta sessão não usa ferramentas.'}:{}}}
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
    const events=this.translator.message(event)
    if(event.type==='result') {
      this.active=undefined
      clearInterval(this.ticker)
      if(event.is_error) turn.reject(new ProviderRejected(event.result??appError('claudeTurnFailed',event.subtype).message,turn.rejection??'other'))
      else turn.accepted()
    }
    this.forward(events,turn.id,event.type==='result'&&event.is_error?turn.rejection??'other':undefined)
  }

  /** Starts a turn, or with priority 'now' joins the running one. Refuses while another turn runs: the caller decides when to send. */
  async send(thread:string,prompt:Content,{priority,composed}:{priority?:'now';composed?:boolean}={}):Promise<string> {
    if(this.closed || thread!==this.thread || !this.process) throw appError('claudeSessionUnavailable')
    // A message joins the person's turn waiting for Claude Code, else the running one.
    const text=providerMessageText(prompt), {images=[]}=prompt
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
    this.emit({kind:'started',threadId:thread,turnId:id,at})
    return new Promise((resolve,reject)=>{
      this.waiting={id,at,ids:new Set([id]),steers:new Set(),reject,accepted:()=>resolve(id)}
      this.live().send(message)
    })
  }
  get running() { return !!(this.active || this.waiting) }
  /** The next tool call, also inside the running turn, follows the new mode; Claude reads `note` with the next message. */
  setAccess(mode:AccessMode,mediated:boolean,note:string) {
    if(!this.permissions) return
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
    return Array.isArray(models)?models.filter(isRecord).flatMap(model=>{
      if(typeof model.value!=='string'||typeof model.displayName!=='string')return []
      const efforts=Array.isArray(model.supportedEffortLevels)?model.supportedEffortLevels.filter(isEffortLevel):[]
      return [{value:model.value,displayName:model.displayName,description:typeof model.description==='string'?model.description:'',
        ...(efforts.length?{efforts}:{})}]
    }):[]
  }
  async commands() {
    const {commands}=this.live().initialization
    return Array.isArray(commands)?commands.filter(isRecord).flatMap(c=>typeof c.name==='string'?
      [{name:c.name,description:typeof c.description==='string'?c.description:'',argumentHint:typeof c.argumentHint==='string'?c.argumentHint:''}]:[]):[]
  }
  contextUsage() { return this.live().request('get_context_usage',{detail:'summary'}) }
  async rewindFiles(turnId:string,dryRun=false) {
    const result=await this.live().request('rewind_files',{user_message_id:turnId,dry_run:dryRun})
    return {canRewind:result.canRewind===true,...typeof result.error==='string'?{error:result.error}:{},
      ...Array.isArray(result.filesChanged)?{filesChanged:result.filesChanged.filter((f):f is string=>typeof f==='string')}:{}}
  }
  forkThread(thread:string,lastMessage:string) {
    return forkClaudeHistory(this.cwd,thread,lastMessage)
  }

  findHandoffReceipt(thread:string,marker:string,turnId?:string){
    if(thread===this.thread)return claudeHandoffReceipt(this.cwd,thread,marker,turnId)
    return Promise.resolve(undefined)
  }

  async history(thread:string):Promise<Data[]> {
    if(thread!==this.thread) throw appError('invalidClaudeConversation')
    const messages=(await getClaudeSession(this.cwd,thread))?.messages??[]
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
    this.process?.close()
  }
}

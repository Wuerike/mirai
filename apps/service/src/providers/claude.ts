import { appError, eventErrorFields } from "@mirai/contracts"
import { randomUUID } from 'node:crypto'
import { PassThrough } from 'node:stream'
import type { query, getSessionInfo, getSessionMessages, Query, SDKMessage, SDKUserMessage, PermissionResult, PermissionUpdate, HookCallback, CanUseTool } from '@anthropic-ai/claude-agent-sdk'
import { z } from 'zod'
import { isRecord, type AccessMode, type Data } from '@mirai/contracts'
import { nativeTools } from '../environment/native'
import { createTranslator, type TimelineEvent } from './translate'
import { decidePermission, globalSessionTools, grantsOf, isGlobalSessionTool, sessionGrantable, type Grant } from '../sessions/permissions'
import type { Question } from '../sessions/requests'

import { accessUnchanged, currentAccess, providerMessageText, type ChatProvider, type Content, type OpenOptions, type Permissions, type ProviderEvent } from './provider'

function questionsOf(input: Record<string, unknown>): Question[] {
  return (Array.isArray(input.questions) ? input.questions.filter(isRecord) : []).map(q => ({ question: String(q.question ?? ''),
    ...(typeof q.header === 'string' ? { header: q.header } : {}), multiSelect: q.multiSelect === true,
    options: (Array.isArray(q.options) ? q.options.filter(isRecord) : []).map(o => ({ label: String(o.label ?? ''),
      ...(typeof o.description === 'string' ? { description: o.description } : {}) })) }))
}

const taskEvents=new Set(['task_started','task_progress','task_updated','task_notification'])

interface Turn {id:string; at:number; ids:Set<string>; steers:Set<string>; agent?:boolean; accepted:()=>void; reject:(err:Error)=>void}
/**
 * Whether a frame answers one of the turn's messages: its replayed echo, or a frame Claude Code stamps with the messages it consumed
 * (CLI 2.1.345: `system/init` first, also before a local command's output, which comes ahead of the echo).
 */
function stamped(turn:Turn,event:SDKMessage) {
  if(event.type==='user' && event.uuid && turn.ids.has(event.uuid)) return true
  const {user_message_uuid:one,user_message_uuids:all}=event as {user_message_uuid?:string;user_message_uuids?:string[]}
  return (all ?? (one ? [one] : [])).some(id=>turn.ids.has(id))
}

export type ClaudeTransport = {query:typeof query;getSessionMessages:typeof getSessionMessages;getSessionInfo:typeof getSessionInfo}
export class Claude implements ChatProvider {
  private thread=''
  /** The turn Claude Code's frames go to. */
  private active?: Turn
  /** The person's turn once written, until Claude Code's first frame stamped with its message: frames before that one belong to a turn Claude Code started by itself. */
  private waiting?: Turn
  private stream=new PassThrough({objectMode:true})
  private process?: Query
  private closed=false
  private translator:ReturnType<typeof createTranslator>
  private ticker?: NodeJS.Timeout
  private callbacks=new Map<string,(response:{content:{type:'text';text:string}[];isError:boolean})=>void>()
  /** What "Permitir nesta sessão" released while this process lives. */
  private granted:Grant[]=[]
  private grantRevision?:number
  /** Sent with the next message, in a text block before it: the instructions fixed at open no longer tell the current access mode. */
  private note?:string
  /** Full names of the tools this process registered on Mirai's MCP server. */
  private own=new Set<string>()
  constructor(private cwd:string,private emit:(e:ProviderEvent)=>void,private permissions?:Permissions,private sdk?:ClaudeTransport) {
    this.translator=createTranslator(cwd)
  }

  private decide(tool:string,input:Record<string,unknown>) {
    const p=this.permissions
    if (!p) return 'deny'
    const access = currentAccess(p)
    return decidePermission({tool,input,...access,policy:p.policy(),granted:this.grantRevision===access.revision ? this.granted : [],own:this.own})
  }
  /** A card's answer as Claude Code reads it. Suggestions go back for this session only: 'localSettings' writes into the person's project. */
  private async card(tool:string,input:Record<string,unknown>,{signal,suggestions=[],agentID}:{signal:AbortSignal;suggestions?:PermissionUpdate[];agentID?:string}):Promise<PermissionResult> {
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
      // setMode would move Claude Code out of 'default', where every call passes through Mirai's hook.
      return {behavior:'allow',updatedInput:input,updatedPermissions:suggestions.filter(s=>s.type!=='setMode').map(s=>({...s,destination:'session'}))}
    }
    return {behavior:'deny',message:answer.decision==='expired' ? 'O pedido expirou sem resposta da pessoa.' :
      `A pessoa negou a aprovação da ferramenta ${tool}${input.file_path ? ' em '+input.file_path : ''}${answer.message ? ': '+answer.message : '.'}`}
  }

  async open(id?:string, definitions:Data[]=[], instructions?:string, {resumeAt,fork,model,summary,strictResume}:OpenOptions={}) {
    if(summary)this.permissions=undefined
    const sdk=await import('@anthropic-ai/claude-agent-sdk')
    this.sdk ??= sdk
    const {createSdkMcpServer,tool}=sdk
    const resume=id && await this.sdk.getSessionInfo(id) ? id : undefined
    if(strictResume && id && !resume)throw appError('claudeConversationUnavailableForResume')
    this.thread=resume && fork ? randomUUID() : id ?? randomUUID()
    this.own=new Set(definitions.map(def=>`mcp__mirai__${String(def.name)}`))
    const tools=definitions.map(def=>{
      const schema=z.fromJSONSchema(def.inputSchema as Parameters<typeof z.fromJSONSchema>[0])
      if (!(schema instanceof z.ZodObject)) throw appError('invalidClaudeToolSchema')
      return tool(String(def.name),String(def.description),schema.shape,(args,extra)=>{
        const meta=isRecord(extra) && isRecord(extra._meta) ? extra._meta : {}
        const callId=String(meta['claudecode/toolUseId'] ?? randomUUID())
        return new Promise(resolve=>{
          this.callbacks.set(callId,resolve)
          this.emit({kind:'tool',threadId:this.thread,turnId:this.active?.id,requestId:callId,callId,tool:String(def.name),args})
        })
      })
    })
    const environment=nativeTools()
    // Claude Code allows some reads in the cwd without asking: the hook says 'ask' for everything Mirai does not allow, so canUseTool decides.
    const decide:HookCallback=async input=>{
      if(input.hook_event_name!=='PreToolUse') return {}
      const decision=this.decide(input.tool_name,isRecord(input.tool_input) ? input.tool_input : {})
      return {hookSpecificOutput:{hookEventName:'PreToolUse',permissionDecision:decision,...(decision==='deny' ?
        {permissionDecisionReason:isGlobalSessionTool(input.tool_name) ? appError('sessionCommunicationActivityOnly').message : 'Esta sessão não usa ferramentas.'} : {})}}
    }
    const canUseTool:CanUseTool=(name,input,options)=>this.card(name,input,options)
    this.process=this.sdk.query({prompt:this.stream as AsyncIterable<SDKUserMessage>,options:{
      cwd:environment.cwd(this.cwd),...(resume ? {resume,...(fork ? {forkSession:true,sessionId:this.thread} : {}),...(resumeAt ? {resumeSessionAt:resumeAt} : {})} : {sessionId:this.thread}),
      ...(summary ? {persistSession:false} : {}),...(model ? {model} : {}),pathToClaudeCodeExecutable:environment.claude,
      // A chat session runs with the person's whole Claude Code setup (settings, hooks, MCP servers, plugins, skills, CLAUDE.md);
      // Mirai's hook and canUseTool still decide each call. The memory summary stays a bare model without tools.
      ...(this.permissions ? {systemPrompt:{type:'preset',preset:'claude_code',...(instructions ? {append:instructions} : {})},tools:{type:'preset',preset:'claude_code'},
        settingSources:['user','project','local'],skills:'all'} :
        {systemPrompt:instructions,tools:[],strictMcpConfig:true,settingSources:[],skills:[],settings:{disableAllHooks:true},plugins:[]}),
      permissionMode:'default',disallowedTools:globalSessionTools,hooks:{PreToolUse:[{hooks:[decide]}]},canUseTool,
      includePartialMessages:true,forwardSubagentText:true,enableFileCheckpointing:true,thinking:{type:'adaptive',display:'summarized'},
      mcpServers:{mirai:createSdkMcpServer({name:'mirai',tools})},extraArgs:{'replay-user-messages':null},
    }})
    await this.process.initializationResult()
    const effective=await this.process.setPermissionMode('default')
    if (effective?.mode!=='default') throw appError('claudeDidNotConfirmTheRequestedAccessMode')
    void this.consume(this.process)
    return this.thread
  }

  /** A subagent's items and tasks go without a turn: they belong to the turn of the call that launched it, which may have ended. */
  private forward(events:TimelineEvent[],turnId?:string) {
    for (const e of events) if (e.kind!=='prompt') {
      const own=turnId && e.kind!=='task' && !(e.kind==='item' && e.item.parentId) ? {turnId} : {}
      this.emit({...e,threadId:this.thread,...own})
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

  private async consume(process:Query) {
    try {
      for await(const event of process) {
        if(this.closed || event.session_id!==this.thread) continue
        if(event.type==='system' && event.subtype==='compact_boundary') this.emit({kind:'compacted',threadId:this.thread})
        // Subagents (a background one also after its turn ended) are kept apart from the turn's own flow.
        if(('parent_tool_use_id' in event && event.parent_tool_use_id) || (event.type==='system' && taskEvents.has(event.subtype))) {
          this.forward(this.translator.message(event))
          continue
        }
        if(this.waiting && stamped(this.waiting,event)) this.take(this.waiting)
        // A replayed user frame outside a turn is the output of a control request such as setModel, not a turn.
        if(!this.active && (event.type==='assistant' || event.type==='stream_event' || (event.type==='user' && !('isReplay' in event && event.isReplay)) || (event.type==='system' && event.subtype==='init'))) this.agentTurn()
        const turn=this.active
        if(!turn) continue
        if(!turn.agent && 'user_message_uuid' in event && event.user_message_uuid && !turn.ids.has(event.user_message_uuid)) continue
        if((event.type==='user' && event.uuid===turn.id) || event.type==='assistant' || event.type==='stream_event') turn.accepted()
        if(event.type==='user' && event.uuid) turn.steers.delete(event.uuid)
        // A steer Claude Code has not taken yet aborts this run and starts another one for it: the turn goes on.
        if(event.type==='result' && turn.steers.size) continue
        const events=this.translator.message(event)
        if(event.type==='result') {
          this.active=undefined
          clearInterval(this.ticker)
          if(event.is_error) turn.reject(appError('claudeTurnFailed', event.subtype))
          else turn.accepted()
        }
        this.forward(events,turn.id)
      }
      if(!this.closed) throw appError('claudeProcessDisconnected')
    } catch(error) {
      if(!this.closed) {
        this.close()
        this.emit({kind:'disconnected',threadId:this.thread,...eventErrorFields(error)})
      }
    }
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
      this.stream.write(message)
      return joined.id
    }
    // The turn starts when it is written: Claude Code may hold its first output until the model answers.
    const at=Date.now()
    this.emit({kind:'started',threadId:thread,turnId:id,at})
    return new Promise((resolve,reject)=>{
      this.waiting={id,at,ids:new Set([id]),steers:new Set(),reject,accepted:()=>resolve(id)}
      this.stream.write(message)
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
  async interrupt() { await this.live().interrupt() }
  setModel(model?:string) { return this.live().setModel(model) }
  models() { return this.live().supportedModels() }
  commands() { return this.live().supportedCommands() }
  contextUsage() { return this.live().getContextUsage({detail:'summary'}) }
  rewindFiles(turnId:string,dryRun=false) { return this.live().rewindFiles(turnId,{dryRun}) }
  async forkThread(thread:string,lastMessage:string) {
    const sdk=await import('@anthropic-ai/claude-agent-sdk')
    return (await sdk.forkSession(thread,{dir:this.cwd,upToMessageId:lastMessage})).sessionId
  }

  async history(thread:string):Promise<Data[]> {
    if(thread!==this.thread) throw appError('invalidClaudeConversation')
    const messages=await this.sdk!.getSessionMessages(thread,{dir:this.cwd})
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
    this.callbacks.get(String(id))?.({content:[{type:'text',text}],isError:!success})
    this.callbacks.delete(String(id))
  }
  close() {
    this.closed=true
    clearInterval(this.ticker)
    this.active?.reject(appError('claudeConnectionClosed'))
    this.waiting?.reject(appError('claudeConnectionClosed'))
    for(const id of this.callbacks.keys()) this.toolResult(id,'Conexão encerrada',false)
    this.stream.end()
    this.process?.close()
  }
}

import { randomUUID } from 'node:crypto'
import { PassThrough } from 'node:stream'
import type { query, getSessionInfo, getSessionMessages, Query, SDKUserMessage, PermissionResult, PermissionUpdate, HookCallback, CanUseTool } from '@anthropic-ai/claude-agent-sdk'
import { z } from 'zod'
import { isRecord, type AccessMode, type Data } from '@mirai/contracts'
import { nativeTools } from '../environment/native'
import { createTranslator, type TimelineEvent } from './translate'
import { decidePermission, grantsOf, sessionGrantable, type Grant, type ToolPolicy } from '../sessions/permissions'
import type { Answer, Ask, Question } from '../sessions/requests'

export type ProviderEvent = { threadId: string; turnId?: string } & (
  | Exclude<TimelineEvent, { kind: 'prompt' }>
  | { kind: 'started'; at: number; initiator?: 'agent' }
  | { kind: 'tool'; requestId: string; callId: string; tool: string; args: Data }
  | { kind: 'disconnected'; text: string }
  | { kind: 'compacted' })
export interface Content { text: string; images?: { mediaType: string; data: string }[] }
export interface OpenOptions { resumeAt?: string; fork?: boolean; model?: string }

/** How the session's tool calls are decided: Mirai's policy first, then a card. Without it a session has no tools. */
export interface Permissions {
  mode: AccessMode; mediated: boolean; policy: () => ToolPolicy
  ask: (turnId: string | undefined, ask: Ask) => Promise<Answer>
}

function questionsOf(input: Record<string, unknown>): Question[] {
  return (Array.isArray(input.questions) ? input.questions.filter(isRecord) : []).map(q => ({ question: String(q.question ?? ''),
    ...(typeof q.header === 'string' ? { header: q.header } : {}), multiSelect: q.multiSelect === true,
    options: (Array.isArray(q.options) ? q.options.filter(isRecord) : []).map(o => ({ label: String(o.label ?? ''),
      ...(typeof o.description === 'string' ? { description: o.description } : {}) })) }))
}

const taskEvents=new Set(['task_started','task_progress','task_updated','task_notification'])

export type ClaudeTransport = {query:typeof query;getSessionMessages:typeof getSessionMessages;getSessionInfo:typeof getSessionInfo}
export class Claude {
  private thread=''
  private active?: {id:string; ids:Set<string>; steers:Set<string>; agent?:boolean; accepted:()=>void; reject:(err:Error)=>void}
  private stream=new PassThrough({objectMode:true})
  private process?: Query
  private closed=false
  private translator:ReturnType<typeof createTranslator>
  private ticker?: NodeJS.Timeout
  private callbacks=new Map<string,(response:{content:{type:'text';text:string}[];isError:boolean})=>void>()
  /** What "Permitir nesta sessão" released while this process lives. */
  private granted:Grant[]=[]
  /** Sent with the next message, in a text block before it: the instructions fixed at open no longer tell the current access mode. */
  private note?:string
  /** Full names of the tools this process registered on Mirai's MCP server. */
  private own=new Set<string>()
  constructor(private cwd:string,private emit:(e:ProviderEvent)=>void,private permissions?:Permissions,private sdk?:ClaudeTransport) {
    this.translator=createTranslator(cwd)
  }

  private decide(tool:string,input:Record<string,unknown>) {
    const p=this.permissions
    return p ? decidePermission({tool,input,mode:p.mode,mediated:p.mediated,policy:p.policy(),granted:this.granted,own:this.own}) : 'deny'
  }
  /** A card's answer as Claude Code reads it. Suggestions go back for this session only: 'localSettings' writes into the person's project. */
  private async card(tool:string,input:Record<string,unknown>,{signal,suggestions=[],agentID}:{signal:AbortSignal;suggestions?:PermissionUpdate[];agentID?:string}):Promise<PermissionResult> {
    if(this.decide(tool,input)==='allow') return {behavior:'allow',updatedInput:input}
    if(!this.permissions || this.decide(tool,input)==='deny') return {behavior:'deny',message:'Esta sessão não usa ferramentas.'}
    const question=tool==='AskUserQuestion'
    // A subagent's card (agentID = its task id) waits for that subagent, also after the turn that launched it ended.
    const answer=await this.permissions.ask(this.active?.id,{kind:question ? 'question' : 'approval',tool,input,signal,...(agentID ? {agentId:agentID} : {}),
      ...(question ? {questions:questionsOf(input)} : {grantable:sessionGrantable(tool,this.permissions.mediated)})})
    if(answer.decision==='answer') return {behavior:'allow',updatedInput:{...input,answers:answer.answers}}
    if(answer.decision==='allow') return {behavior:'allow',updatedInput:input}
    if(answer.decision==='allowSession') {
      this.granted.push(...grantsOf(tool,input,suggestions))
      // setMode would move Claude Code out of 'default', where every call passes through Mirai's hook.
      return {behavior:'allow',updatedInput:input,updatedPermissions:suggestions.filter(s=>s.type!=='setMode').map(s=>({...s,destination:'session'}))}
    }
    return {behavior:'deny',message:answer.decision==='expired' ? 'O pedido expirou sem resposta da pessoa.' :
      answer.message ? `A pessoa negou esta chamada: ${answer.message}` : 'A pessoa negou esta chamada.'}
  }

  async open(id?:string, definitions:Data[]=[], instructions?:string, {resumeAt,fork,model}:OpenOptions={}) {
    const sdk=await import('@anthropic-ai/claude-agent-sdk')
    this.sdk ??= sdk
    const {createSdkMcpServer,tool}=sdk
    const resume=id && await this.sdk.getSessionInfo(id) ? id : undefined
    this.thread=resume && fork ? randomUUID() : id ?? randomUUID()
    this.own=new Set(definitions.map(def=>`mcp__mirai__${String(def.name)}`))
    const tools=definitions.map(def=>{
      const schema=z.fromJSONSchema(def.inputSchema as Parameters<typeof z.fromJSONSchema>[0])
      if (!(schema instanceof z.ZodObject)) throw Error('Esquema de ferramenta Claude inválido')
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
      return {hookSpecificOutput:{hookEventName:'PreToolUse',permissionDecision:decision,...(decision==='deny' ? {permissionDecisionReason:'Esta sessão não usa ferramentas.'} : {})}}
    }
    const canUseTool:CanUseTool=(name,input,options)=>this.card(name,input,options)
    this.process=this.sdk.query({prompt:this.stream as AsyncIterable<SDKUserMessage>,options:{
      cwd:environment.cwd(this.cwd),...(resume ? {resume,...(fork ? {forkSession:true,sessionId:this.thread} : {}),...(resumeAt ? {resumeSessionAt:resumeAt} : {})} : {sessionId:this.thread}),
      ...(model ? {model} : {}),pathToClaudeCodeExecutable:environment.claude,
      // A chat session runs with the person's whole Claude Code setup (settings, hooks, MCP servers, plugins, skills, CLAUDE.md);
      // Mirai's hook and canUseTool still decide each call. The memory summary stays a bare model without tools.
      ...(this.permissions ? {systemPrompt:{type:'preset',preset:'claude_code',...(instructions ? {append:instructions} : {})},tools:{type:'preset',preset:'claude_code'},
        settingSources:['user','project','local'],skills:'all'} :
        {systemPrompt:instructions,tools:[],strictMcpConfig:true,settingSources:[],skills:[],settings:{disableAllHooks:true},plugins:[]}),
      permissionMode:'default',hooks:{PreToolUse:[{hooks:[decide]}]},canUseTool,
      includePartialMessages:true,forwardSubagentText:true,enableFileCheckpointing:true,thinking:{type:'adaptive',display:'summarized'},
      mcpServers:{mirai:createSdkMcpServer({name:'mirai',tools})},extraArgs:{'replay-user-messages':null},
    }})
    await this.process.initializationResult()
    const effective=await this.process.setPermissionMode('default')
    if (effective?.mode!=='default') throw Error('O Claude não confirmou o modo de acesso solicitado')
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
    const id=randomUUID()
    this.emit({kind:'started',threadId:this.thread,turnId:id,at:Date.now(),initiator:'agent'})
    this.active={id,ids:new Set(),steers:new Set(),agent:true,accepted:()=>{},reject:()=>{}}
    this.tick(id)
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
        if(!this.active && (event.type==='assistant' || event.type==='stream_event' || event.type==='user' || (event.type==='system' && event.subtype==='init'))) this.agentTurn()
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
          if(event.is_error) turn.reject(Error('Falha no turno Claude: '+event.subtype))
          else turn.accepted()
        }
        this.forward(events,turn.id)
      }
      if(!this.closed) throw Error('Processo Claude desconectado')
    } catch(error) {
      if(!this.closed) {
        this.close()
        this.emit({kind:'disconnected',threadId:this.thread,text:String(error)})
      }
    }
  }

  /** Starts a turn, or with priority 'now' joins the running one. Refuses while another turn runs: the caller decides when to send. */
  async send(thread:string,{text,images=[]}:Content,{priority,composed}:{priority?:'now';composed?:boolean}={}):Promise<string> {
    if(this.closed || thread!==this.thread || !this.process) throw Error('Sessão Claude indisponível')
    if(this.active && priority!=='now') throw Error('Turno em andamento')
    const note=this.note
    this.note=undefined
    const id=randomUUID()
    // Claude reads images before the text block. The note is a block of its own ahead of both: Claude Code reads a "/" command
    // or skill from the last text block, and the model still reads the note (CLI 2.1.345).
    const content=note || images.length ? [...note ? [{type:'text',text:note}] : [],
      ...images.map(i=>({type:'image',source:{type:'base64',media_type:i.mediaType,data:i.data}})),...(text ? [{type:'text',text}] : [])] : text
    const message={type:'user',session_id:thread,uuid:id,parent_tool_use_id:null,message:{role:'user',content},
      ...(priority ? {priority} : {}),...(composed ? {client_composed:true} : {})}
    if(this.active) {
      this.active.ids.add(id)
      if(priority==='now') this.active.steers.add(id)
      this.stream.write(message)
      return this.active.id
    }
    // The turn starts when it is written: Claude Code may hold its first output until the model answers.
    this.emit({kind:'started',threadId:thread,turnId:id,at:Date.now()})
    return new Promise((resolve,reject)=>{
      this.active={id,ids:new Set([id]),steers:new Set(),reject,accepted:()=>resolve(id)}
      this.tick(id)
      this.stream.write(message)
    })
  }
  get running() { return !!this.active }
  /** The next tool call, also inside the running turn, follows the new mode; Claude reads `note` with the next message. */
  setAccess(mode:AccessMode,mediated:boolean,note:string) {
    if(!this.permissions) return
    this.permissions.mode=mode
    this.permissions.mediated=mediated
    this.note=note
  }
  private live() {
    if(this.closed || !this.process) throw Error('Sessão Claude indisponível')
    return this.process
  }
  async interrupt() { await this.live().interrupt() }
  setModel(model?:string) { return this.live().setModel(model) }
  models() { return this.live().supportedModels() }
  commands() { return this.live().supportedCommands() }
  contextUsage() { return this.live().getContextUsage({detail:'summary'}) }
  rewindFiles(turnId:string,dryRun=false) { return this.live().rewindFiles(turnId,{dryRun}) }
  async history(thread:string):Promise<Data[]> {
    if(thread!==this.thread) throw Error('Conversa Claude inválida')
    const messages=await this.sdk!.getSessionMessages(thread,{dir:this.cwd})
    const turns:Data[]=messages.filter(m=>m.type==='user' && !m.parent_tool_use_id && m.session_id===thread && isRecord(m.message))
      .map(m=>{
        const {content}=m.message as Data
        return {id:m.uuid,status:m.uuid===this.active?.id?'inProgress':'completed',items:[{type:'userMessage',
          content:typeof content==='string'?[{type:'text',text:content}]:content}]}
      })
    if(this.active && !turns.some(t=>t.id===this.active?.id)) turns.push({id:this.active.id,status:'inProgress',items:[]})
    return turns
  }
  toolResult(id:number|string,text:string,success:boolean) {
    this.callbacks.get(String(id))?.({content:[{type:'text',text}],isError:!success})
    this.callbacks.delete(String(id))
  }
  close() {
    this.closed=true
    clearInterval(this.ticker)
    this.active?.reject(Error('Conexão Claude encerrada'))
    for(const id of this.callbacks.keys()) this.toolResult(id,'Conexão encerrada',false)
    this.stream.end()
    this.process?.close()
  }
}

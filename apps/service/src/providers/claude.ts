import { randomUUID } from 'node:crypto'
import { PassThrough } from 'node:stream'
import type { query, getSessionInfo, getSessionMessages, Query, SDKUserMessage, PermissionResult, HookCallback } from '@anthropic-ai/claude-agent-sdk'
import { z } from 'zod'
import { isRecord, type AccessMode, type Data } from '@mirai/contracts'
import { nativeTools } from '../environment/native'
import { createTranslator, type TimelineEvent } from './translate'

export type ProviderEvent = { threadId: string; turnId?: string } & (
  | Exclude<TimelineEvent, { kind: 'prompt' }>
  | { kind: 'started'; at: number }
  | { kind: 'tool'; requestId: string; callId: string; tool: string; args: Data }
  | { kind: 'disconnected'; text: string }
  | { kind: 'compacted' })
export interface Content { text: string; images?: { mediaType: string; data: string }[] }
export interface OpenOptions { resumeAt?: string; fork?: boolean; model?: string }

const readTools = ['Read', 'Glob', 'Grep']

export type ClaudeTransport = {query:typeof query;getSessionMessages:typeof getSessionMessages;getSessionInfo:typeof getSessionInfo}
export class Claude {
  private thread=''
  private active?: {id:string; ids:Set<string>; steers:Set<string>; accepted:()=>void; reject:(err:Error)=>void}
  private stream=new PassThrough({objectMode:true})
  private process?: Query
  private closed=false
  private translator:ReturnType<typeof createTranslator>
  private ticker?: NodeJS.Timeout
  private callbacks=new Map<string,(response:{content:{type:'text';text:string}[];isError:boolean})=>void>()
  constructor(private cwd:string,private emit:(e:ProviderEvent)=>void,private restricted:boolean,
    private sdk?:ClaudeTransport, private accessMode:AccessMode='read-only') { this.translator=createTranslator(cwd) }

  private get fullAccess() { return !this.restricted && this.accessMode==='full-access' }
  // SPEC_DEVIATION: denies what the access mode does not allow instead of asking.
  // Reason: approval cards arrive with requests.ts (T20); until then this keeps today's access model.
  private permits(tool:string) {
    if (tool.startsWith('mcp__mirai__')) return true
    if (tool==='AskUserQuestion' || tool==='ExitPlanMode' || this.restricted) return false
    return this.fullAccess || readTools.includes(tool)
  }
  private denial(tool:string) {
    return tool==='AskUserQuestion' ? 'Faça a pergunta no texto da resposta e encerre o turno.' :
      `A ferramenta ${tool} não está liberada no modo de acesso desta sessão.`
  }

  async open(id?:string, definitions:Data[]=[], instructions?:string, {resumeAt,fork,model}:OpenOptions={}) {
    const sdk=await import('@anthropic-ai/claude-agent-sdk')
    this.sdk ??= sdk
    const {createSdkMcpServer,tool}=sdk
    const resume=id && await this.sdk.getSessionInfo(id) ? id : undefined
    this.thread=resume && fork ? randomUUID() : id ?? randomUUID()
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
    const decide:HookCallback=async input=>{
      const name=input.hook_event_name==='PreToolUse' ? input.tool_name : ''
      return {hookSpecificOutput:{hookEventName:'PreToolUse',...(this.permits(name) ? {permissionDecision:'allow'} :
        {permissionDecision:'deny',permissionDecisionReason:this.denial(name)})}}
    }
    const canUseTool=async (name:string,input:Record<string,unknown>):Promise<PermissionResult>=>
      this.permits(name) ? {behavior:'allow',updatedInput:input} : {behavior:'deny',message:this.denial(name)}
    this.process=this.sdk.query({prompt:this.stream as AsyncIterable<SDKUserMessage>,options:{
      cwd:environment.cwd(this.cwd),...(resume ? {resume,...(fork ? {forkSession:true,sessionId:this.thread} : {}),...(resumeAt ? {resumeSessionAt:resumeAt} : {})} : {sessionId:this.thread}),
      systemPrompt:instructions,...(model ? {model} : {}),
      pathToClaudeCodeExecutable:environment.claude,tools:this.fullAccess ? {type:'preset',preset:'claude_code'} : this.restricted ? [] : readTools,strictMcpConfig:true,settingSources:[],skills:[],
      settings:{disableAllHooks:true},plugins:[],permissionMode:'default',hooks:{PreToolUse:[{hooks:[decide]}]},canUseTool,
      includePartialMessages:true,forwardSubagentText:true,enableFileCheckpointing:true,thinking:{type:'adaptive',display:'summarized'},
      mcpServers:{mirai:createSdkMcpServer({name:'mirai',tools})},extraArgs:{'replay-user-messages':null},
    }})
    await this.process.initializationResult()
    const effective=await this.process.setPermissionMode('default')
    if (effective?.mode!=='default') throw Error('O Claude não confirmou o modo de acesso solicitado')
    void this.consume(this.process)
    return this.thread
  }

  private forward(events:TimelineEvent[],turnId:string) {
    for (const e of events) if (e.kind!=='prompt') this.emit({...e,threadId:this.thread,turnId})
  }

  private async consume(process:Query) {
    try {
      for await(const event of process) {
        if(this.closed || event.session_id!==this.thread) continue
        if(event.type==='system' && event.subtype==='compact_boundary') this.emit({kind:'compacted',threadId:this.thread})
        const turn=this.active
        if(!turn) continue
        if('user_message_uuid' in event && event.user_message_uuid && !turn.ids.has(event.user_message_uuid)) continue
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
    const id=randomUUID()
    // Claude reads images before the text block.
    const content=images.length ? [...images.map(i=>({type:'image',source:{type:'base64',media_type:i.mediaType,data:i.data}})),{type:'text',text}] : text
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
      this.ticker=setInterval(()=>this.forward(this.translator.flush(Date.now()),id),100)
      this.ticker.unref()
      this.stream.write(message)
    })
  }
  get running() { return !!this.active }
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

import { randomUUID } from 'node:crypto'
import { PassThrough } from 'node:stream'
import type { query, getSessionInfo, getSessionMessages, Query, SDKUserMessage } from '@anthropic-ai/claude-agent-sdk'
import { z } from 'zod'
import { isRecord, type AccessMode, type Data } from '@mirai/contracts'
import { nativeTools } from '../environment/native'

export interface ProviderEvent {
  kind: 'started' | 'message' | 'completed' | 'tool' | 'disconnected' | 'compacted'
  threadId: string
  turnId?: string
  text?: string
  status?: string
  requestId?: string | number
  tool?: string
  callId?: string
  args?: Data
}

export type ClaudeTransport = {query:typeof query;getSessionMessages:typeof getSessionMessages;getSessionInfo:typeof getSessionInfo}
export class Claude {
  private thread=''
  private active?: {id:string; accepted:()=>void; reject:(err:Error)=>void;finished:Promise<void>;finish:()=>void}
  private stream=new PassThrough({objectMode:true})
  private process?: Query
  private closed=false
  private callbacks=new Map<string,(response:{content:{type:'text';text:string}[];isError:boolean})=>void>()
  constructor(private cwd:string,private emit:(e:ProviderEvent)=>void,private restricted:boolean,
    private sdk?:ClaudeTransport, private accessMode:AccessMode='read-only') {}

  async open(id?:string, definitions:Data[]=[], instructions?:string) {
    const sdk=await import('@anthropic-ai/claude-agent-sdk')
    this.sdk ??= sdk
    const {createSdkMcpServer,tool}=sdk
    this.thread=id ?? randomUUID()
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
    const fullAccess=!this.restricted && this.accessMode==='full-access'
    const mode=fullAccess ? 'bypassPermissions' : 'dontAsk'
    const native=this.restricted ? [] : ['Read','Glob','Grep']
    const resume=id && await this.sdk.getSessionInfo(id) ? id : undefined
    this.process=this.sdk.query({prompt:this.stream as AsyncIterable<SDKUserMessage>,options:{
      cwd:environment.cwd(this.cwd),...(resume ? {resume} : {sessionId:this.thread}),systemPrompt:instructions,
      pathToClaudeCodeExecutable:environment.claude,tools:fullAccess ? {type:'preset',preset:'claude_code'} : native,strictMcpConfig:true,settingSources:[],skills:[],
      settings:{disableAllHooks:true},plugins:[],verbatimPrompts:true,permissionMode:mode,allowDangerouslySkipPermissions:fullAccess,
      allowedTools:[...native,...tools.map(t=>'mcp__mirai__'+t.name)],
      mcpServers:{mirai:createSdkMcpServer({name:'mirai',tools})},extraArgs:{'replay-user-messages':null},
    }})
    await this.process.initializationResult()
    const effective=await this.process.setPermissionMode(mode)
    if (effective?.mode!==mode) throw Error('O Claude não confirmou o modo de acesso solicitado')
    void this.consume(this.process)
    return this.thread
  }

  private async consume(process:Query) {
    try {
      const seen=new Set<string>()
      for await(const event of process) {
        if(this.closed || event.session_id!==this.thread || ('parent_tool_use_id' in event && event.parent_tool_use_id)) continue
        if(event.uuid && seen.has(event.uuid)) continue
        if(event.uuid) seen.add(event.uuid)
        const turn=this.active
        if(event.type==='system' && event.subtype==='compact_boundary') this.emit({kind:'compacted',threadId:this.thread})
        if(!turn) continue
        if('user_message_uuid' in event && event.user_message_uuid && event.user_message_uuid!==turn.id) continue
        const dest={threadId:this.thread,turnId:turn.id}
        if(event.type==='user' && event.uuid===turn.id) turn.accepted()
        if(event.type==='assistant') {
          turn.accepted()
          for(const block of event.message.content) if(block.type==='text') this.emit({...dest,kind:'message',text:block.text})
        }
        if(event.type==='result') {
          this.active=undefined
          turn.finish()
          if(event.is_error) turn.reject(Error('Falha no turno Claude: '+event.subtype))
          else turn.accepted()
          this.emit({...dest,kind:'completed',status:event.is_error?'failed':'completed',
            ...(event.is_error?{text:'Falha no turno Claude: '+event.subtype}:{})})
        }
      }
      if(!this.closed) throw Error('Processo Claude desconectado')
    } catch(error) {
      if(!this.closed) {
        this.close()
        this.emit({kind:'disconnected',threadId:this.thread,text:String(error)})
      }
    }
  }

  async send(thread:string,text:string,_operationId:string):Promise<string> {
    while(this.active && !this.closed) await this.active.finished
    if(this.closed || thread!==this.thread || !this.process) throw Error('Sessão Claude indisponível')
    const id=randomUUID()
    let finish!:()=>void
    const finished=new Promise<void>(resolve=>{finish=resolve})
    return new Promise((resolve,reject)=>{
      let acknowledged=false
      this.active={id,reject,finished,finish,accepted:()=>{
        if(acknowledged) return
        acknowledged=true
        this.emit({kind:'started',threadId:thread,turnId:id,status:'inProgress'})
        resolve(id)
      }}
      this.stream.write({type:'user',session_id:thread,uuid:id,parent_tool_use_id:null,message:{role:'user',content:text}})
    })
  }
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
    this.active?.reject(Error('Conexão Claude encerrada'))
    this.active?.finish()
    for(const id of this.callbacks.keys()) this.toolResult(id,'Conexão encerrada',false)
    this.stream.end()
    this.process?.close()
  }
}

import { appError } from "@mirai/contracts"
import {randomUUID} from 'node:crypto'
import {isRecord,type AccessMode,type Data} from '@mirai/contracts'
import type {CopilotSession,SessionConfig,ToolResultObject,SessionEvent} from '@github/copilot-sdk'
import {accessUnchanged,currentAccess,providerMessageText,type ChatProvider,type Content,type OpenOptions,type Permissions,type ProviderEvent} from './provider'
import {isGlobalSessionTool} from '../sessions/permissions'

type Session=Pick<CopilotSession,'sessionId'|'send'|'abort'|'getEvents'|'setModel'|'disconnect'> & {on:(f:(event:SessionEvent)=>void)=>()=>void}
export interface CopilotTransport {
  start():Promise<unknown>
  getAuthStatus():Promise<{isAuthenticated:boolean}>
  createSession(config:SessionConfig):Promise<Session>
  resumeSession(id:string,config:SessionConfig):Promise<Session>
  forceStop():Promise<void>
}
export async function copilotRuntime(cwd:string){
  const {CopilotClient,RuntimeConnection}=await import('@github/copilot-sdk')
  return new CopilotClient({workingDirectory:cwd,connection:RuntimeConnection.forStdio({path:process.env.MIRAI_COPILOT_PATH})})
}
export class Copilot implements ChatProvider {
  private client?:CopilotTransport
  private session?:Session
  private unsubscribe?:()=>void
  private turn=''
  private at=0
  private aborting=false
  private callbacks=new Map<string,(result:ToolResultObject)=>void>()
  constructor(private cwd:string,private emit:(event:ProviderEvent)=>void,private permissions:Permissions,
    private factory:(cwd:string)=>CopilotTransport|Promise<CopilotTransport>=copilotRuntime){}
  async open(id?:string,defs:Data[]=[],instructions='',options:OpenOptions={}){
    const client=await this.factory(this.cwd)
    this.client=client
    await client.start()
    if(!(await client.getAuthStatus()).isAuthenticated)throw appError('githubCopilotRequiresSignInAuthenticateTheCopilot')
    const tools:SessionConfig['tools']=defs.map(d=>({name:String(d.name),description:String(d.description),
      parameters:isRecord(d.inputSchema)?d.inputSchema:{},skipPermission:true,handler:(args,invocation)=>{
        if(!this.turn||this.session?.sessionId!==invocation.sessionId||!isRecord(args))throw appError('copilotCallOutsideTheSession')
        return new Promise<ToolResultObject>(resolve=>{
          this.callbacks.set(invocation.toolCallId,resolve)
          this.emit({kind:'tool',threadId:invocation.sessionId,turnId:this.turn,requestId:invocation.toolCallId,callId:invocation.toolCallId,tool:invocation.toolName,args})
        })
      }}))
    const config:SessionConfig={workingDirectory:this.cwd,tools,availableTools:tools.map(t=>'custom:'+t.name),
      model:options.model,systemMessage:{mode:'append',content:instructions},onPermissionRequest:async(request,invocation)=>{
        if(invocation.sessionId!==this.session?.sessionId||!this.turn||
          ('toolName' in request && isGlobalSessionTool(request.toolName)))return {kind:'reject'}
        const access=currentAccess(this.permissions)
        if(access.mode==='read-only' && access.mediated)return {kind:'reject'}
        const answer=await this.permissions.ask(this.turn,{kind:'approval',tool:request.kind==='shell'?'Bash':request.kind,input:{...request},grantable:false})
        return {kind:answer.decision==='allow' && access.mode==='full-access' && !access.mediated &&
          accessUnchanged(access,currentAccess(this.permissions))?'approve-once':'reject'}
      }}
    const session=id?await client.resumeSession(id,config):await client.createSession(config)
    if(id&&id!==session.sessionId)throw appError('incorrectCopilotConversation')
    this.session=session
    this.unsubscribe=session.on(event=>this.receive(event))
    return session.sessionId
  }
  private receive(event:SessionEvent){
    if(!this.turn||!this.session||event.agentId)return
    const turnId=this.turn,threadId=this.session.sessionId,at=Date.now()
    if(event.type==='assistant.message'&&event.data.content)this.emit({kind:'item',threadId,turnId,
      item:{kind:'text',text:event.data.content,itemId:event.data.messageId,streaming:false,at}})
    if(event.type==='session.idle'||event.type==='session.error'){
      this.turn=''
      this.emit({kind:'completed',threadId,turnId,at,durationMs:at-this.at,status:event.type==='session.error'?'failed':this.aborting?'interrupted':'completed',
        ...event.type==='session.error'?{text:event.data.message}:{}})
      this.aborting=false
    }
  }
  get running(){return !!this.turn}
  async send(threadId:string,content:Content,options:{priority?:'now'}={}){
    if(!this.session||this.session.sessionId!==threadId)throw appError('copilotSessionUnavailable')
    const message={prompt:providerMessageText(content),attachments:content.images?.map(i=>({type:'blob' as const,data:i.data,mimeType:i.mediaType}))}
    if(this.turn){
      if(options.priority!=='now')throw appError('copilotTurnInProgress')
      await this.session.send({...message,mode:'immediate'});return this.turn
    }
    const turnId=randomUUID()
    this.turn=turnId;this.at=Date.now()
    this.emit({kind:'started',threadId,turnId,at:this.at})
    try{await this.session.send(message);return turnId}
    catch(error){if(this.turn===turnId){this.turn='';this.emit({kind:'completed',threadId,turnId,at:Date.now(),durationMs:Date.now()-this.at,status:'failed',text:String(error)})}throw error}
  }
  async history(thread:string){
    if(!this.session||thread!==this.session.sessionId)throw appError('invalidCopilotConversation')
    return (await this.session.getEvents()).filter(e=>e.type==='user.message').map(e=>({id:e.id,status:'completed',items:[{type:'userMessage',content:[{type:'text',text:e.data.content}]}]}))
  }
  async interrupt(){if(this.turn){this.aborting=true;await this.session?.abort()}}
  toolResult(id:string|number,text:string,success:boolean){this.callbacks.get(String(id))?.({textResultForLlm:text,resultType:success?'success':'failure'});this.callbacks.delete(String(id))}
  setAccess(mode:AccessMode,mediated:boolean){Object.assign(this.permissions,{mode,mediated})}
  async setModel(model?:string){if(model)await this.session?.setModel(model)}
  async models(){return []}
  async commands(){return []}
  async rewindFiles(){return {canRewind:false,error:'Copilot não oferece restauração de arquivos nesta sessão'}}
  close(){this.turn='';this.unsubscribe?.();for(const id of this.callbacks.keys())this.toolResult(id,'Sessão encerrada',false)
    void this.session?.disconnect().catch(()=>{});void this.client?.forceStop().catch(()=>{})}
}

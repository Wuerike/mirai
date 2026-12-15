import manifest from '../../package.json'
import { appError } from "@mirai/contracts"
import {execFileSync,spawn} from 'node:child_process'
import {randomUUID} from 'node:crypto'
import {access} from 'node:fs/promises'
import {basename,delimiter,join} from 'node:path'
import {isRecord,type AccessMode,type Data} from '@mirai/contracts'
import {accessUnchanged,currentAccess,providerMessageText,type ChatProvider,type Content,type OpenOptions,type Permissions,type ProviderEvent} from './provider'
import {LineRpc,type AgentLaunch} from './rpc'
import {sessionMcp} from './mcp'
import {globalSessionTools,isGlobalSessionTool} from '../sessions/permissions'

export const openCodeVersion='1.19.6'
export async function openCodeProgram(){
  const paths=(process.env.PATH??'').split(delimiter)
  let binary=process.env.MIRAI_OPENCODE_PATH
  if(!binary){
    const candidates=paths.flatMap(dir=>[join(dir,'node_modules/opencode-ai/bin/opencode.exe'),join(dir,process.platform==='win32'?'opencode.exe':'opencode')])
    const found=await Promise.all(candidates.map(path=>access(path).then(()=>path,()=>undefined)))
    binary=found.find(Boolean)||'opencode'
  }
  const fromWindows=process.platform==='linux'&&!!process.env.WSL_DISTRO_NAME&&binary.endsWith('.exe')
  return {binary,fromWindows}
}
export async function launchOpenCode(cwd:string){
  const {binary,fromWindows}=await openCodeProgram()
  const program=fromWindows?'/init':binary, prefix=fromWindows?[binary,basename(binary)]:[]
  const denyCommunication = Object.fromEntries(globalSessionTools.map(tool => [tool, 'deny']))
  const config=JSON.stringify({autoupdate:false,permission:{'*':'ask','mirai_mirai_*':'allow',...denyCommunication}})
  const env={...process.env,OPENCODE_CONFIG_CONTENT:config,OPENCODE_DISABLE_AUTOUPDATE:'true',
    WSLENV:[process.env.WSLENV,'OPENCODE_CONFIG_CONTENT','OPENCODE_DISABLE_AUTOUPDATE'].filter(Boolean).join(':')}
  const options={cwd,env,windowsHide:true}
  const version=execFileSync(program,[...prefix,'--version'],{...options,encoding:'utf8',timeout:10000}).trim()
  if(version!==openCodeVersion)throw appError('openCodeVersion', version,openCodeVersion)
  return {cwd:fromWindows?execFileSync('wslpath',['-w',cwd],{encoding:'utf8'}).trim():cwd,
    fromWindows,child:spawn(program,[...prefix,'acp'],{...options,stdio:'pipe'})}
}

export class OpenCode implements ChatProvider {
  private rpc?:LineRpc
  private mcp?:Awaited<ReturnType<typeof sessionMcp>>
  private thread=''
  private acknowledge?:{resolve:()=>void;reject:(e:Error)=>void}
  private turn=''
  private text=''
  private instructions=''
  private past:Data[]=[]
  private model?:string
  private available:{value:string;displayName:string;description:string}[]=[]
  private callbacks=new Map<string,(r:{text:string;success:boolean})=>void>()
  constructor(private cwd:string,private emit:(event:ProviderEvent)=>void,private permissions:Permissions,
    private launch:((cwd:string)=>ReturnType<AgentLaunch>&{fromWindows?:boolean})|typeof launchOpenCode=launchOpenCode){}
  async open(id?:string,tools:Data[]=[],instructions='',options:OpenOptions={}){
    const {cwd,child,fromWindows}=await this.launch(this.cwd)
    const rpc=new LineRpc(child,'OpenCode',(m,p,i)=>this.receive(m,p,i),(text,issue)=>{
      this.close();this.emit({kind:'disconnected',threadId:this.thread,text,issue})
    })
    this.rpc=rpc
    const hello=await rpc.request('initialize',{protocolVersion:1,clientCapabilities:{},clientInfo:{name:'mirai',version:manifest.version}})
    if(hello.protocolVersion!==1||!isRecord(hello.agentInfo)||hello.agentInfo.version!==openCodeVersion)throw appError('incompatibleOpencodeAcpVersion')
    if(id && (!isRecord(hello.agentCapabilities)||!hello.agentCapabilities.loadSession))throw appError('opencodeDoesNotSupportResume')
    this.mcp=await sessionMcp(tools,(name,args)=>new Promise(resolve=>{
      if(!this.turn){resolve({success:false,text:'Não há turno OpenCode ativo'});return}
      const callId=randomUUID()
      this.callbacks.set(callId,resolve)
      this.emit({kind:'tool',threadId:this.thread,turnId:this.turn,requestId:callId,callId,tool:name,args})
    }),!!fromWindows)
    this.thread=id??''
    const session=await rpc.request(id?'session/load':'session/new',{cwd,mcpServers:[this.mcp.definition],...id?{sessionId:id}:{}})
    if(!id&&typeof session.sessionId!=='string')throw appError('invalidOpencodeConversation')
    this.thread=id??String(session.sessionId)
    this.instructions=instructions
    const models=isRecord(session.models)?session.models:{}
    this.available=Array.isArray(models.availableModels)?models.availableModels.filter(isRecord).map(m=>({value:String(m.modelId),displayName:String(m.name),description:''})):[]
    if(options.model)await this.setModel(options.model)
    return this.thread
  }
  private async receive(method:string,p:Data,id?:string|number):Promise<Data|void>{
    if(p.sessionId!==this.thread||!this.thread){if(id!==undefined)throw appError('incorrectOpencodeSession');return}
    if(method==='session/request_permission'){
      const tool=isRecord(p.toolCall)?p.toolCall:{}
      const name=tool.kind==='execute'?'Bash':tool.kind==='edit'?'Edit':String(tool.title??tool.kind)
      const access=currentAccess(this.permissions)
      const prohibited = [tool.title,tool.kind,tool.toolName].some(isGlobalSessionTool)
      const answer=this.turn && !prohibited && !(access.mode==='read-only' && access.mediated)
        ? await this.permissions.ask(this.turn,{kind:'approval',tool:name,input:tool,grantable:false}) : undefined
      const allow=answer?.decision==='allow' && access.mode==='full-access' && !access.mediated && accessUnchanged(access,currentAccess(this.permissions))
      const options=Array.isArray(p.options)?p.options.filter(isRecord):[]
      const option=options.find(o=>o.kind===(allow?'allow_once':'reject_once'))
      return {outcome:option?{outcome:'selected',optionId:option.optionId}:{outcome:'cancelled'}}
    }
    if(method==='session/update'&&isRecord(p.update)){
      if(this.turn)this.acknowledge?.resolve()
      const u=p.update
      if(u.sessionUpdate==='agent_message_chunk'&&this.turn&&isRecord(u.content)&&u.content.type==='text'){
        this.text+=String(u.content.text)
        this.emitText(true)
      }
      if(u.sessionUpdate==='user_message_chunk'&&!this.turn&&isRecord(u.content)&&u.content.type==='text')
        this.past.push({id:randomUUID(),status:'completed',items:[{type:'userMessage',content:[u.content]}]})
    }else if(id!==undefined)throw appError('opencodeOperationUnavailable')
  }
  private emitText(streaming:boolean){
    this.emit({kind:'item',threadId:this.thread,turnId:this.turn,item:{kind:'text',itemId:this.turn+'-text',at:Date.now(),text:this.text,streaming}})
  }
  get running(){return !!this.turn}
  async send(threadId:string,content:Content){
    if(!this.rpc||threadId!==this.thread||this.turn)throw appError('opencodeSessionUnavailableOrBusy')
    const turnId=randomUUID(),at=Date.now()
    this.turn=turnId
    const message=providerMessageText(content)
    const prompt=[...this.instructions?[{type:'text',text:this.instructions}]:[],...(content.images??[]).map(i=>({type:'image',mimeType:i.mediaType,data:i.data})),{type:'text',text:message}]
    this.instructions=''
    this.text=''
    this.emit({kind:'started',threadId,turnId,at})

    const finish=(status:'completed'|'failed'|'interrupted',text?:string)=>{
      if(this.turn!==turnId)return
      if(status==='completed')this.acknowledge?.resolve();else this.acknowledge?.reject(Error(text??'Turno interrompido'))
      if(this.text)this.emitText(false)
      this.turn=''
      if(status==='completed')this.past.push({id:turnId,status,items:[{type:'userMessage',content:[{type:'text',text:message}]}]})
      this.emit({kind:'completed',threadId,turnId,status,at:Date.now(),durationMs:Date.now()-at,text})
    }
    void this.rpc.request('session/prompt',{sessionId:threadId,prompt}).then(result=>finish(result.stopReason==='cancelled'?'interrupted':'completed'),error=>finish('failed',String(error)))
    return turnId
  }
  async sendReviewed(thread:string,text:string){
    let resolve!:()=>void,reject!:(e:Error)=>void
    const receipt=new Promise<void>((ok,no)=>{resolve=ok;reject=no})
    this.acknowledge={resolve,reject}
    try{const [id]=await Promise.all([this.send(thread,{text}),receipt]);return id}
    finally{this.acknowledge=undefined}
  }
  async interrupt(){this.rpc?.notify('session/cancel',{sessionId:this.thread})}
  async history(thread:string){if(thread!==this.thread)throw appError('incorrectOpencodeSession');return this.past}
  toolResult(id:string|number,text:string,success:boolean){this.callbacks.get(String(id))?.({text,success});this.callbacks.delete(String(id))}
  setAccess(mode:AccessMode,mediated:boolean,note:string){Object.assign(this.permissions,{mode,mediated});this.instructions=note}
  async setModel(model?:string){if(model&&model!==this.model){await this.rpc?.request('session/set_model',{sessionId:this.thread,modelId:model});this.model=model}}
  async models(){return this.available}
  async commands(){return []}
  async rewindFiles(){return {canRewind:false,error:'OpenCode não oferece restauração de arquivos nesta sessão'}}
  close(){this.acknowledge?.reject(appError('opencodeDisconnected'));this.turn='';for(const id of this.callbacks.keys())this.toolResult(id,'Sessão encerrada',false);this.mcp?.close();this.mcp=undefined;this.rpc?.close()}
}

import manifest from '../../package.json'
import { appError } from "@mirai/contracts"
import {promisify} from 'node:util'
import {execFile,spawn} from 'node:child_process'
import {once} from 'node:events'
import {isRecord,type AccessMode,type Data} from '@mirai/contracts'
import {accessUnchanged,currentAccess,providerMessageText,type ChatProvider,type Content,type OpenOptions,type Permissions,type ProviderEvent} from './provider'
import {LineRpc,type AgentLaunch} from './rpc'
import {sessionMcp} from './mcp'
import {isGlobalSessionTool} from '../sessions/permissions'

// WSL account profiles can add Node and Codex through NVM. Keep profile output off the RPC stream.
export const startInWslProfile = `login_shell=$(getent passwd "$(id -un)" | cut -d: -f7)
case "$login_shell" in
  */bash|*/zsh|*/fish) flags=-ilc ;;
  *) login_shell=/bin/sh; flags=-lc ;;
esac
profile_path=$("$login_shell" "$flags" 'printenv PATH' </dev/null | tail -n 1)
if [ -n "$profile_path" ]; then export PATH="$profile_path"; fi
exec codex app-server`

export const launchCodex=async(cwd:string)=>{
  let binary=process.env.MIRAI_CODEX_PATH || 'codex'
  let args=['app-server']
  let agentCwd=cwd
  if(process.platform==='win32' && !process.env.MIRAI_CODEX_PATH){
    agentCwd=(await promisify(execFile)('wsl.exe',['--exec','wslpath','-a','-u',cwd],{encoding:'utf8',windowsHide:true,timeout:12_000})).stdout.trim()
    binary='wsl.exe'
    args=['--cd',agentCwd,'--exec','sh','-c',startInWslProfile]
  }
  const child=spawn(binary,args,{cwd,stdio:'pipe',windowsHide:true})
  await once(child,'spawn')
  return {cwd:agentCwd,child}
}

export class Codex implements ChatProvider {
  private rpc?:LineRpc
  private thread=''
  private turn=''
  private at=0
  private sending=false
  private model?:string
  private tools=new Set<string>()
  private results=new Map<string,(result:Data)=>void>()
  private mcp?: Awaited<ReturnType<typeof sessionMcp>>
  constructor(private cwd:string,private emit:(event:ProviderEvent)=>void,private permissions:Permissions,private launch:AgentLaunch|typeof launchCodex=launchCodex){}
  async open(id?:string,tools:Data[]=[],instructions?:string,options:OpenOptions={}){
    const {cwd,child}=await this.launch(this.cwd)
    const rpc=new LineRpc(child,'Codex',(m,p,i)=>this.receive(m,p,i),(text,issue)=>this.emit({kind:'disconnected',threadId:this.thread,text,issue}),false)
    this.rpc=rpc
    this.tools=new Set(tools.map(tool=>String(tool.name)))
    await rpc.request('initialize',{clientInfo:{name:'mirai',version:manifest.version},capabilities:{experimentalApi:true}})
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
      const executable = process.platform === 'win32' && child.spawnfile === 'wsl.exe'
        ? (await promisify(execFile)('wsl.exe', ['--exec', 'wslpath', '-a', '-u', command], { encoding: 'utf8', windowsHide: true, timeout: 12_000 })).stdout.trim()
        : command
      mcpServers.mirai = { command:executable, args }
    }
    // Keep direct native writes sandboxed. Mirai validates the activity, checkout and current mode on each dynamic call.
    const common={cwd,approvalPolicy:'untrusted',sandbox:'read-only',approvalsReviewer:'user',developerInstructions:instructions,
      model:options.model,config:{'features.shell_tool':false,'features.unified_exec':false,'features.multi_agent':false,
        'features.multi_agent_v2':false,'features.apps':false,'features.plugins':false,web_search:'disabled',mcp_servers:mcpServers}}
    const response=await rpc.request(id?'thread/resume':'thread/start',{...common,...id?{threadId:id}:{dynamicTools:tools,environments:[],ephemeral:options.summary??false}})
    if(!isRecord(response.thread)||typeof response.thread.id!=='string'||(id && response.thread.id!==id))throw appError('invalidCodexConversationReference')
    this.model=options.model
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
      this.emit({kind:'started',threadId,turnId,at:this.at})
    }else if(method==='turn/completed'){
      if(this.turn===turnId)this.turn=''
      this.emit({kind:'completed',threadId,turnId,status:turn.status==='completed'?'completed':turn.status==='interrupted'?'interrupted':'failed',
        durationMs:Date.now()-this.at,at:Date.now(),...isRecord(turn.error)?{text:String(turn.error.message)}:{}})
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
      if(turnId!==this.turn)return {decision:'decline'}
      const access=currentAccess(this.permissions)
      if(access.mode==='read-only' && access.mediated)return {decision:'decline'}
      const answer=await this.permissions.ask(turnId,{kind:'approval',tool:method.includes('commandExecution')?'Bash':'Edit',input:p,grantable:false})
      // A native escalation can bypass the sandbox and the activity reservation.
      return {decision:answer.decision==='allow' && access.mode==='full-access' && !access.mediated &&
        accessUnchanged(access,currentAccess(this.permissions))?'accept':'decline'}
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
    try{
      const res=await this.rpc.request('turn/start',{threadId:thread,input,model:this.model,environments:[]})
      if(!isRecord(res.turn)||typeof res.turn.id!=='string')throw appError('invalidCodexTurn')
      return res.turn.id
    }finally{this.sending=false}
  }
  async history(thread:string){
    if(!this.rpc||thread!==this.thread)throw appError('invalidCodexConversation')
    const data=await this.rpc.request('thread/read',{threadId:thread,includeTurns:true})
    return isRecord(data.thread)&&Array.isArray(data.thread.turns)?data.thread.turns.filter(isRecord):[]
  }
  async interrupt(){if(this.turn)await this.rpc?.request('turn/interrupt',{threadId:this.thread,turnId:this.turn})}
  toolResult(id:number|string,text:string,success:boolean){
    this.results.get(String(id))?.({contentItems:[{type:'inputText',text}],success})
    this.results.delete(String(id))
  }
  setAccess(mode:AccessMode,mediated:boolean){Object.assign(this.permissions,{mode,mediated})}
  async setModel(model?:string){this.model=model}
  async models(){
    const result=await this.rpc?.request('model/list',{})
    return Array.isArray(result?.data)?result.data.filter(isRecord).map(m=>({value:String(m.model),displayName:String(m.displayName),description:String(m.description??'')})):[]
  }
  async commands(){return []}
  async rewindFiles(){return {canRewind:false,error:'Codex não oferece restauração de arquivos nesta sessão'}}
  close(){this.rpc?.close();this.mcp?.close();this.mcp=undefined;this.turn='';for(const id of this.results.keys())this.toolResult(id,'Sessão encerrada',false)}
}

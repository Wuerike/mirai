import manifest from '../../package.json'
import { appError,isEffortLevel,isRecord,type AccessMode,type ChatModel,type Data,type EffortLevel } from '@mirai/contracts'
import { randomUUID } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import { isGlobalSessionTool } from '../sessions/permissions'
import { accessUnchanged,currentAccess,isNativeCommandName,providerCommandName,providerMessageText,
  type NativeCommands, type ChatProvider,type Content,type NativeCommand,type OpenOptions,type Permissions,type ProviderEvent,type ProviderRejection } from './provider'
import { LineRpc,RpcRequestError,type AgentLaunch } from './rpc'
import { sessionMcp } from './mcp'

type AcpProcess=ReturnType<AgentLaunch>&{fromWindows?:boolean}
type AcpOptions = OpenOptions & { accessMode: AccessMode }
export type AcpLaunch=(cwd:string,tools:Data[],options:AcpOptions)=>AcpProcess|Promise<AcpProcess>

function optionForDecision(options: Data[], allow: boolean) {
  return options.find(option => option.kind===(allow?'allow_once':'reject_once'))
}

export class AcpConversation implements ChatProvider {
  readonly supportsSteering=false
  private rpc?:LineRpc
  private closing?:Promise<void>
  private mcp?:Awaited<ReturnType<typeof sessionMcp>>
  private thread=''
  private acknowledge?:{resolve:()=>void;reject:(e:Error)=>void}
  private turn=''
  private text=''
  private instructions=''
  private note=''
  private past:Data[]=[]
  private model?:string
  private modelOption?:string
  private effortModel?:string
  private hasModelList=false
  private discardProbe=false
  private thought?:{id:string;levels:EffortLevel[];current?:EffortLevel}
  private images=false
  private available:ChatModel[]=[]
  private availableCommands:NativeCommand[]=[]
  private openingCommands?:Map<string,NativeCommand[]>
  private callbacks=new Map<string,(r:{text:string;success:boolean})=>void>()
  constructor(protected cwd:string,private emit:(event:ProviderEvent)=>void,private permissions:Permissions,
    private launch:AcpLaunch,private agent:'OpenCode'|'Copilot'|'Antigravity ACP Server'|'@agentclientprotocol/claude-agent-acp',
    readonly reusableCatalogProbe=false){}

  get openedModel(){
    return this.model?{model:this.model,effort:this.thought?.current}:undefined
  }
  async open(id?:string,tools:Data[]=[],instructions='',options:OpenOptions={}){
    const accessMode=currentAccess(this.permissions).mode
    const {cwd,child,fromWindows}=await this.launch(this.cwd,tools,{...options,accessMode})
    if(options.signal?.aborted){child.kill();options.signal.throwIfAborted()}
    const rpc=new LineRpc(child,this.agent,(m,p,i)=>this.receive(m,p,i),(text,issue)=>{
      void this.close().then(()=>this.emit({kind:'disconnected',threadId:this.thread,text,issue}))
    })
    this.rpc=rpc
    try {
      const hello=await rpc.request('initialize',{protocolVersion:1,clientCapabilities:{},clientInfo:{name:'mirai',version:manifest.version}},10_000)
      if(hello.protocolVersion!==1||!isRecord(hello.agentInfo)||String(hello.agentInfo.name).toLowerCase()!==this.agent.toLowerCase())
        throw appError('agentAcpIncompatible',this.agent)
      const capabilities=isRecord(hello.agentCapabilities)?hello.agentCapabilities:{}
      if(capabilities.loadSession!==true)throw appError('agentAcpResumeUnsupported',this.agent)
      this.images=isRecord(capabilities.promptCapabilities)&&capabilities.promptCapabilities.image===true
      if(!options.summary||tools.length)this.mcp=await sessionMcp(tools,(name,args)=>new Promise(resolve=>{
        if(!this.turn){resolve({success:false,text:appError('agentAcpSessionUnavailable',this.agent).message});return}
        const callId=randomUUID()
        this.callbacks.set(callId,resolve)
        this.emit({kind:'tool',threadId:this.thread,turnId:this.turn,requestId:callId,callId,tool:name,args})
      }),!!fromWindows)
      options.signal?.throwIfAborted()
      this.thread=id??''
      this.openingCommands=new Map()
      const session=await rpc.request(id?'session/load':'session/new',{cwd,mcpServers:this.mcp?[this.mcp.definition]:[],...id?{sessionId:id}:{}},30_000)
      if(id ? session.sessionId!==undefined && session.sessionId!==id : typeof session.sessionId!=='string'||!session.sessionId)
        throw appError('agentAcpInvalidConversation',this.agent)
      this.thread=id??String(session.sessionId)
      const initialCommands=this.openingCommands?.get(this.thread)??[]
      this.openingCommands=undefined
      this.setCommands(initialCommands)
      this.discardProbe=options.catalogProbe===true&&!id&&isRecord(capabilities.sessionCapabilities)&&!!capabilities.sessionCapabilities.delete
      if (this.agent==='OpenCode' && accessMode==='ask-for-approval' && !options.summary)
        await rpc.request('session/set_mode',{sessionId:this.thread,modeId:'mirai_approval'},10_000)
      this.instructions=this.agent==='Copilot' && accessMode==='ask-for-approval' && !options.summary ?
        [instructions,'Use mirai_file for local reads, searches and edits. Use mirai_exec for terminal commands and network access. Mirai handles approvals for writes and commands.'].filter(Boolean).join('\n') : instructions
      this.modelsFrom(session)
      if(options.model)await this.setModel(options.model)
      if(options.effort)await this.setEffort(options.effort)
      return this.thread
    } catch(error) {
      await this.close()
      if(this.agent==='Copilot'&&error instanceof RpcRequestError&&error.code===-32000)
        throw appError('githubCopilotRequiresSignInAuthenticateTheCopilot')
      throw error
    }
  }
  private modelsFrom(data:Data){
    const configs=Array.isArray(data.configOptions)?data.configOptions.filter(isRecord):[]
    if(Array.isArray(data.configOptions)){
      const thought=configs.find(option=>(option.category==='thought_level'||option.id==='reasoning_effort')&&option.type==='select')
      const levels=Array.isArray(thought?.options)?thought.options.filter(isRecord)
        .flatMap(option=>Array.isArray(option.options)?option.options.filter(isRecord):[option])
        .map(option=>option.value).filter(isEffortLevel):[]
      this.thought=typeof thought?.id==='string'&&levels.length?{id:thought.id,levels,
        current:isEffortLevel(thought.currentValue)&&levels.includes(thought.currentValue)?thought.currentValue:undefined}:undefined
    }
    const option=configs.find(c=>c.category==='model'&&c.type==='select')
    if(option&&typeof option.id==='string'&&Array.isArray(option.options)){
      this.hasModelList=true
      this.modelOption=option.id
      this.model=typeof option.currentValue==='string'?option.currentValue:undefined
      const choices=option.options.filter(isRecord).flatMap(c=>Array.isArray(c.options)?c.options.filter(isRecord):[c])
      this.available=choices.flatMap(c=>typeof c.value==='string'&&typeof c.name==='string'?
        [{value:c.value,displayName:c.name,description:typeof c.description==='string'?c.description:'',
          ...this.agent==='@agentclientprotocol/claude-agent-acp'&&isRecord(c._meta)&&Array.isArray(c._meta.miraiEfforts)&&
            {efforts:c._meta.miraiEfforts.filter(isEffortLevel)}}]:[])
    }else if(isRecord(data.models)&&Array.isArray(data.models.availableModels)){
      this.hasModelList=true
      this.modelOption=undefined
      if(typeof data.models.currentModelId==='string')this.model=data.models.currentModelId
      this.available=data.models.availableModels.filter(isRecord).flatMap(m=>typeof m.modelId==='string'&&typeof m.name==='string'?
        [{value:m.modelId,displayName:m.name,description:''}]:[])
    }
    if(Array.isArray(data.configOptions)){
      const named=option?.currentValue??(isRecord(data.models)?data.models.currentModelId:undefined)
      this.effortModel=typeof named==='string'?named:undefined
    }
  }
  private async receive(method:string,p:Data,id?:string|number):Promise<Data|void>{
    if(id===undefined&&method==='session/update'&&typeof p.sessionId==='string'&&isRecord(p.update)&&
      p.update.sessionUpdate==='available_commands_update'&&Array.isArray(p.update.availableCommands)){
      const commands=p.update.availableCommands.filter(isRecord).flatMap(c=>isNativeCommandName(c.name)&&typeof c.description==='string'?
        [{name:c.name,description:c.description,argumentHint:isRecord(c.input)&&typeof c.input.hint==='string'?c.input.hint:''}]:[])
      if(this.openingCommands)this.openingCommands.set(p.sessionId,commands)
      else if(p.sessionId===this.thread&&this.thread)this.setCommands(commands)
      return
    }
    if(p.sessionId!==this.thread||!this.thread){if(id!==undefined)throw appError('agentAcpInvalidConversation',this.agent);return}
    if(method==='session/request_permission'){
      const tool=isRecord(p.toolCall)?p.toolCall:{}
      const access=currentAccess(this.permissions)
      const prohibited = [tool.title,tool.kind,tool.toolName].some(value=>isGlobalSessionTool(value)||
        this.agent==='Copilot'&&typeof value==='string'&&['write_agent','read_agent'].includes(value))
      const kind = String(tool.kind ?? '')
      const name = kind==='execute' ? 'Bash' : kind==='edit' ? 'Edit' : kind==='fetch' ? 'WebFetch'
        : String(tool.toolName ?? tool.title ?? kind)
      const localRead = kind==='read' || kind==='search' && ['glob','grep','list'].includes(String(tool.toolName))
      const answer=this.turn && !prohibited && !access.mediated
        ? await this.permissions.ask(this.turn,{kind:'approval',tool:name,
          input:{...tool,...(isRecord(tool.rawInput)?tool.rawInput:{})},
          ...(kind==='execute' ? {access:'terminal'} : localRead ? {access:'read'} : {})}) : undefined
      const allow = (answer?.decision==='allow'||answer?.decision==='allowSession') && accessUnchanged(access,currentAccess(this.permissions))
      const options=Array.isArray(p.options)?p.options.filter(isRecord):[]
      const option=optionForDecision(options,allow)
      return {outcome:option?{outcome:'selected',optionId:option.optionId}:{outcome:'cancelled'}}
    }
    if(method==='session/update'&&isRecord(p.update)){
      const u=p.update
      if(this.turn&&['agent_message_chunk','user_message_chunk','tool_call','agent_thought_chunk'].includes(String(u.sessionUpdate)))this.acknowledge?.resolve()
      if(u.sessionUpdate==='config_option_update')this.modelsFrom(u)
      if(u.sessionUpdate==='agent_message_chunk'&&this.turn&&isRecord(u.content)&&u.content.type==='text'){
        this.text+=String(u.content.text)
        this.emitText(true)
      }
      if(u.sessionUpdate==='user_message_chunk'&&!this.turn&&isRecord(u.content)&&u.content.type==='text')
        this.past.push({id:randomUUID(),status:'completed',items:[{type:'userMessage',content:[u.content]}]})
    }else if(id!==undefined)throw appError('agentAcpOperationUnavailable',this.agent)
  }
  private setCommands(commands:NativeCommand[]) {
    if(isDeepStrictEqual(this.availableCommands,commands))return
    this.availableCommands=commands
    this.emit({kind:'commandsChanged',threadId:this.thread})
  }
  private emitText(streaming:boolean){
    this.emit({kind:'item',threadId:this.thread,turnId:this.turn,item:{kind:'text',itemId:this.turn+'-text',at:Date.now(),text:this.text,streaming}})
  }
  get running(){return !!this.turn}
  private isCommand(content:Content){
    const name=providerCommandName(providerMessageText(content).trimStart())
    return this.availableCommands.some(command=>command.name===name)
  }
  private canExecuteCommands(){
    // OpenCode expands shell blocks in command templates before tool permissions apply.
    return this.agent!=='OpenCode'||currentAccess(this.permissions).mode==='full-access'
  }
  send(threadId:string,content:Content){
    // Only the prepared native route can omit the prompt instructions.
    if(!this.canExecuteCommands() && this.isCommand(content))return Promise.reject(appError('agentNativeCommandUnavailable'))
    return this.prompt(threadId,content,false)
  }
  get supportsCommandImages(){return this.agent!=='Copilot'}
  get nativeCommands(): NativeCommands {
    return {
      list: () => this.commands(),
      supportsImages: this.supportsCommandImages,
      execute: (thread,content) => this.prompt(thread,content,true),
    }
  }

  async runCommand(threadId:string,content:Content){
    if(!this.isCommand(content))throw appError('agentNativeCommandUnavailable')
    return this.prompt(threadId,content,true)
  }
  private async prompt(threadId:string,content:Content,command:boolean){
    if(!this.rpc||threadId!==this.thread||this.turn)throw appError('agentAcpSessionUnavailable',this.agent)
    if(command&&!this.canExecuteCommands())throw appError('agentNativeCommandUnavailable')
    if(command&&!this.supportsCommandImages&&content.images?.length)throw appError('agentNativeCommandImagesUnavailable')
    if(content.images?.length&&!this.images)throw appError('agentAcpImagesUnavailable',this.agent)
    const turnId=randomUUID(),at=Date.now()
    this.turn=turnId
    const message=providerMessageText(content)
    const context=command?'':[this.instructions,this.note,content.turnInstructions].filter(Boolean).join('\n\n')
    const prompt=[...context?[{type:'text',text:context,annotations:{audience:['assistant']}}]:[],
      ...(content.images??[]).map(i=>({type:'image',mimeType:i.mediaType,data:i.data})),{type:'text',text:message}]
    if(!command)this.instructions=this.note=''
    this.text=''
    this.emit({kind:'started',threadId,turnId,at})

    const finish=(status:'completed'|'failed'|'interrupted',text?:string,rejection?:ProviderRejection)=>{
      if(this.turn!==turnId)return
      if(status==='completed')this.acknowledge?.resolve();else this.acknowledge?.reject(Error(text??'Turno interrompido'))
      if(this.text)this.emitText(false)
      this.turn=''
      if(status==='completed')this.past.push({id:turnId,status,items:[{type:'userMessage',content:[{type:'text',text:message}]}]})
      this.emit({kind:'completed',threadId,turnId,status,at:Date.now(),durationMs:Date.now()-at,text,rejection})
    }
    void this.rpc.request('session/prompt',{sessionId:threadId,prompt}).then(result=>finish(result.stopReason==='cancelled'?'interrupted':'completed'),error=>finish('failed',this.agent==='Copilot'&&error instanceof RpcRequestError&&error.code===-32000
      ?appError('githubCopilotRequiresSignInAuthenticateTheCopilot').message:String(error),error instanceof RpcRequestError?'other':undefined))
    return turnId
  }
  async sendReviewed(thread:string,text:string,turnInstructions?:string){
    let resolve!:()=>void,reject!:(e:Error)=>void
    const receipt=new Promise<void>((ok,no)=>{resolve=ok;reject=no})
    this.acknowledge={resolve,reject}
    try{const [id]=await Promise.all([this.send(thread,{text,turnInstructions}),receipt]);return id}
    finally{this.acknowledge=undefined}
  }
  async interrupt(){this.rpc?.notify('session/cancel',{sessionId:this.thread})}
  async history(thread:string){if(thread!==this.thread)throw appError('agentAcpInvalidConversation',this.agent);return this.past}
  toolResult(id:string|number,text:string,success:boolean){this.callbacks.get(String(id))?.({text,success});this.callbacks.delete(String(id))}
  setAccess(mode:AccessMode,mediated:boolean,note:string){Object.assign(this.permissions,{mode,mediated});this.note=note}
  async setModel(model?:string){
    if(!model||model===this.model||!this.rpc)return
    const sessionId=this.thread
    const previous={model:this.model,thought:this.thought,effortModel:this.effortModel}
    this.model=model
    this.thought=undefined
    this.effortModel=undefined
    try{
      const result=this.modelOption
        ? await this.rpc.request('session/set_config_option',{sessionId,configId:this.modelOption,value:model},10_000)
        : await this.rpc.request('session/set_model',{sessionId,modelId:model},10_000)
      this.modelsFrom(result)
    }catch(error){
      this.model=previous.model
      this.thought=previous.thought
      this.effortModel=previous.effortModel
      throw error
    }
  }
  async setEffort(effort?:EffortLevel){
    if(effort===undefined){
      if(!this.thought&&this.effortModel===this.model&&this.model!==undefined)return
      if(!this.thought?.levels.includes('default'))throw appError('agentAcpOperationUnavailable',this.agent)
      effort='default'
    }
    if(!this.rpc||!this.thought?.levels.includes(effort))throw appError('agentAcpOperationUnavailable',this.agent)
    if(effort===this.thought.current)return
    const result=await this.rpc.request('session/set_config_option',{sessionId:this.thread,configId:this.thought.id,value:effort},10_000)
    this.thought.current=effort
    this.modelsFrom(result)
  }
  async models():Promise<ChatModel[]>{
    if(!this.hasModelList)throw appError('agentInvalidReply',this.agent)
    const thought=this.thought
    return this.available.map(model=>{
      if(model.value!==this.model)return model
      if(thought&&model.value===this.effortModel)return {...model,efforts:thought.levels}
      return model.value===this.effortModel?{...model,efforts:[]}:model
    })
  }
  async commands(){return this.canExecuteCommands()?this.availableCommands:[]}
  async close(){
    const rpc=this.rpc
    if (!rpc) return this.closing
    this.rpc=undefined
    this.openingCommands=undefined
    this.availableCommands=[]
    this.acknowledge?.reject(appError('agentDisconnected',this.agent))
    this.turn=''
    for(const id of this.callbacks.keys())this.toolResult(id,'Sessão encerrada',false)
    this.mcp?.close()
    this.mcp=undefined
    this.closing=(async()=>{
      if(this.discardProbe&&this.thread){
        this.discardProbe=false
        await rpc.request('session/delete',{sessionId:this.thread},1500).catch(()=>{})
      }
      await rpc.closeAndWait({graceful:this.agent==='@agentclientprotocol/claude-agent-acp'})
    })()
    await this.closing
  }
}

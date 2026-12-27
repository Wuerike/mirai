import {AcpConversation} from './acp'
import {promptUsage,UsageMeter} from './turnUsage'
import { appError,isEffortLevel,isRecord,type AccessMode,type ChatModel,type Data,type EffortLevel } from '@mirai/contracts'
import type { AcpJsonRpcMessage,AcpPermissionDecision,AcpPermissionRequest,AcpRuntime,AcpRuntimeEvent,AcpRuntimeHandle,AcpRuntimeOptions,AcpRuntimeTurn,AcpSessionRecord } from 'acpx/runtime'
import { spawn,type ChildProcess } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { join,resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { approveAcpx,askAcpx } from './acpxPermissions'
import { sessionMcp } from './mcp'
import { currentAccess,isNativeCommandName,providerCommandName,providerMessageText,
  type NativeCommands, type ChatProvider,type Content,type NativeCommand,type OpenOptions,type Permissions,type ProviderEvent,type ProviderId } from './provider'
import type { AgentProgram } from './program'
import { filterAcpOutput,mapAcpInput } from './acpxInput'
import { wslAcpPath } from './acpxProgram'
import { outputHead,type ChatItem,type ToolState,type Usage } from './translate'

export type AcpxLaunch = (options:OpenOptions,tools:Data[]) => AcpxAgent | Promise<AcpxAgent>
export interface AcpxAgent {
  argv:string[]
  cwd:string
  env?:Record<string,string>
  launchProcess?:AcpRuntimeOptions['launchProcess']
  mcpFromWindows?:boolean
  mcpName?:string
  nativeInstructions?:boolean
  program?:AgentProgram
}

type Turn = {
  id:string
  at:number
  request:AcpRuntimeTurn
  texts:Map<string,Extract<ChatItem,{kind:'text'|'thinking'}>>
  tools:Map<string,Extract<ChatItem,{kind:'tool'}>>
  acknowledge?:(accepted:boolean)=>void
  leadingContext?:string
  amountUsd?:number
  usage?:Usage
  contextWindow?:number
}

const toolNames:Record<string,string> = { execute:'Bash', edit:'Edit', fetch:'WebFetch', read:'Read', search:'Grep' }
const toolStates:Record<string,ToolState> = { pending:'running', in_progress:'running', completed:'completed', failed:'failed' }
const hasRecords=(value:unknown)=>Array.isArray(value)?value.filter(isRecord):[]

export function serviceAsset(name:string){
  const directory=typeof __dirname==='string'?__dirname:resolve('dist/service')
  return join(directory,name)
}

async function loadRuntime():Promise<typeof import('acpx/runtime')> {
  return import(pathToFileURL(serviceAsset('acpx-runtime.mjs')).href)
}

export class AcpxConversation implements ChatProvider {
  private runtime?:AcpRuntime
  private handle?:AcpRuntimeHandle
  protected thread=''
  protected program?:AgentProgram
  protected hasPrompted=false
  private closing?:Promise<void>
  private processes=new Set<Promise<void>>()
  private active?:Turn
  private mcp?:Awaited<ReturnType<typeof sessionMcp>>
  private callbacks=new Map<string,{turnId?:string;resolve:(result:{text:string;success:boolean})=>void}>()
  private catalog:NativeCommand[]=[]
  private bufferedCatalog=new Map<string,NativeCommand[]>()
  private commandUpdate=false
  private config:Data[]=[]
  private past:Data[]=[]
  private instructions=''
  private note=''
  private meter=new UsageMeter()
  private steering=false
  openedModel?:{model:string;effort?:EffortLevel}

  constructor(protected cwd:string,protected provider:ProviderId,protected emit:(event:ProviderEvent)=>void,
    private launch:AcpxLaunch,protected permissions?:Permissions){}

  get running(){return this.active!==undefined}
  get supportsSteering(){return this.steering}

  protected access(){
    return this.permissions?currentAccess(this.permissions):{mode:'ask-for-approval' as const,mediated:true}
  }

  protected get activeTurnId(){return this.active?.id}
  protected toolItemId(turnId:string,toolId:string){return `${turnId}:${toolId}`}

  protected authorizePermission(approval:AcpPermissionRequest,signal:AbortSignal):Promise<AcpPermissionDecision>{
    const id=this.activeTurnId
    return this.permissions&&id&&approval.sessionId===this.thread?
      approveAcpx(this.permissions,this.provider,id,approval,signal):Promise.resolve({outcome:'cancel'})
  }

  protected attachProcess(_child:ChildProcess){}

  protected observeSessionUpdate(_sessionId:string,_update:Data){}
  protected observeForeignSessionUpdate(_sessionId:string,_update:Data){}

  protected async setNativeMode(mode:string){
    const {runtime,handle}=this.live()
    if(!runtime.setMode)throw appError('agentAcpOperationUnavailable',this.provider)
    await runtime.setMode({handle,mode})
  }

  // A catalog needs only ACP initialize, session/new and model selection. Keep
  // the same launcher, environment and restrictions as the full conversation.
  createCatalogProbe():ChatProvider{
    const names={claude:'@agentclientprotocol/claude-agent-acp',opencode:'OpenCode',
      antigravity:'Antigravity ACP Server',copilot:'Copilot'} as const
    if(this.provider==='codex'||!this.permissions)return this
    return new AcpConversation(this.cwd,this.emit,this.permissions,async(_cwd,_tools,options)=>{
      const agent=await this.launch(options,[])
      options.signal?.throwIfAborted()
      const [command,...args]=agent.argv
      const launch=agent.launchProcess??spawn
      const child=launch(command,args,{cwd:agent.cwd,stdio:'pipe',windowsHide:true})
      if(!child.stdin||!child.stdout||!child.stderr){child.kill();throw appError('agentDisconnected',this.provider)}
      return {cwd:agent.program?.cwd??agent.cwd,child:child as import('node:child_process').ChildProcessWithoutNullStreams}
    },names[this.provider],this.provider==='opencode')
  }

  async open(id?:string,tools:Data[]=[],instructions='',options:OpenOptions={}){
    options.signal?.throwIfAborted()
    const [exports,agent]=await Promise.all([loadRuntime(),this.launch(options,tools)])
    options.signal?.throwIfAborted()
    const records=new Map<string,AcpSessionRecord>()
    const hostRelay=tools.length&&this.permissions&&agent.program?.distribution?
      await wslAcpPath(agent.program.distribution,process.execPath):undefined
    if(tools.length&&this.permissions)this.mcp=await sessionMcp(tools,(tool,args,meta)=>this.callTool(tool,args,meta),!!agent.mcpFromWindows)
    const launchProcess=agent.launchProcess??spawn
    const runtime=exports.createAcpRuntime({
      cwd:agent.cwd,agentProcessEnv:agent.env,
      launchProcess:(command,args,spawnOptions)=>{
        const child=launchProcess(command,args,spawnOptions)
        // ACPX also launches CLI probes with stdin disabled. Their output is plain text.
        if(!child.stdin)return child
        if(agent.program)mapAcpInput(child,message=>this.decorate(message,agent.program,
          agent.nativeInstructions?instructions:undefined,options.summary))
        this.attachProcess(child)
        filterAcpOutput(child,message=>this.discardForeignUpdate(message,id))
        return this.trackProcess(child)
      },
      agentRegistry:exports.createAgentRegistry({overrides:{[this.provider]:agent.argv}}),
      sessionStore:{load:async key=>records.get(key),save:async record=>{records.set(record.acpxRecordId,record)}},
      permissionMode:'deny-all',fs:false,terminal:false,
      mcpServers:this.mcp?[{...this.mcp.definition,name:agent.mcpName??this.mcp.definition.name,
        command:hostRelay??this.mcp.definition.command}]:[],
      elicitationModes:this.permissions?['form']:[],
      onPermissionRequest:(approval,{signal})=>this.authorizePermission(approval,signal),
      onAcpMessage:(direction,message)=>{if(direction==='inbound')this.observe(message)},
    })
    this.meter=new UsageMeter()
    this.runtime=runtime
    try{
      const appendPrompt=this.provider==='antigravity'&&!id&&instructions
      this.handle=await runtime.ensureSession({
        agent:this.provider,mode:'persistent',sessionKey:id??randomUUID(),
        ...(appendPrompt?{sessionOptions:{systemPrompt:{append:instructions}}}:{}),
        ...(id?{resumeSessionId:id}:{}),
      })
      options.signal?.throwIfAborted()
      const status=await runtime.getStatus?.({handle:this.handle})
      const thread=status?.backendSessionId
      if(!thread||id&&thread!==id)throw appError('agentAcpInvalidConversation',this.provider)
      this.thread=thread
      this.program=agent.program
      this.config=hasRecords(status.details?.configOptions)
      this.steering=(await runtime.getCapabilities?.({handle:this.handle}))?.steer===true
      this.instructions=agent.nativeInstructions||appendPrompt?'':instructions
      const buffered=this.bufferedCatalog.get(thread)
      this.bufferedCatalog.clear()
      if(buffered)this.setCommands(buffered)
      if(options.model)await this.setModel(options.model)
      if(options.effort)await this.setEffort(options.effort)
      this.openedModel=this.selection((await runtime.getStatus?.({handle:this.handle}))?.models?.currentModelId)
      return thread
    }catch(error){
      await this.close()
      throw error
    }
  }

  private live(){
    if(!this.runtime||!this.handle||!this.thread)throw appError('agentAcpSessionUnavailable',this.provider)
    return {runtime:this.runtime,handle:this.handle}
  }

  private decorate(message:Data,program?:AgentProgram,instructions?:string,summary=false){
    if(!isRecord(message.params))return
    const params=message.params
    // Request replay for handoff receipts even when the server advertises fast resume.
    if(this.provider==='antigravity'&&message.method==='session/resume')message.method='session/load'
    if(program&&['session/new','session/load','session/resume'].includes(String(message.method))){
      params.cwd=program.cwd
      if(instructions)params._meta={...(isRecord(params._meta)?params._meta:{}),
        systemPrompt:summary?instructions:{type:'preset',preset:'claude_code',append:instructions}}
    }
    const turn=this.active
    if(message.method==='session/prompt'&&params.sessionId===this.thread&&Array.isArray(params.prompt)&&turn?.leadingContext){
      params.prompt.unshift({type:'text',text:turn.leadingContext,annotations:{audience:['assistant']}})
      turn.leadingContext=undefined
    }
  }

  private trackProcess(child:ChildProcess){
    const exited=new Promise<void>(resolve=>{
      child.once('exit',()=>resolve())
      child.once('close',()=>resolve())
    })
    this.processes.add(exited)
    void exited.then(()=>this.processes.delete(exited))
    return child
  }

  private discardForeignUpdate(message:Data,resumeId?:string){
    const thread=this.thread||resumeId
    if(!thread||message.method!=='session/update'||'id' in message||!isRecord(message.params))return false
    const {sessionId,update}=message.params
    if(sessionId===thread)return false
    if(typeof sessionId==='string'&&isRecord(update))this.observeForeignSessionUpdate(sessionId,update)
    return true
  }

  private observe(message:AcpJsonRpcMessage){
    if(this.active&&'result' in message&&isRecord(message.result)&&typeof message.result.stopReason==='string'){
      const usage=promptUsage(message.result.usage,this.openedModel?.model)
      if(usage)this.active.usage={...this.active.usage,...usage}
    }
    if(!('method' in message)||message.method!=='session/update'||!isRecord(message.params))return
    const {sessionId,update}=message.params
    if(typeof sessionId!=='string'||!isRecord(update))return
    if(update.sessionUpdate==='available_commands_update'){
      const commands=hasRecords(update.availableCommands).flatMap(command=>{
        const name=typeof command.name==='string'?command.name.replace(/^\//,''):''
        return isNativeCommandName(name)?[{name,description:String(command.description??''),
          argumentHint:isRecord(command.input)?String(command.input.hint??''):''}]:[]
      })
      if(!this.thread)this.bufferedCatalog.set(sessionId,commands)
      else if(sessionId===this.thread)this.setCommands(commands)
    }
    if(sessionId===this.thread&&update.sessionUpdate==='config_option_update')
      this.config=hasRecords(update.configOptions)
    this.observeSessionUpdate(sessionId,update)
  }

  private setCommands(commands:NativeCommand[]){
    this.catalog=commands
    this.commandUpdate=true
    this.emit({kind:'commandsChanged',threadId:this.thread})
  }

  protected readonly supportsCommandImages:boolean=true
  async refreshCommands(){}
  async commands(_includeSkills=false){
    if(this.commandUpdate)return this.catalog
    const {runtime,handle}=this.live()
    const status=await runtime.getStatus?.({handle})
    if(this.commandUpdate)return this.catalog
    return (status?.availableCommands??[]).flatMap(command=>{
      const name=command.name.replace(/^\//,'')
      return isNativeCommandName(name)?[{name,description:command.description??'',argumentHint:''}]:[]
    })
  }

  get nativeCommands(): NativeCommands {
    return {
      list: includeSkills => this.commands(includeSkills),
      refresh: () => this.refreshCommands(),
      supportsImages: this.supportsCommandImages,
      execute: (thread,content) => this.executeCommand(thread,content),
    }
  }

  async runCommand(thread:string,content:Content){
    const text=content.text.trimStart()
    const name=providerCommandName(text)
    if(!(await this.commands()).some(command=>command.name===name))throw appError('agentNativeCommandUnavailable')
    return this.executeCommand(thread,content)
  }

  protected async executeCommand(thread:string,content:Content){
    if(!this.supportsCommandImages && content.images?.length)throw appError('agentNativeCommandImagesUnavailable')
    const text=content.text.trimStart()
    // Native ACP commands are identified from the first prompt block, so leave the command literal.
    return this.deliver(thread,{...content,text,turnInstructions:undefined},true)
  }

  async send(thread:string,content:Content,options?:{priority?:'now';composed?:boolean}){
    if(!this.active)return this.deliver(thread,content,options?.composed===true)
    this.checkTurn()
    const {runtime,handle}=this.live()
    if(thread!==this.thread||options?.priority!=='now'||!this.steering||!runtime.steerTurn)
      throw appError('turnInProgress')
    const active=this.active
    await runtime.steerTurn({handle,text:providerMessageText(content),attachments:content.images,requestId:randomUUID()})
    return active.id
  }

  async sendReviewed(thread:string,text:string,turnInstructions?:string){
    let acknowledge!:(accepted:boolean)=>void
    const acknowledged=new Promise<boolean>(resolve=>{acknowledge=resolve})
    const id=await this.deliver(thread,{text,turnInstructions},true,acknowledge)
    if(!await acknowledged)throw appError('agentDisconnected',this.provider)
    return id
  }

  protected checkTurn(){}

  private async deliver(thread:string,content:Content,composed:boolean,acknowledge?:Turn['acknowledge']){
    this.checkTurn()
    const {runtime,handle}=this.live()
    if(thread!==this.thread||this.active)throw appError('agentAcpSessionUnavailable',this.provider)
    const id=randomUUID(),at=Date.now(),message=providerMessageText(content)
    const context=[...(composed?[]:[this.instructions,this.note]),content.turnInstructions].filter(Boolean).join('\n\n')
    const text=this.program?message:[context,message].filter(Boolean).join('\n\n')
    const permissions=this.permissions
    const request=runtime.startTurn({handle,text,attachments:content.images,mode:'prompt',requestId:id,...permissions&&{
      onPermissionRequest:(approval,{signal})=>this.active?.id===id&&approval.sessionId===thread
        ? this.authorizePermission(approval,signal) : Promise.resolve({outcome:'cancel'}),
      onElicitation:(form,{signal})=>this.active?.id===id&&'sessionId' in form&&form.sessionId===thread
        ? askAcpx(permissions,id,form,signal) : Promise.resolve({action:'cancel'}),
    }})
    const turn:Turn={id,at,request,texts:new Map(),tools:new Map(),acknowledge,leadingContext:this.program?context:undefined}
    this.active=turn
    try{await request.promptStarted}
    catch(error){
      if(this.active===turn)this.active=undefined
      throw error
    }
    if(!composed)this.instructions=this.note=''
    this.hasPrompted=true
    this.emit({kind:'started',threadId:thread,turnId:id,at})
    void this.consume(thread,turn,message)
    return id
  }

  private async consume(thread:string,turn:Turn,message:string){
    let status:'failed'|'completed'|'interrupted'='failed',error:string|undefined
    try{
      for await(const event of turn.request.events)
        if(this.active===turn)this.publish(thread,turn,event)
      const result=await turn.request.result
      status=result.status==='cancelled'?'interrupted':result.status
      if(result.status==='failed')error=result.error.message
    }catch(failure){error=failure instanceof Error?failure.message:String(failure)}
    if(this.active!==turn)return
    turn.acknowledge?.(status==='completed')
    this.finishCallbacks(turn.id)
    const at=Date.now()
    for(const item of turn.texts.values())
      this.emit({kind:'item',threadId:thread,turnId:turn.id,item:item.kind==='text'?{...item,streaming:false}:{...item,endedAt:at}})
    for(const item of turn.tools.values())if(item.state==='running')
      this.emit({kind:'item',threadId:thread,turnId:turn.id,item:{...item,state:status==='interrupted'?'interrupted':'unfinished'}})
    if(status==='completed'){
      this.past.push({id:turn.id,status,items:[{type:'userMessage',content:[{type:'text',text:message}]}]})
    }
    this.active=undefined
    const costUsd=this.meter.finish(turn.amountUsd)
    if(costUsd!==undefined)turn.usage={...turn.usage,costUsd}
    else if(turn.usage?.costUsd!==undefined)turn.usage.apiEstimate=true
    this.emit({kind:'completed',threadId:thread,turnId:turn.id,status,at,durationMs:at-turn.at,text:error,
      usage:turn.usage,contextWindow:turn.contextWindow})
  }

  private publish(threadId:string,turn:Turn,event:AcpRuntimeEvent){
    const at=Date.now(),turnId=turn.id
    if(event.type==='text_delta'||event.type==='tool_call')turn.acknowledge?.(true)
    if(event.type==='text_delta'&&event.tag!=='user_message_chunk'){
      const key=`${event.stream??'output'}:${event.messageId??''}`
      const previous=turn.texts.get(key),text=(previous?.text??'')+event.text,itemId=`${turnId}:${key}`
      const item=event.stream==='thought'?
        {itemId,kind:'thinking' as const,text,startedAt:previous?.at??at,at:previous?.at??at}:
        {itemId,kind:'text' as const,text,streaming:true,at:previous?.at??at}
      turn.texts.set(key,item)
      this.emit({kind:'item',threadId,turnId,item})
    }
    if(event.type==='tool_call'&&event.toolCallId){
      const itemId=this.toolItemId(turnId,event.toolCallId),previous=turn.tools.get(itemId)
      const result=event.content?.flatMap(part=>part.type==='content'&&part.content.type==='text'?[part.content.text]:[]).join('\n')
      const output=result || (typeof event.rawOutput==='string'?event.rawOutput:previous?.output)
      const item={
        itemId,kind:'tool' as const,name:previous?.name??toolNames[event.kind??'']??event.title??event.text,
        input:event.rawInput??previous?.input??{},state:toolStates[event.status??'']??previous?.state??'running' as const,
        ...(output!==undefined&&{output:output.slice(0,outputHead)}), at:previous?.at??at,
      }
      turn.tools.set(itemId,item)
      this.emit({kind:'item',threadId,turnId,item,...(output!==undefined&&{output})})
    }
    if(event.type==='status'&&event.compaction?.status==='completed')
      this.emit({kind:'compacted',threadId,turnId})
    if(event.type==='status'&&event.tag==='usage_update'){
      if(event.cost?.currency?.toUpperCase()==='USD'&&typeof event.cost.amount==='number')
        turn.amountUsd=event.cost.amount
      if(typeof event.size==='number')turn.contextWindow=event.size
      const usage=promptUsage(event.breakdown,this.openedModel?.model)
      turn.usage={...turn.usage,...usage,...event.used!==undefined&&{contextTokens:event.used}}
    }
  }

  async models():Promise<ChatModel[]>{
    const status=await this.readStatus()
    const efforts=this.efforts()
    return (status?.models?.availableModels??status?.models?.availableModelIds.map(modelId=>({modelId,name:modelId}))??[])
      .map(model=>({value:model.modelId,displayName:model.name,description:'',
        ...(model.modelId===status?.models?.currentModelId&&{efforts})}))
  }
  private async readStatus(){
    const {runtime,handle}=this.live()
    const status=await runtime.getStatus?.({handle})
    if(status?.details?.configOptions!==undefined)this.config=hasRecords(status.details.configOptions)
    return status
  }
  private effortControl(){
    return this.config.find(item=>item.category==='thought_level'||item.id==='reasoning_effort')
  }
  private efforts(){
    return hasRecords(this.effortControl()?.options).flatMap(item=>Array.isArray(item.options)?hasRecords(item.options):[item])
      .map(item=>item.value).filter(isEffortLevel)
  }
  private selection(model?:string){
    const effort=this.effortControl()?.currentValue
    return model?{model,...(isEffortLevel(effort)&&{effort})}:undefined
  }
  async setModel(model?:string){
    const {runtime,handle}=this.live()
    if(model&&model!=='default')await runtime.setModel?.({handle,model})
    this.openedModel=this.selection((await this.readStatus())?.models?.currentModelId)
  }
  async setEffort(effort?:EffortLevel){
    const {runtime,handle}=this.live()
    const control=this.effortControl()
    if(effort&&effort!=='default'&&typeof control?.id==='string')
      await runtime.setConfigOption?.({handle,key:control.id,value:effort})
    this.openedModel=this.selection((await this.readStatus())?.models?.currentModelId)
  }
  async history(thread:string){
    if(thread!==this.thread)throw appError('agentAcpInvalidConversation',this.provider)
    return this.past
  }
  protected userHistory(messages:readonly {id:string;text:string}[]):Data[]{
    return messages.map(message=>{
      const {id,text}=message
      return {id,status:'completed',items:[{type:'userMessage',content:[{type:'text',text}]}]}
    })
  }
  async findHandoffReceipt(thread:string,marker:string){
    const matches=(await this.history(thread)).filter(turn=>turn.status==='completed'&&
      Array.isArray(turn.items)&&turn.items.some(item=>isRecord(item)&&item.type==='userMessage'&&
        hasRecords(item.content).some(part=>typeof part.text==='string'&&part.text.startsWith(marker))))
    return matches.length===1&&typeof matches[0].id==='string'?matches[0].id:undefined
  }
  async interrupt(){await this.active?.request.cancel()}
  setAccess(mode:AccessMode,mediated:boolean,note:string){
    if(this.permissions)Object.assign(this.permissions,{mode,mediated})
    this.note=note
  }
  protected managedToolOwner(_meta:Data):{callId:string;turnId?:string}|undefined{
    const turnId=this.activeTurnId
    if(turnId)return {callId:randomUUID(),turnId}
  }

  private async callTool(tool:string,args:Data,meta:Data){
    const owner=this.managedToolOwner(meta)
    if(!owner||!this.thread)return {text:appError('agentAcpSessionUnavailable',this.provider).message,success:false}
    return new Promise<{text:string;success:boolean}>(resolve=>{
      const requestId=randomUUID()
      this.callbacks.set(requestId,{turnId:owner.turnId,resolve})
      this.emit({kind:'tool',threadId:this.thread,...owner,requestId,tool,args})
    })
  }
  toolResult(id:number|string,text:string,success:boolean){
    this.callbacks.get(String(id))?.resolve({text,success})
    this.callbacks.delete(String(id))
  }
  private finishCallbacks(turnId?:string){
    for(const [id,callback] of this.callbacks)
      if(turnId===undefined||callback.turnId===turnId)
        this.toolResult(id,appError('agentAcpSessionUnavailable',this.provider).message,false)
  }
  close(){
    if(this.closing)return this.closing
    this.active?.acknowledge?.(false)
    this.active=undefined
    this.finishCallbacks()
    this.mcp?.close()
    this.mcp=undefined
    this.handle=undefined
    const runtime=this.runtime
    this.runtime=undefined
    this.closing=(async()=>{
      await runtime?.shutdown?.()
      await Promise.all(this.processes)
    })()
    return this.closing
  }
}

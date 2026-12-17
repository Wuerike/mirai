import { appError,isRecord,type AccessMode,type Data } from '@mirai/contracts'
import type { AcpPermissionRequest } from 'acpx/runtime'
import { randomUUID } from 'node:crypto'
import { AcpxConversation } from './acpx'
import { acpxAdapter } from './acpxAdapter'
import { AcpxMetadata } from './acpxMetadata'
import { claudeHandoffReceipt,claudeSessionId,claudeTranscriptLocation,getClaudeSession,getClaudeSessionAt } from './claudeHistory'
import { claudeNativePlan,claudeNativeHistory,questionsOf } from './claude'
import type { SessionViewOrigin } from '../sessions/sessionViewState'
import { isGlobalSessionTool } from '../sessions/permissions'
import { resolveAgentProgram,type AgentProgram } from './program'
import { accessUnchanged,currentAccess,type OpenOptions,type Permissions,type ProviderEvent,type SessionTerminalContext } from './provider'
import { outputHead,type ChatItem,type ChatTask,type ToolState } from './translate'

type Task = { task:ChatTask; items:Map<string,ChatItem>; toolIds:Set<string> }
const toolStates:Record<string,ToolState>={pending:'running',in_progress:'running',completed:'completed',failed:'failed'}

export class ClaudeAcpx extends AcpxConversation {
  private readonly metadata:AcpxMetadata
  private readonly nativeSession:{program?:AgentProgram;empty?:string}
  private knownTools=new Set<string>()
  private tasks=new Map<string,Task>()
  private questions=new Map<string,AbortController>()
  private hadConversation=false

  constructor(cwd:string,emit:(event:ProviderEvent)=>void,permissions:Permissions,
    private source=(path:string)=>resolveAgentProgram('claude',path),adapter=acpxAdapter){
    const metadata=new AcpxMetadata()
    const nativeSession:{program?:AgentProgram;empty?:string}={}
    let childMessage:((message:Data)=>boolean)|undefined
    super(cwd,'claude',emit,async(options)=>{
      const program=nativeSession.program??await source(cwd)
      options.signal?.throwIfAborted()
      const shim=!program.distribution&&program.command===process.execPath&&program.prefix.length>0
      const launched=await adapter(program,'claude-acp.mjs',{
        CLAUDE_CODE_EXECUTABLE:shim?process.execPath:program.binary,
        MIRAI_CLAUDE_SUMMARY:options.summary?'1':'0',
        ...(nativeSession.empty&&{MIRAI_CLAUDE_EMPTY_SESSION:nativeSession.empty}),
        ...(shim&&{MIRAI_CLAUDE_LAUNCHER:JSON.stringify([program.command,...program.prefix])}),
      })
      const launch=launched.launchProcess
      return {...launched,nativeInstructions:true,launchProcess:launch&&((...args)=>metadata.attach(launch(...args),childMessage))}
    },permissions)
    this.metadata=metadata
    this.nativeSession=nativeSession
    childMessage=message=>{
      const params=message.params
      if(!this.thread||message.method!=='session/update'||!isRecord(params)||
        typeof params.sessionId!=='string'||params.sessionId===this.thread||!isRecord(params.update))return false
      const child=this.tasks.get(params.sessionId)
      if(child?.task.state==='running')this.childUpdate(child,params.update)
      return true
    }
  }

  override async open(id?:string,tools:Data[]=[],instructions='',options:OpenOptions={}){
    if(id&&!claudeSessionId.test(id))throw appError('claudeConversationUnavailableForResume')
    const program=this.nativeSession.program??await this.source(this.cwd)
    this.nativeSession.program=program
    let rejected=false
    const history=id?await this.transcript(program,id,()=>{rejected=true}):undefined
    if(id&&!history&&options.strictResume!==false&&(rejected||this.nativeSession.empty!==id))
      throw appError(rejected?'claudeTranscriptRejected':'claudeConversationUnavailableForResume')
    this.nativeSession.empty=history?undefined:id
    this.hadConversation=!!history
    this.knownTools=new Set(tools.map(tool=>'mcp__mirai__'+String(tool.name)))
    const thread=await super.open(id,tools,instructions,options)
    if(options.summary)return thread
    try{await this.setNativeMode(this.access().mode==='full-access'?'bypassPermissions':'default')}
    catch(error){await this.close();throw error}
    return thread
  }

  private async transcript(program:AgentProgram,id:string,onRejected?:()=>void){
    return program.fromWindows?getClaudeSession(this.cwd,id,program.env,onRejected)
      :getClaudeSessionAt(await claudeTranscriptLocation(program),id,onRejected)
  }

  async prepareTerminal(context:SessionTerminalContext){
    const program=this.program
    if(!program||context.threadId!==this.thread)throw appError('agentTerminalOriginUnavailable')
    return claudeNativePlan(program,this.cwd,context,this.hadConversation||this.hasPrompted)
  }

  async readTerminalHistory(origin:SessionViewOrigin){
    const program=await this.source(this.cwd)
    const {history,exists}=await claudeNativeHistory(program,this.cwd,origin)
    this.nativeSession.program=program
    this.nativeSession.empty=exists?undefined:origin.threadId
    return history
  }

  override async history(thread:string):Promise<Data[]>{
    const program=this.program
    if(thread!==this.thread||!program)throw appError('invalidClaudeConversation')
    let rejected=false
    const saved=await this.transcript(program,thread,()=>{rejected=true})
    if(rejected&&this.hasPrompted)throw appError('claudeTranscriptRejected')
    const messages=saved?.messages.filter(row=>row.type==='user'&&!row.parent_tool_use_id&&!row.isMeta)??[]
    return messages.map(row=>{
      const {content}=row.message
      return {id:row.uuid,status:'completed',items:[{type:'userMessage',
        content:typeof content==='string'?[{type:'text',text:content}]:content}]}
    })
  }

  override async findHandoffReceipt(thread:string,marker:string){
    const program=this.program
    if(thread===this.thread&&program)
      return claudeHandoffReceipt(this.cwd,thread,marker,undefined,await claudeTranscriptLocation(program))
  }

  override async commands(){return (await super.commands()).filter(command=>command.name!=='clear')}
  async refreshCommands(){await this.metadata.refreshCommands(this.thread)}
  terminalCommands(){return this.nativeCommands().filter(command=>command.name==='clear')}

  override async setAccess(mode:AccessMode,mediated:boolean,note:string){
    await this.setNativeMode(mode==='full-access'?'bypassPermissions':'default')
    super.setAccess(mode,mediated,note)
  }

  protected override toolItemId(_turnId:string,toolId:string){return toolId}

  protected override managedToolOwner(meta:Data){
    const callId=meta['claudecode/toolUseId']
    const turnId=this.activeTurnId
    if(typeof callId==='string'){
      if([...this.tasks.values()].some(child=>child.task.state==='running'&&
        (child.toolIds.has(callId)||child.items.has(callId))))return {callId}
      if(turnId)return {callId,turnId}
    }
    return super.managedToolOwner(meta)
  }

  protected override async authorizePermission(approval:AcpPermissionRequest,signal:AbortSignal){
    const tool=approval.raw.toolCall
    const name=tool.name??tool.title
    const args=tool.rawInput
    const meta=tool._meta
    const id=isRecord(meta)&&typeof meta.miraiAgentId==='string'?meta.miraiAgentId:undefined
    const permissions=this.permissions
    if(!permissions||typeof name!=='string'||!isRecord(args)||approval.sessionId!==this.thread||isGlobalSessionTool(name))
      return {outcome:'reject_once' as const}
    const turnId=this.activeTurnId
    const child=id?this.tasks.get(id):undefined
    if(id?child?.task.state!=='running':!turnId)return {outcome:'reject_once' as const}
    if(this.knownTools.has(name)){
      child?.toolIds.add(tool.toolCallId)
      return {outcome:'allow_once' as const}
    }
    if(name==='ToolSearch')return {outcome:'allow_once' as const}
    const access=name==='Bash'||name==='PowerShell'?'terminal':(['Read','Glob','Grep'].includes(name)?'read':undefined)
    const before=currentAccess(permissions)
    const answer=await permissions.ask(id?undefined:turnId,{kind:'approval',tool:name,input:args,signal,
      ...(id&&{agentId:id}),...(access&&{access}),...(name==='ExitPlanMode'&&{grantable:false})})
    if(signal.aborted)return {outcome:'cancel' as const}
    const allowed=(answer.decision==='allow'||answer.decision==='allowSession')&&accessUnchanged(before,currentAccess(permissions))
    return {outcome:allowed?'allow_once' as const:'reject_once' as const}
  }

  protected override observeSessionUpdate(sessionId:string,update:Data){
    if(!this.thread)return
    const meta=isRecord(update._meta)?update._meta:{}
    if(sessionId===this.thread){
      if(isRecord(meta.miraiTask))this.updateTask(meta.miraiTask)
      if(isRecord(meta.miraiQuestion))void this.question(meta.miraiQuestion)
      if(typeof meta.miraiQuestionCancel==='string')this.questions.get(meta.miraiQuestionCancel)?.abort()
    }
  }

  private updateTask(data:Data){
    const {taskId,toolUseId,description,background,state,summary,subagentType}=data
    if(typeof taskId!=='string'||typeof state!=='string'||
      !['running','completed','failed','stopped'].includes(state))return
    const previous=this.tasks.get(taskId)
    if(!previous&&state!=='running')return
    const parent=typeof toolUseId==='string'?toolUseId:previous?.task.toolUseId
    const at=Date.now()
    const finished=state!=='running'
    const task:ChatTask={taskId,toolUseId:parent,
      description:typeof description==='string'?description:previous?.task.description??'',
      background:typeof background==='boolean'?background:previous?.task.background??false,
      state:state as ChatTask['state'],startedAt:previous?.task.startedAt??at,at,
      ...(finished&&{endedAt:previous?.task.endedAt??at}),
      subagentType:typeof subagentType==='string'?subagentType:previous?.task.subagentType,
      summary:typeof summary==='string'?summary:previous?.task.summary}
    const items=previous?.items??new Map<string,ChatItem>()
    if(finished)for(const item of items.values()){
      if(item.kind==='text'&&item.streaming)this.publishChild({...item,streaming:false})
      if(item.kind==='thinking'&&!item.endedAt)this.publishChild({...item,endedAt:at})
      if(item.kind==='tool'&&item.state==='running')this.publishChild({...item,state:'unfinished'})
    }
    this.tasks.set(taskId,{task,items:finished?new Map():items,toolIds:finished?new Set():previous?.toolIds??new Set()})
    this.emit({kind:'task',threadId:this.thread,task})
  }

  private publishChild(item:ChatItem,output?:string){
    this.emit({kind:'item',threadId:this.thread,item,...(output!==undefined&&{output})})
  }

  private childUpdate(child:Task,update:Data){
    const kind=update.sessionUpdate
    const at=Date.now(),parentId=child.task.toolUseId
    const content=update.content,thought=kind==='agent_thought_chunk'
    if((kind==='agent_message_chunk'||thought)&&isRecord(content)&&typeof content.text==='string'){
      const key=thought?'thinking':'text'
      const itemId=child.items.get(key)?.itemId??randomUUID()
      const previous=child.items.get(key)
      const text=(previous&&(previous.kind==='text'||previous.kind==='thinking')?previous.text:'')+content.text
      const item:ChatItem=thought?{kind:'thinking',itemId,parentId,text,at:previous?.at??at,startedAt:previous?.at??at}:
        {kind:'text',itemId,parentId,text,streaming:true,at:previous?.at??at}
      child.items.set(key,item)
      this.publishChild(item)
    }
    if((kind==='tool_call'||kind==='tool_call_update')&&typeof update.toolCallId==='string'){
      const itemId=update.toolCallId
      const previous=child.items.get(itemId)
      const prior=previous?.kind==='tool'?previous:undefined
      const output=Array.isArray(content)?content.flatMap(part=>isRecord(part)&&isRecord(part.content)&&
        typeof part.content.text==='string'?[part.content.text]:[]).join('\n'):prior?.output
      const item:ChatItem={kind:'tool',itemId,parentId,name:String(update.name??update.title??prior?.name??'Tool'),
        at:previous?.at??at,input:update.rawInput??prior?.input??{},state:toolStates[String(update.status)]??prior?.state??'running',
        ...(output!==undefined&&{output:output.slice(0,outputHead)})}
      child.items.set(itemId,item)
      this.publishChild(item,output)
    }
  }

  private async question(data:Data){
    const {id,questions,agentId}=data
    if(typeof id!=='string'||this.questions.has(id))return
    const permissions=this.permissions
    const turnId=this.activeTurnId
    const child=typeof agentId==='string'?this.tasks.get(agentId):undefined
    const controller=new AbortController()
    this.questions.set(id,controller)
    try{
      const pending=questionsOf({questions})
      const answer=permissions&&pending.length&&(typeof agentId==='string'?child?.task.state==='running':turnId)?
        await permissions.ask(child?undefined:turnId,{kind:'question',tool:'AskUserQuestion',input:{questions},
          questions:pending,signal:controller.signal,...(child&&{agentId:child.task.taskId})}):undefined
      await this.metadata.answerQuestion(id,!controller.signal.aborted&&answer?.decision==='answer'?answer.answers:undefined)
    }catch{}finally{this.questions.delete(id)}
  }

  override close(){
    for(const pending of this.questions.values())pending.abort()
    return super.close()
  }
}

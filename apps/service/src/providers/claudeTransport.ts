import { appError, isRecord, type AccessMode, type Data } from '@mirai/contracts'
import type { ChildProcessWithoutNullStreams } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { createInterface } from 'node:readline'
import { globalSessionTools } from '../sessions/permissions'
import { sessionMcp } from './mcp'
import { resolveAgentProgram, startAgentProgram, type AgentProgram } from './program'

interface StartOptions {
  sessionId?:string
  resume?:string
  model?:string
  effort?:string
  instructions?:string
  tools?:Data[]
  summary?:boolean
  accessMode?:AccessMode
  signal?:AbortSignal
}

type ToolReply={text:string;success:boolean}
interface Handler {
  event: (frame:Data)=>void
  control: (request:Data,signal:AbortSignal)=>Promise<Data>
  tool: (name:string,args:Data,meta:Data)=>Promise<ToolReply>
  disconnected: (error:Error)=>void
}

export type ClaudeProgramSource=(cwd:string)=>Promise<AgentProgram>
const installed:ClaudeProgramSource=cwd=>resolveAgentProgram('claude',cwd)
const preToolHook='mirai-pre-tool'
const skillShellHook='mirai-skill-shell'

/** Claude Code print mode's stream-json control channel also carries its turn events. */
class ClaudeStream {
  initialization:Data={}
  private pending=new Map<string,{resolve:(data:Data)=>void;reject:(error:Error)=>void}>()
  private decisions=new Map<string,AbortController>()
  private closed=false
  private readonly exited: Promise<void>
  private closing?: Promise<void>

  constructor(readonly child:ChildProcessWithoutNullStreams,private handlers:Handler,private release:()=>void) {
    this.exited=new Promise(resolve=>child.once('close',()=>resolve()))
    child.stderr.resume()
    child.once('error',error=>this.disconnect(appError('agentUnavailableDetail','Claude Code',error.message)))
    child.stdin.on('error',()=>this.disconnect(appError('claudeProcessDisconnected')))
    child.once('close',()=>this.disconnect(appError('claudeProcessDisconnected')))
    const lines=createInterface({input:child.stdout})
    lines.on('error',()=>this.disconnect(appError('claudeProcessDisconnected')))
    lines.on('line',line=>{
      if(this.closed)return
      try{
        const frame:unknown=JSON.parse(line)
        if(!isRecord(frame))throw appError('agentInvalidReply','Claude Code')
        this.receive(frame)
      }catch{this.disconnect(appError('agentInvalidReply','Claude Code'))}
    })
  }

  private receive(frame:Data) {
    if(frame.type==='control_response'&&isRecord(frame.response)){
      const {response,request_id,subtype}=frame.response
      const task=typeof request_id==='string'?this.pending.get(request_id):undefined
      if(subtype==='success')task?.resolve(isRecord(response)?response:{})
      else task?.reject(appError('claudeControlOperationFailed'))
    }else if(frame.type==='control_request'&&typeof frame.request_id==='string'&&isRecord(frame.request)){
      void this.decide(frame.request_id,frame.request)
    }else if(frame.type==='control_cancel_request'&&typeof frame.request_id==='string'){
      this.decisions.get(frame.request_id)?.abort()
    }else this.handlers.event(frame)
  }

  private async decide(id:string,request:Data) {
    const controller=new AbortController()
    this.decisions.set(id,controller)
    try{
      if(request.subtype!=='can_use_tool'&&(request.subtype!=='hook_callback'||
        (request.callback_id!==preToolHook&&request.callback_id!==skillShellHook)))
        throw appError('claudeControlOperationFailed')
      const response=await this.handlers.control(request,controller.signal)
      if(!controller.signal.aborted&&!this.closed)this.send({type:'control_response',response:{request_id:id,subtype:'success',response}})
    }catch{
      if(!controller.signal.aborted&&!this.closed)this.send({type:'control_response',response:{request_id:id,subtype:'error',error:appError('claudeControlOperationFailed').message}})
    }finally{this.decisions.delete(id)}
  }

  send(frame:Data) {
    if(this.closed)throw appError('claudeConnectionClosed')
    this.child.stdin.write(`${JSON.stringify(frame)}\n`)
  }

  request(subtype:string,data:Data={},timeout=12_000):Promise<Data> {
    const id=randomUUID()
    return new Promise((resolve,reject)=>{
      this.send({type:'control_request',request_id:id,request:{...data,subtype}})
      const done=()=>{clearTimeout(timer);this.pending.delete(id)}
      const timer=setTimeout(()=>{done();reject(appError('claudeControlOperationFailed'))},timeout)
      this.pending.set(id,{resolve:value=>{done();resolve(value)},reject:error=>{done();reject(error)}})
    })
  }

  async setAccessMode(accessMode: AccessMode) {
    const mode = accessMode === 'full-access' ? 'bypassPermissions' : 'default'
    const effective = await this.request('set_permission_mode',{mode})
    if (effective.mode !== mode && !(mode==='default' && effective.mode==='manual'))
      throw appError('claudeDidNotConfirmTheRequestedAccessMode')
  }

  private disconnect(error:Error) {
    if(this.closed)return
    this.close(error)
    this.handlers.disconnected(error)
  }

  close(error:Error=appError('claudeConnectionClosed')) {
    if(this.closed)return
    this.closed=true
    for(const task of this.pending.values())task.reject(error)
    for(const controller of this.decisions.values())controller.abort()
    this.decisions.clear()
    this.child.stdin.end()
    this.child.kill()
    this.release()
  }

  closeAndWait() {
    if (this.closing) return this.closing
    this.close()
    const force=setTimeout(()=>this.child.kill('SIGKILL'),3000)
    force.unref()
    this.closing=this.exited.finally(()=>clearTimeout(force))
    return this.closing
  }
}

export async function openClaudeTransport(cwd:string,options:StartOptions,handlers:Handler,resolveProgram=installed) {
  const program=await resolveProgram(cwd)
  const {signal}=options
  signal?.throwIfAborted()
  const {summary,tools=[],sessionId,resume,model,effort,instructions,accessMode='ask-for-approval'}=options
  const mcp=summary||!tools.length?undefined:await sessionMcp(tools,handlers.tool,program.fromWindows)
  const args=['--print','--verbose','--input-format','stream-json','--output-format','stream-json',
    '--await-initialize','--permission-mode',!summary && accessMode==='full-access' ? 'bypassPermissions' : 'default',
    '--include-partial-messages','--replay-user-messages',
    '--disallowedTools',globalSessionTools.join(','),
    ...sessionId?['--session-id',sessionId]:[],...resume?['--resume',resume]:[],
    ...model?['--model',model]:[],...effort?['--effort',effort]:[]]
  if(summary){
    args.push('--tools','','--strict-mcp-config','--setting-sources','','--settings','{"disableAllHooks":true}',
      '--disable-slash-commands','--no-session-persistence','--permission-prompts','none')
  }else{
    args.push('--setting-sources','user,project,local','--permission-prompt-tool','stdio','--forward-subagent-text','--allow-dangerously-skip-permissions')
    if(mcp){
      const {command,args:relayArgs}=mcp.definition
      args.push('--mcp-config',JSON.stringify({mcpServers:{mirai:{command,args:relayArgs}}}))
    }
  }
  const env={...program.env,CLAUDE_CODE_ENTRYPOINT:'sdk-ts',CLAUDE_CODE_ENABLE_SDK_FILE_CHECKPOINTING:'false'}
  const stream=new ClaudeStream(startAgentProgram(program,args,env),handlers,()=>mcp?.close())
  const abort=()=>stream.close()
  signal?.addEventListener('abort',abort,{once:true})
  try{
    signal?.throwIfAborted()
    stream.initialization=await stream.request('initialize',summary
      ? {systemPrompt:instructions===undefined?undefined:[instructions]}
      : {appendSystemPrompt:instructions,systemPromptSnapshot:false,forwardSubagentText:true,
        hooks:{PreToolUse:[{hookCallbackIds:[preToolHook],timeout:600,onFailure:'block'}],
          PreSkillShellCommand:[{hookCallbackIds:[skillShellHook],timeout:600,onFailure:'block'}]}})
    if(!summary){
      if(stream.initialization.hooks_applied!==true||stream.initialization.hook_on_failure_supported!==true)
        throw appError('claudeDidNotConfirmTheRequestedAccessMode')
      await stream.setAccessMode(accessMode)
    }
    return stream
  }catch(error){
    stream.close()
    throw error
  }finally{
    signal?.removeEventListener('abort',abort)
  }
}

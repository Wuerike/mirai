import {appError,isEffortLevel,isRecord,type ChatModel,type Data} from '@mirai/contracts'
import { constants } from 'node:fs'
import { lstat,open,realpath } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join,resolve } from 'node:path'
import { createInterface } from 'node:readline'
import type { NativeViewHistory } from '../sessions/importNativeHistory'
import { globalSessionTools } from '../sessions/permissions'
import type { SessionViewOrigin } from '../sessions/sessionViewState'
import { AcpConversation,type AcpLaunch } from './acp'
import { AcpxConversation, type AcpxLaunch } from './acpx'
import { acpxProgram } from './acpxProgram'
import { matchingNativeDirectory,resolveAgentProgram,runAgentProgram,startAgentProgram,type AgentProgram } from './program'
import { currentAccess,type Content,type OpenOptions,type Permissions,type ProviderEvent,type SessionTerminalContext } from './provider'
import {LineRpc} from './rpc'

const copilotSessionId=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i
const copilotProgram=(cwd:string)=>resolveAgentProgram('copilot',cwd)

async function copilotProfile(program:AgentProgram) {
  if(program.fromWindows)throw appError('agentTerminalOriginUnavailable')
  if(program.distribution){
    const guest={...program,prefix:program.prefix.slice(0,-1)}
    const home=await runAgentProgram(guest,['sh','-c','printf "%s" "${COPILOT_HOME:-$HOME/.copilot}"'])
    if(!/^\/(?:[^\r\n\\]+\/)*[^\r\n\\]+$/.test(home)||home.split('/').some(part=>part==='..'))
      throw appError('agentTerminalOriginUnavailable')
    return realpath('\\\\wsl.localhost\\'+program.distribution+home.replaceAll('/','\\'))
  }
  const {env}=program
  return realpath(env.COPILOT_HOME?resolve(program.cwd,env.COPILOT_HOME):
    join((process.platform==='win32'?env.USERPROFILE:env.HOME)||homedir(),'.copilot'))
}

type CopilotMessage=NativeViewHistory['messages'][number]
async function readCopilotTerminal(cwd:string,profile:string,id:string) {
  if(!copilotSessionId.test(id))throw appError('agentTerminalOriginUnavailable')
  const missing=(error:NodeJS.ErrnoException)=>{
    if(error.code==='ENOENT')return undefined
    throw appError('nativeHistoryUnverified')
  }
  const state=join(profile,'session-state')
  const folder=join(state,id)
  for(const path of [state,folder]){
    const dir=await lstat(path).catch(missing)
    if(!dir)return undefined
    if(!dir.isDirectory()||!matchingNativeDirectory(path,await realpath(path).catch(missing)))
      throw appError('nativeHistoryUnverified')
  }
  const source=join(folder,'events.jsonl')
  const named=await lstat(source).catch(missing)
  if(!named)return undefined
  if(!named.isFile()||named.nlink!==1||!named.size||!matchingNativeDirectory(source,await realpath(source).catch(missing)))
    throw appError('nativeHistoryUnverified')
  const file=await open(source,constants.O_RDONLY|(process.platform==='win32'?0:constants.O_NOFOLLOW|constants.O_NONBLOCK))
  try{
    const info=await file.stat()
    if(!info.isFile()||info.nlink!==1||info.dev!==named.dev||info.ino!==named.ino||info.size!==named.size)
      throw appError('nativeHistoryUnverified')
    const stream=file.createReadStream({autoClose:false,end:info.size-1})
    const lines=createInterface({input:stream,crlfDelay:Infinity})
    const messages:CopilotMessage[]=[]
    const provisional=new Map<string,CopilotMessage>()
    let started=false
    try{
      for await(const line of lines){
        if(!line.trim())continue
        let row:unknown
        try{row=JSON.parse(line)}catch{throw appError('nativeHistoryUnverified')}
        if(!isRecord(row)||!isRecord(row.data))throw appError('nativeHistoryUnverified')
        const {data,type}=row
        if(data.sessionId!==undefined&&data.sessionId!==id)throw appError('agentTerminalOriginUnavailable')
        if(type==='session.start'||type==='session.resume'){
          if(type==='session.start'&&(started||data.sessionId!==id)||
            !isRecord(data.context)||!matchingNativeDirectory(cwd,data.context.cwd))throw appError('agentTerminalOriginUnavailable')
          if(type==='session.start')started=true
          provisional.clear()
        }
        if(!started)throw appError('nativeHistoryUnverified')
        if(row.agentId||data.agentId||data.parentToolCallId)continue
        const turn=typeof data.turnId==='string'?data.turnId:undefined
        if(turn&&type==='assistant.turn_start')provisional.delete(turn)
        if(turn&&type==='assistant.turn_end'){
          const final=provisional.get(turn)
          if(final&&data.status!=='cancelled'&&data.status!=='failed')messages.push(final)
          provisional.delete(turn)
        }
        if(type!=='user.message'&&type!=='assistant.message')continue
        if(typeof row.id!=='string'||!row.id||typeof data.content!=='string')throw appError('nativeHistoryUnverified')
        const timestamp=typeof row.timestamp==='string'?Date.parse(row.timestamp):0
        const message:CopilotMessage={id:row.id,role:type==='user.message'?'user':'assistant',
          text:data.content,at:Number.isFinite(timestamp)?timestamp:0}
        if(!message.text.trim())continue
        if(message.role==='user')messages.push(message)
        else if(turn&&Array.isArray(data.toolRequests)&&!data.toolRequests.length)provisional.set(turn,message)
      }
    }finally{lines.close();stream.destroy()}
    if(!started)throw appError('nativeHistoryUnverified')
    return messages
  }finally{await file.close()}
}

export function copilotHeadless(program:Awaited<ReturnType<typeof resolveAgentProgram>>){
  const child=startAgentProgram(program,['--headless','--stdio','--no-auto-update','--disable-client-telemetry'])
  return new LineRpc(child,'Copilot',async()=>{throw appError('agentAcpOperationUnavailable','Copilot')},()=>{},true,'length')
}

export async function readCopilotCatalog(cwd:string,signal:AbortSignal,resolve=resolveAgentProgram):Promise<ChatModel[]>{
  const program=await resolve('copilot',cwd)
  signal.throwIfAborted()
  const rpc=copilotHeadless(program)
  const stop=()=>rpc.close()
  signal.addEventListener('abort',stop,{once:true})
  try{
    const ping=await rpc.request('ping',{},5000)
    if(ping.protocolVersion!==4)throw appError('agentAcpIncompatible','Copilot')
    const {models}=await rpc.request('models.list',{},25_000)
    if(!Array.isArray(models))throw appError('agentInvalidReply','Copilot')
    return models.flatMap(row=>{
      if(!isRecord(row)||typeof row.id!=='string'||typeof row.name!=='string')throw appError('agentInvalidReply','Copilot')
      if(isRecord(row.policy)&&(row.policy.state==='disabled'||row.policy.state==='unconfigured'))return []
      const supports=isRecord(row.capabilities)&&isRecord(row.capabilities.supports)?row.capabilities.supports:undefined
      const efforts=Array.isArray(row.supportedReasoningEfforts)?row.supportedReasoningEfforts.filter(isEffortLevel):
        supports?.reasoningEffort===false?[]:undefined
      const defaultEffort=isEffortLevel(row.defaultReasoningEffort)&&efforts?.includes(row.defaultReasoningEffort)?row.defaultReasoningEffort:undefined
      return [{value:row.id,displayName:row.name,description:'',...efforts!==undefined&&{efforts},...defaultEffort&&{defaultEffort}}]
    })
  }finally{
    signal.removeEventListener('abort',stop)
    await rpc.closeAndWait()
  }
}

function copilotArguments(tools:Parameters<AcpLaunch>[1],options:{accessMode:string;summary?:boolean;model?:string}){
  const available=tools.map(tool=>`mirai-${String(tool.name)}`).join(',')||'none'
  const full=options.accessMode==='full-access' && !options.summary
  return ['--acp','--stdio','--no-auto-update',
    ...(full ? ['--allow-all','--no-sandbox',...globalSessionTools.concat('write_agent','read_agent').map(tool=>`--deny-tool=${tool}`)]
      : ['--disable-builtin-mcps','--disable-mcp-server','computer-use',`--available-tools=${available}`]),
    ...tools.length?['--allow-tool=mirai']:[],...options.model?['--model',options.model]:[]]
}

export const launchCopilot:AcpLaunch=async(cwd,tools,options)=>{
  const program=await copilotProgram(cwd)
  options.signal?.throwIfAborted()
  return {cwd:program.cwd,fromWindows:program.fromWindows,program,child:startAgentProgram(program,copilotArguments(tools,options))}
}

export class Copilot extends AcpConversation {
  readonly reopenOnAccessChange = true
  readonly readModelCatalog?: (signal:AbortSignal)=>Promise<ChatModel[]>
  constructor(workspace:string,emit:(event:ProviderEvent)=>void,permissions:Permissions,launch:AcpLaunch=launchCopilot,
    discover=launch===launchCopilot?readCopilotCatalog:undefined,private terminalSource=copilotProgram){
    super(workspace,emit,permissions,launch,'Copilot')
    if(discover)this.readModelCatalog=signal=>discover(workspace,signal)
  }
  prepareTerminal(context:SessionTerminalContext) {
    return prepareCopilotTerminal(this.cwd,this.terminalProgram(context.threadId),this.createdInConnection(context.threadId),context)
  }
  async readTerminalHistory(origin:SessionViewOrigin) {
    return readCopilotHistory(this.cwd,await this.terminalSource(this.cwd),origin)
  }
}

async function prepareCopilotTerminal(cwd:string,program:AgentProgram,created:boolean,{threadId,model,effort}:SessionTerminalContext) {
  const profile=await copilotProfile(program).catch(()=>{throw appError('agentTerminalOriginUnavailable')})
  const messages=await readCopilotTerminal(program.cwd,profile,threadId)
  if(!messages&&!created)throw appError('agentTerminalOriginUnavailable')
  const last=messages?.at(-1)
  const args=[(messages?'--resume=':'--session-id=')+threadId,'--no-auto-update']
  if(model)args.push('--model',model)
  if(effort)args.push('--reasoning-effort',effort)
  return {origin:{provider:'copilot' as const,threadId,profile,cwd,
    checkpoint:messages?last?{id:last.id}:null:{reserved:true}},
    program,args}
}

async function readCopilotHistory(cwd:string,program:AgentProgram,origin:SessionViewOrigin):Promise<NativeViewHistory> {
  const profile=await copilotProfile(program).catch(()=>{throw appError('agentTerminalOriginUnavailable')})
  const {threadId,checkpoint:since}=origin
  if(origin.provider!=='copilot'||origin.cwd!==cwd||origin.profile!==profile)
    throw appError('agentTerminalOriginUnavailable')
  const messages=await readCopilotTerminal(program.cwd,profile,threadId)
  if(!messages){
    if(since?.reserved!==true)throw appError('nativeHistoryUnverified')
    return {...origin,since,complete:true,messages:[],unmaterialized:true as const}
  }
  const last=typeof since?.id==='string'?messages.findIndex(m=>m.id===since.id):-1
  if(typeof since?.id==='string'&&last<0)throw appError('nativeHistoryUnverified')
  return {...origin,since,checkpoint:messages.length?{id:messages.at(-1)!.id}:null,complete:true,messages:messages.slice(last+1)}
}

export class CopilotAcpx extends AcpxConversation {
  readonly reopenOnAccessChange=true

  constructor(cwd:string,emit:(event:ProviderEvent)=>void,permissions:Permissions,private source=copilotProgram){
    const launch:AcpxLaunch=async(options,tools)=>{
      const program=await source(cwd)
      options.signal?.throwIfAborted()
      return acpxProgram(program,copilotArguments(tools,{...options,accessMode:currentAccess(permissions).mode}))

    }
    super(cwd,'copilot',emit,launch,permissions)
  }

  readModelCatalog(signal:AbortSignal){return readCopilotCatalog(this.cwd,signal)}

  override async open(thread?:string,tools:Data[]=[],instructions='',options:OpenOptions={}){
    const mediated=!options.summary&&this.access().mode==='ask-for-approval'
    const guidance='Use mirai_file for local reads, searches and edits. Use mirai_exec for terminal commands and network access. Mirai handles approvals for writes and commands.'
    return super.open(thread,tools,mediated?[instructions,guidance].filter(Boolean).join('\n'):instructions,options)
  }

  override async runCommand(thread:string,content:Content){
    if(content.images?.length)throw appError('agentNativeCommandImagesUnavailable')
    return super.runCommand(thread,content)
  }

  async prepareTerminal(context:SessionTerminalContext){
    const program=this.program
    if(!program||context.threadId!==this.thread)throw appError('agentTerminalOriginUnavailable')
    return prepareCopilotTerminal(this.cwd,program,this.created,context)
  }

  async readTerminalHistory(origin:SessionViewOrigin){
    return readCopilotHistory(this.cwd,await this.source(this.cwd),origin)
  }

  async history(thread:string){
    const program=this.program
    if(!program||thread!==this.thread)throw appError('agentAcpInvalidConversation','copilot')
    const profile=await copilotProfile(program).catch(()=>{throw appError('agentTerminalOriginUnavailable')})
    return this.userHistory(await readCopilotTerminal(program.cwd,profile,thread)??[])
  }
}

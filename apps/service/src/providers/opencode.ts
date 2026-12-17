import { appError,isRecord } from '@mirai/contracts'
import { createHash } from 'node:crypto'
import { homedir } from 'node:os'
import { globalSessionTools } from '../sessions/permissions'
import { AcpConversation,type AcpLaunch } from './acp'
import { matchingNativeDirectory,resolveAgentProgram,runAgentProgram,startAgentProgram,type AgentProgram } from './program'
import type { Permissions,ProviderEvent,SessionTerminalContext } from './provider'
import type { NativeViewHistory } from '../sessions/importNativeHistory'
import type { SessionViewOrigin } from '../sessions/sessionViewState'

export function openCodeProgram(cwd=homedir()){
  return resolveAgentProgram('opencode',cwd)
}
export const launchOpenCode:AcpLaunch=async(cwd,_tools,{ accessMode, summary, signal, catalogProbe })=>{
  const program=await openCodeProgram(cwd)
  signal?.throwIfAborted()
  const denyCommunication = Object.fromEntries(globalSessionTools.map(tool => [tool, 'deny']))
  const full=accessMode==='full-access' && !summary
  const permission = full ? { '*':'allow',...denyCommunication } : {
    '*':'ask', read:'allow', glob:'allow', grep:'allow', list:'allow', external_directory:'allow',
    'mirai_mirai_*':'allow', task:'deny', plan_enter:'deny', plan_exit:'deny', ...denyCommunication,
  }
  const config=JSON.stringify({
    autoupdate:false, permission,
    ...(!full && !summary && { agent:{mirai_approval:{mode:'primary',permission}} }),
  })
  const overrides = {
    OPENCODE_CONFIG_CONTENT:config, OPENCODE_PERMISSION:JSON.stringify(permission), OPENCODE_DISABLE_AUTOUPDATE:'true',
    // The probe uses the same workspace and credentials with a private session database.
    ...(catalogProbe&&{OPENCODE_DB:':memory:'}),
    ...(!full && {OPENCODE_DISABLE_PROJECT_CONFIG:'true'}),
  }
  const env={...program.env,...overrides,WSLENV:[program.env.WSLENV,...Object.keys(overrides)].filter(Boolean).join(':')}
  return {cwd:program.cwd,fromWindows:program.fromWindows,program,child:startAgentProgram(program,['acp'],env)}
}

const openCodeId=/^ses_[a-z\d]{1,64}$/i
function openCodeProfile(program:AgentProgram) {
  const {env,distribution,fromWindows}=program
  return createHash('sha256').update(JSON.stringify([distribution,fromWindows,env.OPENCODE_DB,env.XDG_DATA_HOME,
    env.XDG_CONFIG_HOME,env.HOME,env.USERPROFILE,env.LOCALAPPDATA])).digest('hex')
}

async function readOpenCodeTerminal(program:AgentProgram,threadId:string) {
  if(!openCodeId.test(threadId))throw appError('agentTerminalOriginUnavailable')
  let snapshot:unknown
  try{
    snapshot=JSON.parse(await runAgentProgram(program,['export',threadId,'--pure'],program.env,{timeout:30_000,maxBuffer:32*1024*1024}))
  }catch{throw appError('nativeHistoryUnverified')}
  if(!isRecord(snapshot)||!isRecord(snapshot.info)||snapshot.info.id!==threadId||
      !matchingNativeDirectory(program.cwd,snapshot.info.directory))throw appError('agentTerminalOriginUnavailable')
  if(!Array.isArray(snapshot.messages))throw appError('nativeHistoryUnverified')
  const messages:NativeViewHistory['messages'][number][]=[]
  for(const entry of snapshot.messages){
    if(!isRecord(entry)||!isRecord(entry.info)||!Array.isArray(entry.parts))throw appError('nativeHistoryUnverified')
    const {info,parts}=entry
    if(info.sessionID!==threadId||typeof info.id!=='string'||!info.id)throw appError('nativeHistoryUnverified')
    const time=isRecord(info.time)?info.time:{}
    if(info.role!=='user'&&(info.role!=='assistant'||typeof time.completed!=='number'||info.error||info.summary))continue
    const blocks:string[]=[]
    for(const part of parts){
      if(!isRecord(part)||part.sessionID!==threadId||part.messageID!==info.id)throw appError('nativeHistoryUnverified')
      if(part.type==='text'&&typeof part.text==='string'&&!part.synthetic&&!part.ignored)blocks.push(part.text)
    }
    const text=blocks.join('\n')
    if(text.trim())messages.push({id:info.id,role:info.role,text,at:typeof time.created==='number'?time.created:0})
  }
  return messages
}

export class OpenCode extends AcpConversation {
  readonly reopenOnAccessChange = true
  constructor(cwd:string,emit:(event:ProviderEvent)=>void,permissions:Permissions,launch:AcpLaunch=launchOpenCode,
    private terminalSource=openCodeProgram){
    super(cwd,emit,permissions,launch,'OpenCode')
  }
  async prepareTerminal({threadId,model}:SessionTerminalContext) {
    const program=this.terminalProgram(threadId)
    const messages=await readOpenCodeTerminal(program,threadId)
    const args=['--session',threadId]
    // An empty thread has no native message from which the TUI can recover the selected model.
    if(model)args.push('--model',model)
    return {origin:{provider:'opencode' as const,threadId,profile:openCodeProfile(program),cwd:this.cwd,
      checkpoint:messages.length?{id:messages.at(-1)!.id}:null},program,args}
  }
  async readTerminalHistory(origin:SessionViewOrigin) {
    const program=await this.terminalSource(this.cwd)
    const {threadId,checkpoint:since}=origin
    if(origin.provider!=='opencode'||origin.cwd!==this.cwd||origin.profile!==openCodeProfile(program))
      throw appError('agentTerminalOriginUnavailable')
    const messages=await readOpenCodeTerminal(program,threadId)
    const last=since===null?-1:messages.findIndex(m=>m.id===since.id)
    if(since!==null&&last<0)throw appError('nativeHistoryUnverified')
    return {...origin,since,checkpoint:messages.length?{id:messages.at(-1)!.id}:null,complete:true,messages:messages.slice(last+1)}
  }
}

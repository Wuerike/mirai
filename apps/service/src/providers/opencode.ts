import { appError,isRecord,type Data } from '@mirai/contracts'
import { homedir } from 'node:os'
import { globalSessionTools } from '../sessions/permissions'
import { AcpConversation,type AcpLaunch } from './acp'
import { AcpxConversation } from './acpx'
import { acpxProgram } from './acpxProgram'
import { matchingNativeDirectory,resolveAgentProgram,runAgentProgram,startAgentProgram,type AgentProgram } from './program'
import { currentAccess,providerCommandName,type Content,type OpenOptions,type Permissions,type ProviderEvent } from './provider'

export function openCodeProgram(cwd=homedir()){
  return resolveAgentProgram('opencode',cwd)
}
function openCodeEnvironment(program:AgentProgram,{accessMode,summary,catalogProbe}:Parameters<AcpLaunch>[2]){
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
  return {...program.env,...overrides,WSLENV:[program.env.WSLENV,...Object.keys(overrides)].filter(Boolean).join(':')}
}

export const launchOpenCode:AcpLaunch=async(cwd,_tools,options)=>{
  const program=await openCodeProgram(cwd)
  options.signal?.throwIfAborted()
  return {cwd:program.cwd,fromWindows:program.fromWindows,child:startAgentProgram(program,['acp'],openCodeEnvironment(program,options))}
}

const openCodeId=/^ses_[a-z\d]{1,64}$/i
async function readOpenCodeMessages(program:AgentProgram,threadId:string) {
  if(!openCodeId.test(threadId))throw appError('nativeHistoryUnverified')
  let snapshot:unknown
  try{
    snapshot=JSON.parse(await runAgentProgram(program,['export',threadId,'--pure'],program.env,{timeout:30_000,maxBuffer:32*1024*1024}))
  }catch{throw appError('nativeHistoryUnverified')}
  if(!isRecord(snapshot)||!isRecord(snapshot.info)||snapshot.info.id!==threadId||
      !matchingNativeDirectory(program.cwd,snapshot.info.directory))throw appError('nativeHistoryUnverified')
  if(!Array.isArray(snapshot.messages))throw appError('nativeHistoryUnverified')
  const messages:{id:string;text:string}[]=[]
  for(const entry of snapshot.messages){
    if(!isRecord(entry)||!isRecord(entry.info)||!Array.isArray(entry.parts))throw appError('nativeHistoryUnverified')
    const {info,parts}=entry
    if(info.sessionID!==threadId||typeof info.id!=='string'||!info.id)throw appError('nativeHistoryUnverified')
    if(info.role!=='user')continue
    const blocks:string[]=[]
    for(const part of parts){
      if(!isRecord(part)||part.sessionID!==threadId||part.messageID!==info.id)throw appError('nativeHistoryUnverified')
      if(part.type==='text'&&typeof part.text==='string'&&!part.synthetic&&!part.ignored)blocks.push(part.text)
    }
    const text=blocks.join('\n')
    if(text.trim())messages.push({id:info.id,text})
  }
  return messages
}

export class OpenCode extends AcpConversation {
  readonly reopenOnAccessChange = true
  constructor(cwd:string,emit:(event:ProviderEvent)=>void,permissions:Permissions,launch:AcpLaunch=launchOpenCode){
    super(cwd,emit,permissions,launch,'OpenCode')
  }
}

export class OpenCodeAcpx extends AcpxConversation {
  readonly reopenOnAccessChange=true

  constructor(cwd:string,emit:(event:ProviderEvent)=>void,permissions:Permissions,source=openCodeProgram){
    super(cwd,'opencode',emit,async options=>{
      const program=await source(cwd)
      options.signal?.throwIfAborted()
      return acpxProgram(program,['acp'],openCodeEnvironment(program,{...options,accessMode:currentAccess(permissions).mode}))
    },permissions)
  }

  override async open(thread?:string,tools:Data[]=[],instructions='',options:OpenOptions={}){
    const id=await super.open(thread,tools,instructions,options)
    if(!options.summary&&this.restricted()){
      try{await this.setNativeMode('mirai_approval')}
      catch(error){await this.close();throw error}
    }
    return id
  }

  private restricted(){return this.access().mode!=='full-access'}
  override async commands(){return this.restricted()?[]:super.commands()}

  override send(thread:string,content:Content,options?:{priority?:'now';composed?:boolean}){
    // OpenCode expands shell blocks in slash command templates before requesting tool permission.
    const unrecognizedCommand=this.restricted()&&providerCommandName(content.text.trimStart())
    return super.send(thread,unrecognizedCommand?{...content,text:`Literal user message:\n\n${content.text}`}:content,options)
  }

  async history(thread:string){
    if(!this.program||thread!==this.thread)throw appError('agentAcpInvalidConversation','opencode')
    return this.userHistory(await readOpenCodeMessages(this.program,thread))
  }
}

import { homedir } from 'node:os'
import { globalSessionTools } from '../sessions/permissions'
import { AcpConversation,type AcpLaunch } from './acp'
import { resolveAgentProgram,startAgentProgram } from './program'
import type { Permissions,ProviderEvent } from './provider'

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
  return {cwd:program.cwd,fromWindows:program.fromWindows,child:startAgentProgram(program,['acp'],env)}
}

export class OpenCode extends AcpConversation {
  readonly reopenOnAccessChange = true
  constructor(cwd:string,emit:(event:ProviderEvent)=>void,permissions:Permissions,launch:AcpLaunch=launchOpenCode){
    super(cwd,emit,permissions,launch,'OpenCode')
  }
}

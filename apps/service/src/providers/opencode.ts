import { homedir } from 'node:os'
import { globalSessionTools } from '../sessions/permissions'
import { AcpConversation,type AcpLaunch } from './acp'
import { resolveAgentProgram,startAgentProgram } from './program'
import type { Permissions,ProviderEvent } from './provider'

export function openCodeProgram(cwd=homedir()){
  return resolveAgentProgram('opencode',cwd)
}
export async function launchOpenCode(cwd:string){
  const program=await openCodeProgram(cwd)
  const denyCommunication = Object.fromEntries(globalSessionTools.map(tool => [tool, 'deny']))
  const config=JSON.stringify({autoupdate:false,permission:{'*':'ask','mirai_mirai_*':'allow',...denyCommunication}})
  const env={...program.env,OPENCODE_CONFIG_CONTENT:config,OPENCODE_DISABLE_AUTOUPDATE:'true',
    WSLENV:[program.env.WSLENV,'OPENCODE_CONFIG_CONTENT','OPENCODE_DISABLE_AUTOUPDATE'].filter(Boolean).join(':')}
  return {cwd:program.cwd,fromWindows:program.fromWindows,child:startAgentProgram(program,['acp'],env)}
}

export class OpenCode extends AcpConversation {
  constructor(cwd:string,emit:(event:ProviderEvent)=>void,permissions:Permissions,launch:AcpLaunch=launchOpenCode){
    super(cwd,emit,permissions,launch,'OpenCode')
  }
}

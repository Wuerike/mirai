import { globalSessionTools } from '../sessions/permissions'
import { AcpConversation,type AcpLaunch } from './acp'
import { resolveAgentProgram,startAgentProgram } from './program'
import type { Permissions,ProviderEvent } from './provider'

export const launchCopilot:AcpLaunch=async(cwd,tools,options)=>{
  const program=await resolveAgentProgram('copilot',cwd)
  options.signal?.throwIfAborted()
  const available=tools.map(tool=>`mirai-${String(tool.name)}`).join(',')||'none'
  const full=options.accessMode==='full-access' && !options.summary
  const args=['--acp','--stdio','--no-auto-update',
    ...(full ? ['--allow-all','--no-sandbox',...globalSessionTools.concat('write_agent','read_agent').map(tool=>`--deny-tool=${tool}`)]
      : ['--disable-builtin-mcps','--disable-mcp-server','computer-use',`--available-tools=${available}`]),
    ...tools.length?['--allow-tool=mirai']:[],...options.model?['--model',options.model]:[]]
  return {cwd:program.cwd,fromWindows:program.fromWindows,child:startAgentProgram(program,args)}
}

export class Copilot extends AcpConversation {
  readonly reopenOnAccessChange = true
  constructor(cwd:string,emit:(event:ProviderEvent)=>void,permissions:Permissions,launch:AcpLaunch=launchCopilot){
    super(cwd,emit,permissions,launch,'Copilot')
  }
}

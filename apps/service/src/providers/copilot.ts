import {appError,isEffortLevel,isRecord,type ChatModel} from '@mirai/contracts'
import { globalSessionTools } from '../sessions/permissions'
import { AcpConversation,type AcpLaunch } from './acp'
import { resolveAgentProgram,startAgentProgram } from './program'
import type { Permissions,ProviderEvent } from './provider'
import {LineRpc} from './rpc'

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
  readonly readModelCatalog?: (signal:AbortSignal)=>Promise<ChatModel[]>
  constructor(workspace:string,emit:(event:ProviderEvent)=>void,permissions:Permissions,launch:AcpLaunch=launchCopilot,
    discover=launch===launchCopilot?readCopilotCatalog:undefined){
    super(workspace,emit,permissions,launch,'Copilot')
    if(discover)this.readModelCatalog=signal=>discover(workspace,signal)
  }
}

import {spawn} from 'node:child_process'
import {resolve} from 'node:path'
import type {ProviderRegistry,Permissions,ProviderEvent} from '../../src/providers/provider'
import {Claude} from '../../src/providers/claude'
import {claudeProgram} from './claude-program'
import {Codex} from '../../src/providers/codex'
import {AcpConversation,type AcpLaunch} from '../../src/providers/acp'
import type {ChatModel} from '@mirai/contracts'

const noLaunch:AcpLaunch=()=>{throw Error('O teste precisa fornecer o processo ACP')}

// Each test adapter has its own prototype for the simulated agent responses.
export class OpenCode extends AcpConversation {
  readonly reopenOnAccessChange=true
  constructor(cwd:string,emit:(event:ProviderEvent)=>void,permissions:Permissions,launch:AcpLaunch=noLaunch){
    super(cwd,emit,permissions,launch,'OpenCode')
  }
}

export class Copilot extends AcpConversation {
  readonly reopenOnAccessChange=true
  readonly readModelCatalog?: (signal:AbortSignal)=>Promise<ChatModel[]>
  constructor(cwd:string,emit:(event:ProviderEvent)=>void,permissions:Permissions,launch:AcpLaunch=noLaunch,
    discover?:(cwd:string,signal:AbortSignal)=>Promise<ChatModel[]>){
    super(cwd,emit,permissions,launch,'Copilot')
    if(discover)this.readModelCatalog=signal=>discover(cwd,signal)
  }
}

export function controlledAgents(failConnections=false,acpEffort=false):ProviderRegistry{
  const launch=(name:string)=>(cwd:string)=>({cwd,child:spawn(failConnections && name==='codex'?resolve('missing-codex-for-test'):process.execPath,[resolve('apps/service/test/fixtures/agent-cli.mjs'),name,...acpEffort&&name==='opencode'?['1.19.6','acp-effort']:[]],{cwd,stdio:'pipe'})})
  return {claude:(cwd,e,p)=>new Claude(cwd,e,p,claudeProgram('agent')),codex:(cwd,e,p)=>new Codex(cwd,e,p,launch('codex')),
    opencode:(cwd,e,p)=>new OpenCode(cwd,e,p,launch('opencode')),copilot:(cwd,e,p)=>new Copilot(cwd,e,p,(directory,tools)=>({
      cwd:directory,child:spawn(process.execPath,[resolve('apps/service/test/fixtures/agent-cli.mjs'),'copilot','1.0.126',
        failConnections?'auth':'agent','',JSON.stringify(tools.map(tool=>tool.name))],{cwd:directory,stdio:'pipe'}),
    }))}
}

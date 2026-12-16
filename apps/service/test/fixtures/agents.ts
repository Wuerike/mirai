import {spawn} from 'node:child_process'
import {resolve} from 'node:path'
import type {ProviderRegistry} from '../../src/providers/provider'
import {Claude} from '../../src/providers/claude'
import {claudeProgram} from './claude-program'
import {Codex} from '../../src/providers/codex'
import {OpenCode} from '../../src/providers/opencode'
import {Copilot} from '../../src/providers/copilot'

export function controlledAgents(failConnections=false,acpEffort=false):ProviderRegistry{
  const launch=(name:string)=>(cwd:string)=>({cwd,child:spawn(failConnections && name==='codex'?resolve('missing-codex-for-test'):process.execPath,[resolve('apps/service/test/fixtures/agent-cli.mjs'),name,...acpEffort&&name==='opencode'?['1.19.6','acp-effort']:[]],{cwd,stdio:'pipe'})})
  return {claude:(cwd,e,p)=>new Claude(cwd,e,p,claudeProgram('agent')),codex:(cwd,e,p)=>new Codex(cwd,e,p,launch('codex')),
    opencode:(cwd,e,p)=>new OpenCode(cwd,e,p,launch('opencode')),copilot:(cwd,e,p)=>new Copilot(cwd,e,p,(directory,tools)=>({
      cwd:directory,child:spawn(process.execPath,[resolve('apps/service/test/fixtures/agent-cli.mjs'),'copilot','1.0.126',
        failConnections?'auth':'agent','',JSON.stringify(tools.map(tool=>tool.name))],{cwd:directory,stdio:'pipe'}),
    }))}
}

import {spawn} from 'node:child_process'
import {resolve} from 'node:path'
import type {ProviderRegistry} from '../../src/providers/provider'
import {Claude} from '../../src/providers/claude'
import {claudeProgram} from './claude-program'
import {Codex} from '../../src/providers/codex'
import {OpenCode} from '../../src/providers/opencode'
import {Copilot} from '../../src/providers/copilot'
import {copilotFixture} from './copilot'
// @ts-expect-error Shared with the native stdio fixture.
import {answer,communication} from './agent-script.mjs'

export function controlledAgents(failConnections=false):ProviderRegistry{
  const launch=(name:string)=>(cwd:string)=>({cwd,child:spawn(failConnections && name==='codex'?resolve('missing-codex-for-test'):process.execPath,[resolve('apps/service/test/fixtures/agent-cli.mjs'),name],{cwd,stdio:'pipe'})})
  return {claude:(cwd,e,p)=>new Claude(cwd,e,p,claudeProgram('agent')),codex:(cwd,e,p)=>new Codex(cwd,e,p,launch('codex')),
    opencode:(cwd,e,p)=>new OpenCode(cwd,e,p,launch('opencode')),copilot:(cwd,e,p)=>new Copilot(cwd,e,p,()=>{const fixture=copilotFixture(answer, communication);fixture.loggedIn=!failConnections;return fixture.client})}
}

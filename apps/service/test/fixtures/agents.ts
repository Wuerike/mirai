import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {randomUUID} from 'node:crypto'
import {resolve} from 'node:path'
import type {ProviderRegistry} from '../../src/providers/provider'
import {Claude,type ClaudeTransport} from '../../src/providers/claude'
import {Codex} from '../../src/providers/codex'
import {OpenCode} from '../../src/providers/opencode'
import {Copilot} from '../../src/providers/copilot'
import {copilotFixture} from './copilot'
// @ts-expect-error Shared with the native stdio fixture.
import {answer,communication} from './agent-script.mjs'

function scriptedClaude():ClaudeTransport{
  return {getSessionInfo:async()=>undefined,getSessionMessages:async()=>[],query:({prompt,options})=>{
    const opts=options!,id=opts.resume??opts.sessionId!
    const source=prompt as AsyncIterable<{uuid:string;message:{content:string}}>
    const stream=async function*(){
      for await(const msg of source){
        yield msg
        const server=opts.mcpServers!.mirai as unknown as {instance:{_registeredTools:Record<string,{handler:(args:unknown,meta:unknown)=>Promise<{content:{text:string}[];isError:boolean}>}>}}
        const scoped = await communication(msg.message.content, async (name: string, args: unknown) => {
          const definition = server.instance._registeredTools[name]
          assert.ok(definition, name)
          const r = await definition.handler(args, {_meta:{'claudecode/toolUseId':randomUUID()}})
          if (r.isError) throw Error(r.content[0].text)
          return r.content[0].text
        }, async (name: string) => {
          assert.ok(opts.disallowedTools?.includes(name), name)
          const hook = opts.hooks?.PreToolUse?.[0].hooks[0]
          assert.ok(hook)
          const signal = new AbortController().signal
          const result = await hook({ hook_event_name: 'PreToolUse', tool_name: name, tool_input: {} } as never, undefined, { signal })
          const approval = await opts.canUseTool!(name, {}, { signal } as never)
          return 'hookSpecificOutput' in result &&
            (result.hookSpecificOutput as { permissionDecision?: string })?.permissionDecision === 'deny' && approval?.behavior === 'deny'
        }, async () => {
          const signal = new AbortController().signal
          const approval = await opts.canUseTool!('Bash', { command: 'printf fixture' }, { signal } as never)
          return approval?.behavior === 'allow'
        })
        const calls:{id:string;args:unknown;output:string}[]=[]
        const text=scoped ?? await answer(msg.message.content,async(args:unknown)=>{
          const callId=randomUUID()
          const r=await server.instance._registeredTools.mirai_file.handler(args,{_meta:{'claudecode/toolUseId':callId}})
          calls.push({id:callId,args,output:r.content[0].text})
          if(r.isError)throw Error(r.content[0].text)
          return r.content[0].text
        })
        for(const call of calls){
          yield {type:'assistant',session_id:id,uuid:randomUUID(),message:{id:randomUUID(),content:[{type:'tool_use',id:call.id,name:'mcp__mirai__mirai_file',input:call.args}]}}
          yield {type:'user',session_id:id,uuid:randomUUID(),message:{role:'user',content:[{type:'tool_result',tool_use_id:call.id,content:call.output}]}}
        }
        yield {type:'assistant',session_id:id,uuid:randomUUID(),message:{id:randomUUID(),content:[{type:'text',text}]}}
        yield {type:'result',session_id:id,uuid:randomUUID(),subtype:'success',is_error:false,usage:{input_tokens:1,output_tokens:1},modelUsage:{},duration_ms:1}
      }
    }
    return Object.assign(stream(),{initializationResult:async()=>({}),setPermissionMode:async()=>({mode:'default'}),close:()=>{}}) as unknown as ReturnType<ClaudeTransport['query']>
  }}
}
export function controlledAgents(failConnections=false):ProviderRegistry{
  const launch=(name:string)=>(cwd:string)=>({cwd,child:spawn(failConnections && name==='codex'?resolve('missing-codex-for-test'):process.execPath,[resolve('apps/service/test/fixtures/agent-cli.mjs'),name],{cwd,stdio:'pipe'})})
  return {claude:(cwd,e,p)=>new Claude(cwd,e,p,scriptedClaude()),codex:(cwd,e,p)=>new Codex(cwd,e,p,launch('codex')),
    opencode:(cwd,e,p)=>new OpenCode(cwd,e,p,launch('opencode')),copilot:(cwd,e,p)=>new Copilot(cwd,e,p,()=>{const fixture=copilotFixture(answer, communication);fixture.loggedIn=!failConnections;return fixture.client})}
}

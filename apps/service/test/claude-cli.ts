import assert from 'node:assert/strict'
import test from 'node:test'
import { once } from 'node:events'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import type { Data } from '@mirai/contracts'
import { openClaudeTransport } from '../src/providers/claudeTransport'
import type { AgentProgram } from '../src/providers/program'

export function claudeProgram(behavior='normal') {
  return async (cwd:string):Promise<AgentProgram>=>({
    cwd,processCwd:cwd,binary:process.execPath,command:process.execPath,fromWindows:false,
    env:{...process.env},prefix:[resolve('apps/service/test/fixtures/claude-cli.mjs'),behavior],
  })
}
const thread='9c52046e-818c-4d4d-898b-586762985755'
const tools=[{name:'mirai_file',description:'Arquivos da atividade',inputSchema:{type:'object',properties:{operation:{type:'string'}}}}]

test('PACK Claude troca aprovações, chamadas MCP, eventos e interrupção com processo stream-json', async t=>{
  const seen:Data[]=[], calls:Data[]=[], choices:Data[]=[]
  const wire=await openClaudeTransport(tmpdir(),{sessionId:thread,tools},{
    event:event=>seen.push(event),
    control:async request=>{
      choices.push(request)
      if(request.subtype==='hook_callback')return {hookSpecificOutput:{hookEventName:'PreToolUse',permissionDecision:'ask'}}
      return {behavior:'deny',message:'Fora do escopo'}
    },
    tool:async (name,args,meta)=>{
      calls.push({name,args,meta})
      return {text:'Resposta MCP',success:true}
    },
    disconnected:()=>assert.fail('Encerramento inesperado'),
  },claudeProgram())
  t.after(()=>wire.close())
  const exit=once(wire.child,'exit')
  assert.ok(wire.initialization.models)
  wire.send({type:'user',uuid:'message-id',session_id:thread,message:{role:'user',content:'TRANSPORT'}})
  await wire.request('interrupt')
  const wait=async()=>{
    for(let i=0;i<100;i++){
      if(seen.some(e=>e.type==='result')&&choices.length===2&&calls.length===1)return
      await new Promise(r=>setTimeout(r,20))
    }
    assert.fail('O cliente não devolveu o resultado stream-json')
  }
  await wait()
  assert.deepEqual(choices.map(c=>c.subtype),['hook_callback','can_use_tool'])
  assert.deepEqual(calls,[{name:'mirai_file',args:{operation:'read'},meta:{'claudecode/toolUseId':'fixture-tool'}}])
  assert.equal(seen.find(e=>e.type==='assistant')?.parent_tool_use_id,'agent-tool')
  assert.equal(seen.find(e=>e.subtype==='task_started')?.task_id,'fixture-task')
  assert.equal(seen.find(e=>e.type==='result')?.terminal_reason,'aborted_streaming')
  wire.close()
  await exit
})

test('PACK Claude bloqueia cliente que não confirma o hook de segurança', async ()=>{
  await assert.rejects(openClaudeTransport(tmpdir(),{sessionId:thread},{
    event:()=>assert.fail('Sessão não deveria iniciar'),
    control:async()=>assert.fail('Chamada fora de sessão'),
    tool:async()=>assert.fail('Ferramenta fora de sessão'),
    disconnected:()=>{},
  },claudeProgram('no-hook')),/permiss|access|acesso/i)
})

import assert from 'node:assert/strict'
import { mkdtemp,rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { awaitAgentExit, type ProviderEvent } from '../src/providers/provider'
import { Copilot } from '../src/providers/copilot'
import { copilotFixture } from './fixtures/copilot'

const permissions={mode:'full-access' as const,mediated:false,ask:async()=>({decision:'allow' as const})}
const oldId='3c3fa21d-9687-4eb5-81f8-739b79b158fc'
const tools=[{name:'mirai_file',description:'Arquivos da atividade',inputSchema:{type:'object'}}]

test('MIRAI-SESSION-VIEW T4 encerramentos paralelos do ACP aguardam a mesma saída',async t=>{
  const root=await mkdtemp(join(tmpdir(),'mirai-acp-exit-'))
  const fixture=copilotFixture(root,'acp-effort')
  const app=new Copilot(root,()=>{},permissions,fixture.launch)
  t.after(async()=>{await app.close();await rm(root,{recursive:true,force:true,maxRetries:8,retryDelay:100})})
  await app.open(oldId)
  const first=app.close()
  await awaitAgentExit(app.close())
  assert.ok(fixture.child.exitCode!==null || fixture.child.signalCode!==null)
  await first
})

async function effortSession(t: import('node:test').TestContext) {
  const cwd=await mkdtemp(join(tmpdir(),'mirai-acp-effort-'))
  const fixture=copilotFixture(cwd,'acp-effort')
  const app=new Copilot(cwd,()=>{},permissions,fixture.launch)
  t.after(async()=>{app.close();await rm(cwd,{recursive:true,force:true,maxRetries:8,retryDelay:100})})
  return {app,fixture}
}

test('PKT05 ACP associa os níveis ao modelo atual sem presumir o nível padrão', async t=>{
  const {app}=await effortSession(t)
  await app.open(oldId)
  assert.deepEqual(await app.models(),[
    {value:'reasoning',displayName:'Reasoning',description:'',efforts:['low','high']},
    {value:'plain',displayName:'Plain',description:''},
  ])
})
test('PKT05 ACP aplica a opção nativa após carregar a conversa', async t=>{
  const {app,fixture}=await effortSession(t)
  await app.open(oldId,[],undefined,{model:'reasoning',effort:'high'})
  assert.deepEqual(fixture.frames().find(frame=>frame.method==='session/set_config_option')?.params,
    {sessionId:oldId,configId:'reason',value:'high'})
})
test('PKT05 ACP deixa de oferecer effort quando o novo modelo não anuncia níveis', async t=>{
  const {app,fixture}=await effortSession(t)
  await app.open(oldId)
  await app.setModel('plain')
  assert.equal((await app.models()).some(model=>model.efforts?.length),false)
  await assert.rejects(app.setEffort('high'))
  assert.equal(fixture.frames().some(frame=>frame.params.configId==='reason'),false)
})

async function handoffSession(t:import('node:test').TestContext){
  const cwd=await mkdtemp(join(tmpdir(),'mirai-acp-handoff-'))
  const events:ProviderEvent[]=[]
  const app=new Copilot(cwd,event=>events.push(event),permissions,copilotFixture(cwd,'handoff-acp').launch)
  t.after(async()=>{app.close();await rm(cwd,{recursive:true,force:true,maxRetries:8,retryDelay:100})})
  await app.open(oldId)
  return {app,events}
}

test('PKT14 ACP respeita resposta final mesmo após atualização parcial',async t=>{
  const {app,events}=await handoffSession(t)
  const turn=await app.send(oldId,{text:'contexto'})
  assert.equal(events.some(event=>event.kind==='completed'),false)
  await t.waitFor(()=>assert.ok(events.some(event=>event.kind==='completed'&&event.turnId===turn&&event.status==='completed')))
})

test('PKT14 ACP apresenta uma rejeição genérica sem inventar causa',async t=>{
  const {app,events}=await handoffSession(t)
  const turn=await app.send(oldId,{text:'rejeição'})
  await t.waitFor(()=>assert.equal(events.find(event=>event.kind==='completed'&&event.turnId===turn)?.rejection,'other'))
})

test('PKT14 ACP separa queda de conexão de erro retornado pelo agente',async t=>{
  const {app,events}=await handoffSession(t)
  await app.send(oldId,{text:'desconexão'})
  await t.waitFor(()=>assert.ok(events.some(event=>event.kind==='disconnected')))
  assert.equal(events.some(event=>event.kind==='completed'||event.rejection),false)
})

test('PACK Copilot reabre o ID do SDK por ACP, conserva ferramentas e permite cancelar',async t=>{
  const cwd=await mkdtemp(join(tmpdir(),'mirai-copilot-acp-'))
  const fixture=copilotFixture(cwd,'resume'),events:ProviderEvent[]=[]
  const app=new Copilot(cwd,e=>events.push(e),permissions,fixture.launch)
  t.after(async()=>{app.close();await rm(cwd,{recursive:true,force:true,maxRetries:8,retryDelay:100})})
  assert.equal(await app.open(oldId,tools),oldId)
  const saved=await app.history(oldId)
  assert.deepEqual(saved[0]?.items,[{type:'userMessage',content:[{type:'text',text:'Histórico SDK'}]}])
  assert.deepEqual(fixture.frames().filter(f=>f.method?.startsWith('session/')).map(f=>[f.method,f.params.sessionId,f.params.cwd]),
    [['session/load',oldId,cwd]])
  const turn=await app.send(oldId,{text:'aguarde'})
  await app.interrupt()
  for(let i=0;i<100&&app.running;i++)await new Promise(r=>setTimeout(r,20))
  assert.deepEqual(events.filter(e=>e.kind==='completed').map(e=>[e.threadId,e.turnId,e.status]),[[oldId,turn,'interrupted']])
})

test('PACK Copilot sem login, retomada ou com ID divergente encerra sem criar outra sessão',async t=>{
  for(const [behavior,reason] of [['auth',/login/i],['no-resume',/retomada|resume/i],['wrong-id',/conversa/i]] as const){
    const cwd=await mkdtemp(join(tmpdir(),'mirai-copilot-acp-'))
    t.after(()=>rm(cwd,{recursive:true,force:true}))
    const fixture=copilotFixture(cwd,behavior)
    const app=new Copilot(cwd,()=>{},permissions,fixture.launch)
    t.after(()=>app.close())
    await assert.rejects(app.open(oldId,tools),reason)
    assert.ok(fixture.child.exitCode!==null || fixture.child.signalCode!==null)
    assert.equal(fixture.frames().some(f=>f.method==='session/new'),false)
    assert.equal(app.running,false)
  }
})

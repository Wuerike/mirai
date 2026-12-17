import assert from 'node:assert/strict'
import { appendFile,mkdir,mkdtemp,readFile,realpath,rm,writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join,resolve } from 'node:path'
import test from 'node:test'
import { awaitAgentExit, type ProviderEvent } from '../src/providers/provider'
import { Copilot,CopilotAcpx } from '../src/providers/copilot'
import { providerRegistry } from '../src/providers/registry'
import { copilotFixture } from './fixtures/copilot'

const permissions={mode:'full-access' as const,mediated:false,ask:async()=>({decision:'allow' as const})}
const oldId='3c3fa21d-9687-4eb5-81f8-739b79b158fc'
const tools=[{name:'mirai_file',description:'Arquivos da atividade',inputSchema:{type:'object'}}]

async function copilotTerminal(t:import('node:test').TestContext){
  const cwd=await mkdtemp(join(tmpdir(),'mirai-copilot-terminal-'))
  const fixture=copilotFixture(cwd,'resume')
  const program={binary:process.execPath,command:process.execPath,prefix:[],cwd,processCwd:cwd,
    env:{COPILOT_HOME:join(cwd,'profile')},fromWindows:false}
  await mkdir(program.env.COPILOT_HOME)
  const app=new Copilot(cwd,()=>{},permissions,async (...args)=>{
    const launched=fixture.launch(args[0],args[1])
    return {...launched,program}
  },undefined,async()=>program)
  t.after(async()=>{await app.close();await rm(cwd,{recursive:true,force:true,maxRetries:8,retryDelay:100})})
  const file=(id:string)=>join(program.env.COPILOT_HOME,'session-state',id,'events.jsonl')
  const event=(type:string,id:string,data:object)=>JSON.stringify({type,id,timestamp:'2026-12-16T00:00:00Z',data})+'\n'
  const initialize=async(id:string,dir=cwd,recordedId=id)=>{
    const base=join(program.env.COPILOT_HOME,'session-state',id)
    await mkdir(base,{recursive:true})
    await writeFile(file(id),event('session.start','start',{sessionId:recordedId,context:{cwd:dir}}))
  }
  const turn=async(id:string,n:string,finish=true)=>appendFile(file(id),event('user.message','user-'+n,{content:'Prompt '+n,messageId:'p-'+n,turnId:'0'})+
    event('assistant.message','bot-'+n,{content:'Resposta '+n,originatingMessageId:'p-'+n,turnId:'0',toolRequests:[]})+
    (finish?event('assistant.turn_end','end-'+n,{turnId:'0'}):''))
  return {app,cwd,fixture,program,initialize,turn,event,file}
}

test('MIRAI-SESSION-VIEW T13 Copilot retoma pelo ID e repõe a política ACP ao regressar',async t=>{
  const {app,fixture,initialize,turn,event,file,cwd}=await copilotTerminal(t)
  await initialize(oldId)
  await turn(oldId,'chat')
  assert.equal(await app.open(oldId,tools,'',{strictResume:true}),oldId)
  const first=await app.prepareTerminal({threadId:oldId,title:'Atividade'})
  assert.deepEqual(first.args,['--resume='+oldId,'--no-auto-update'])
  assert.deepEqual(first.origin.checkpoint,{id:'bot-chat'})
  await appendFile(file(oldId),event('session.resume','resume',{context:{cwd}}))
  await turn(oldId,'terminal')
  const result=await app.readTerminalHistory(first.origin)
  assert.deepEqual(result.messages.map(m=>[m.id,m.role,m.text]),[
    ['user-terminal','user','Prompt terminal'],['bot-terminal','assistant','Resposta terminal'],
  ])
  assert.deepEqual(await app.readTerminalHistory(first.origin),result)
  const second=await app.prepareTerminal({threadId:oldId,title:'Atividade'})
  await turn(oldId,'pendente',false)
  assert.deepEqual((await app.readTerminalHistory(second.origin)).messages.map(m=>m.id),['user-pendente'])
  assert.deepEqual(fixture.frames().filter(f=>f.method==='session/load').map(f=>[f.params.sessionId,f.params.cwd,f.params.mcpServers instanceof Array]),
    [[oldId,cwd,true]])
})

test('MIRAI-SESSION-VIEW T13 Copilot reserva o ID ACP da sessão vazia',async t=>{
  const {app,initialize,turn}=await copilotTerminal(t)
  const id=await app.open()
  const empty=await app.prepareTerminal({threadId:id,title:'Vazia'})
  assert.deepEqual(empty.args,['--session-id='+id,'--no-auto-update'])
  assert.deepEqual(empty.origin.checkpoint,{reserved:true})
  assert.equal((await app.readTerminalHistory(empty.origin)).unmaterialized,true)
  await initialize(id)
  await turn(id,'primeira')
  assert.equal((await app.readTerminalHistory(empty.origin)).messages.length,2)
})

test('MIRAI-SESSION-VIEW T13 Copilot rejeita outra conversa, diretório e perfil',async t=>{
  const {app,cwd,initialize,program,event,file}=await copilotTerminal(t)
  await app.open(oldId)
  await initialize(oldId,cwd,'de2d280f-947e-4a04-b034-7993b3405aa1')
  await assert.rejects(app.prepareTerminal({threadId:oldId,title:'Atividade'}),/verify|verificar/i)
  await initialize(oldId,join(cwd,'outra'))
  await assert.rejects(app.prepareTerminal({threadId:oldId,title:'Atividade'}),/verify|verificar/i)
  await initialize(oldId)
  const {origin}=await app.prepareTerminal({threadId:oldId,title:'Atividade'})
  await appendFile(file(oldId),event('session.resume','wrong-directory',{context:{cwd:join(cwd,'other')}}))
  await assert.rejects(app.readTerminalHistory(origin),/verify|verificar/i)
  program.env.COPILOT_HOME=join(cwd,'outro-perfil')
  await assert.rejects(app.readTerminalHistory(origin),/verify|verificar/i)
})

async function copilotSlash(t:import('node:test').TestContext,behavior:'slash-early'|'slash-late'){
  const cwd=await mkdtemp(join(tmpdir(),'mirai-acp-commands-'))
  const fixture=copilotFixture(cwd,behavior)
  const events:ProviderEvent[]=[]
  const app=new Copilot(cwd,event=>events.push(event),permissions,fixture.launch)
  t.after(async()=>{await app.close();await rm(cwd,{recursive:true,force:true,maxRetries:8,retryDelay:100})})
  const thread=await app.open(undefined,[],'Instrução do chat')
  return {app,fixture,events,thread}
}

test('MIRAI-SESSION-VIEW T14 ACP preserva o catálogo recebido antes do ID',async t=>{
  const {app}=await copilotSlash(t,'slash-early')
  assert.deepEqual(await app.commands(),[{name:'review',description:'Revisar alterações',argumentHint:'arquivo ou pasta'}])
})

test('MIRAI-SESSION-VIEW T14 ACP substitui catálogo vazio e ignora conexão divergente',async t=>{
  const {app,events,thread}=await copilotSlash(t,'slash-late')
  assert.deepEqual(await app.commands(),[])
  const send=async(text:string)=>{
    await app.send(thread,{text})
    await t.waitFor(()=>assert.equal(app.running,false))
  }
  await send('Atualize catálogo')
  assert.deepEqual((await app.commands()).map(c=>c.name),['review'])
  await send('Catálogo alheio')
  assert.deepEqual((await app.commands()).map(c=>c.name),['review'])
  await send('Limpe catálogo')
  assert.deepEqual(await app.commands(),[])
  assert.deepEqual(events.filter(e=>e.kind==='commandsChanged').map(e=>e.threadId),[thread,thread])
})

test('MIRAI-SESSION-VIEW CMD-04 executa a operação nativa com argumentos',async t=>{
  const {app,fixture,events,thread}=await copilotSlash(t,'slash-early')
  const text='/review  "arquivo de teste.md"\t --detalhe'
  const turn=await app.runCommand(thread,{text})
  await t.waitFor(()=>assert.ok(events.some(e=>e.kind==='completed'&&e.turnId===turn&&e.status==='completed')))
  assert.deepEqual(fixture.frames().find(frame=>frame.method==='session/prompt')?.params,
    {sessionId:thread,prompt:[{type:'text',text}]})
  assert.ok(events.some(e=>e.kind==='item'&&e.item.kind==='text'&&e.item.text==='Revisão nativa concluída'))
  await app.send(thread,{text:'/review/arquivo absoluto'})
  await t.waitFor(()=>assert.equal(app.running,false))
  const next=fixture.frames().filter(frame=>frame.method==='session/prompt').at(-1)
  assert.deepEqual(next?.params.prompt,[{type:'text',text:'Instrução do chat',annotations:{audience:['assistant']}},
    {type:'text',text:'/review/arquivo absoluto'}])
})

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

test('ACPX-AGENT copilot usa acpx pelo fluxo padrão e conserva o perfil',{timeout:60000},async t=>{
  const cwd=await mkdtemp(join(tmpdir(),'mirai-acpx-copilot-'))
  const profile=join(cwd,'profile')
  const log=join(profile,'prompts.jsonl')
  const folder=join(profile,'session-state',oldId)
  await mkdir(folder,{recursive:true})
  await writeFile(log,'')
  await writeFile(join(folder,'events.jsonl'),JSON.stringify({
    type:'session.start',id:'start',data:{sessionId:oldId,context:{cwd}},
  })+'\n')
  const events:ProviderEvent[]=[]
  const make=providerRegistry().copilot
  assert.ok(make)
  assert.ok(make(cwd,()=>{},permissions) instanceof CopilotAcpx)
  const app=new CopilotAcpx(cwd,event=>events.push(event),permissions,async()=>({
    binary:process.execPath,command:process.execPath,prefix:[resolve('apps/service/test/fixtures/acpx-agent.mjs')],cwd,processCwd:cwd,
    env:{...process.env,COPILOT_HOME:profile,MIRAI_FIXTURE_ACPX_LOG:log,MIRAI_FIXTURE_ACPX_ID:oldId},fromWindows:false,
  }))
  t.after(async()=>{await app.close();await rm(cwd,{recursive:true,force:true,maxRetries:8,retryDelay:100})})
  assert.equal(await app.open(oldId,[],'Instruction for assistant',{strictResume:true}),oldId)
  const turn=await app.send(oldId,{text:'copilot profile'})
  await t.waitFor(()=>assert.ok(events.some(event=>event.kind==='completed'&&event.turnId===turn&&event.status==='completed')),{timeout:20000})
  assert.deepEqual(JSON.parse(await readFile(log,'utf8')),'copilot profile')
  const terminal=await app.prepareTerminal({threadId:oldId,title:'Copilot'})
  assert.equal(terminal.origin.profile,await realpath(profile))
  assert.deepEqual(terminal.args,[`--resume=${oldId}`,'--no-auto-update'])
  assert.equal((await app.readTerminalHistory(terminal.origin)).threadId,oldId)
})

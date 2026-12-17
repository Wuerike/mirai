import assert from 'node:assert/strict'
import test, { type TestContext } from 'node:test'
import { once } from 'node:events'
import { access,mkdir,mkdtemp,rm,writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Data } from '@mirai/contracts'
import { Claude } from '../src/providers/claude'
import type { ProviderEvent } from '../src/providers/provider'
import { openClaudeTransport } from '../src/providers/claudeTransport'
import { awaitAgentExit } from '../src/providers/provider'
import { claudeProgram } from './fixtures/claude-program'

const thread='9c52046e-818c-4d4d-898b-586762985755'
const tools=[{name:'mirai_file',description:'Arquivos da atividade',inputSchema:{type:'object',properties:{operation:{type:'string'}}}}]

async function terminalClaude(t: TestContext) {
  const cwd=await mkdtemp(join(tmpdir(),'mirai-claude-terminal-'))
  const config=join(cwd,'isolated'),folder=join(config,'projects',cwd.replace(/[^A-Za-z0-9]/g,'-'))
  await mkdir(folder,{recursive:true})
  const previous=process.env.CLAUDE_CONFIG_DIR
  process.env.CLAUDE_CONFIG_DIR=config
  t.after(()=>{if(previous===undefined)delete process.env.CLAUDE_CONFIG_DIR;else process.env.CLAUDE_CONFIG_DIR=previous})
  const source=async(path:string)=>({...await claudeProgram()(path),env:{...process.env,CLAUDE_CONFIG_DIR:config}})
  const clients:Claude[]=[]
  const create=()=>{const app=new Claude(cwd,()=>{},permissions,source);clients.push(app);return app}
  const app=create()
  t.after(async()=>{await Promise.all(clients.map(app=>app.close()));await rm(cwd,{recursive:true,force:true,maxRetries:8,retryDelay:100})})
  const row=(role:string,uuid:string,value:unknown,extra:Data={})=>({
    type:role,sessionId:thread,cwd,timestamp:'2026-12-16T19:00:00.000Z',uuid,
    message:{role,...(role==='assistant'?{id:uuid,stop_reason:'end_turn'}:{}),content:value},...extra,
  })
  const save=(rows:Data[])=>writeFile(join(folder,thread+'.jsonl'),rows.map(row=>JSON.stringify(row)).join('\n')+'\n')
  return {app,cwd,config,row,save,create}
}

test('MIRAI-SESSION-VIEW T10 Claude retoma o ID no perfil da abertura e importa o trecho final',async t=>{
  const {app,cwd,config,row,save,create}=await terminalClaude(t)
  const before=row('user','before','antes')
  await save([before])
  await app.open(thread)
  const plan=await app.prepareTerminal({threadId:thread,title:'Sessão'})
  assert.deepEqual(plan.args,['--resume',thread])
  assert.equal(plan.origin.cwd,cwd)
  assert.equal(plan.program.env.CLAUDE_CONFIG_DIR,config)
  await app.close()
  const text=(value:string)=>[{type:'text',text:value}]
  await save([before,row('user','compact','resumo automático',{isCompactSummary:true}),
    row('user','new-user','No terminal'),
    row('assistant','partial',text('parcial'),{message:{role:'assistant',id:'partial',stop_reason:null,content:text('parcial')}}),
    row('assistant','child',text('subagente'),{parent_tool_use_id:'tool'}),
    row('assistant','final',text('Resposta'))])
  const destination=create()
  const history=await destination.readTerminalHistory(plan.origin)
  assert.deepEqual(history.messages.map(m=>[m.id,m.role,m.text]),[
    ['new-user','user','No terminal'],['final','assistant','Resposta'],
  ])
  assert.equal(await destination.open(thread,[],undefined,{strictResume:true}),thread)
})

test('MIRAI-SESSION-VIEW T10 Claude mantém a reserva vazia e reabre sem prompt',async t=>{
  const {app,create}=await terminalClaude(t)
  const id=await app.open()
  const plan=await app.prepareTerminal({threadId:id,title:'Vazia'})
  assert.deepEqual(plan.args,['--session-id',id])
  assert.equal(plan.origin.checkpoint,null)
  await app.close()
  const destination=create()
  assert.deepEqual((await destination.readTerminalHistory(plan.origin)).messages,[])
  assert.equal(await destination.open(id,[],undefined,{strictResume:true}),id)
})

test('MIRAI-SESSION-VIEW T10 Claude rejeita perfil, conversa e corte divergentes',async t=>{
  const {app,row,save,create}=await terminalClaude(t)
  await save([row('user','before','antes')])
  await app.open(thread)
  const {origin}=await app.prepareTerminal({threadId:thread,title:'Sessão'})
  await app.close()
  const destination=create()
  await assert.rejects(destination.readTerminalHistory({...origin,profile:'outro'}),{issue:{code:'agentTerminalOriginUnavailable',args:[]}})
  await save([row('user','foreign','alheia',{sessionId:'other'})])
  await assert.rejects(destination.readTerminalHistory(origin),{issue:{code:'nativeHistoryUnverified',args:[]}})
  await save([row('user','new','sem âncora')])
  await assert.rejects(destination.readTerminalHistory(origin),{issue:{code:'nativeHistoryUnverified',args:[]}})
})

test('MIRAI-SESSION-VIEW T4 Claude confirma o fim do processo que carregou a sessão', async t=>{
  const wire=await openClaudeTransport(tmpdir(),{sessionId:thread},{
    event:()=>{},control:async()=>({}),tool:async()=>({text:'',success:false}),disconnected:()=>{},
  },claudeProgram())
  t.after(()=>wire.close())
  await awaitAgentExit(wire.closeAndWait())
  assert.ok(wire.child.exitCode!==null || wire.child.signalCode!==null)
})

test('MIRAI-SESSION-VIEW T4 informa quando a saída não foi confirmada', async ()=>{
  await assert.rejects(awaitAgentExit(new Promise(()=>{}),20),{
    issue:{code:'agentExitUnconfirmed',args:[]},
  })
})

test('PKT13 Claude correlaciona o turno concluído com o contexto e imagem recebidos',async t=>{
  const events:ProviderEvent[]=[]
  const app=new Claude(tmpdir(),event=>events.push(event),permissions,claudeProgram('handoff'))
  t.after(()=>app.close())
  const thread=await app.open()
  const turn=await app.send(thread,{text:'histórico',images:[{mediaType:'image/png',data:'eA=='}]})
  await until(()=>events.some(event=>event.kind==='completed'&&event.turnId===turn&&event.status==='completed'))
})

test('PKT13 Claude preserva a cota informada no desfecho da tentativa',async t=>{
  const events:ProviderEvent[]=[]
  const app=new Claude(tmpdir(),event=>events.push(event),permissions,claudeProgram('handoff'))
  t.after(()=>app.close())
  const thread=await app.open()
  const turn=await app.send(thread,{text:'cota'})
  await until(()=>events.some(event=>event.kind==='completed'&&event.turnId===turn&&event.status==='failed'&&event.rejection==='quota'))
})

test('PKT13 Claude separa perda de processo de conclusão do contexto',async t=>{
  const events:ProviderEvent[]=[]
  const app=new Claude(tmpdir(),event=>events.push(event),permissions,claudeProgram('handoff'))
  t.after(()=>app.close())
  const thread=await app.open()
  await app.send(thread,{text:'desconectar'})
  await until(()=>events.some(event=>event.kind==='disconnected'))
  assert.equal(events.some(event=>event.kind==='completed'),false)
})

test('PKT04 Claude expõe somente níveis anunciados pelo modelo', async t=>{
  const app=new Claude(tmpdir(),()=>{},permissions,claudeProgram('effort'))
  t.after(()=>app.close())
  await app.open()
  assert.deepEqual(await app.models(),[
    {value:'fixture-model',displayName:'Modelo Fixture',description:'',efforts:['low','high']},
    {value:'quick',displayName:'Rápido',description:''},
  ])
})

test('PKT04 Claude aplica esforço ao processo da sessão existente', async t=>{
  const app=new Claude(tmpdir(),()=>{},permissions,claudeProgram('effort'))
  t.after(()=>app.close())
  await app.open()
  await app.setEffort('low')
  assert.equal(app.running,false)
})

test('PKT04 Claude abre destino retomado com o nível recém selecinado', async t=>{
  const cwd=await mkdtemp(join(tmpdir(),'mirai-claude-effort-'))
  const folder=join(cwd,'projects',cwd.replace(/[^A-Za-z0-9]/g,'-'))
  await mkdir(folder,{recursive:true})
  await writeFile(join(folder,thread+'.jsonl'),JSON.stringify({type:'user',sessionId:thread,cwd,
    uuid:'e15ce4e3-3a74-43c6-b345-1f557c42c3ad',parentUuid:null,message:{role:'user',content:'Pedido anterior'}})+'\n')
  const previous=process.env.CLAUDE_CONFIG_DIR
  process.env.CLAUDE_CONFIG_DIR=cwd
  const app=new Claude(cwd,()=>{},permissions,claudeProgram('effort-resume'))
  t.after(async()=>{
    app.close()
    if(previous===undefined)delete process.env.CLAUDE_CONFIG_DIR;else process.env.CLAUDE_CONFIG_DIR=previous
    await rm(cwd,{recursive:true,force:true,maxRetries:8,retryDelay:100})
  })
  assert.equal(await app.open(thread,[],undefined,{effort:'high'}),thread)
})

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

test('PACK Claude retoma o ID gravado e conserva anexos, comandos, modelos',async t=>{
  const cwd=await mkdtemp(join(tmpdir(),'mirai-claude-resume-'))
  const config=join(cwd,'profile'),folder=join(config,'projects',cwd.replace(/[^A-Za-z0-9]/g,'-'))
  await mkdir(folder,{recursive:true})
  const oldMessage='e15ce4e3-3a74-43c6-b345-1f557c42c3ad'
  await writeFile(join(folder,thread+'.jsonl'),JSON.stringify({type:'user',sessionId:thread,cwd,uuid:oldMessage,parentUuid:null,
    message:{role:'user',content:'Pedido anterior'}})+'\n')
  const previous=process.env.CLAUDE_CONFIG_DIR
  process.env.CLAUDE_CONFIG_DIR=config
  t.after(()=>{if(previous===undefined)delete process.env.CLAUDE_CONFIG_DIR;else process.env.CLAUDE_CONFIG_DIR=previous})
  const events:ProviderEvent[]=[]
  const app=new Claude(cwd,event=>events.push(event),permissions,claudeProgram('resume'))
  t.after(async()=>{app.close();await rm(cwd,{recursive:true,force:true,maxRetries:8,retryDelay:100})})
  assert.equal(await app.open(thread,[], 'Instruções do Mirai', {strictResume:true,model:'fixture-model'}),thread)
  assert.equal((await app.history(thread))[0]?.id,oldMessage)
  assert.deepEqual(await app.models(),[{value:'fixture-model',displayName:'Modelo Fixture',description:''}])
  assert.deepEqual(await app.commands(),[{name:'compact',description:'Compactar',argumentHint:''}])
  await app.setModel('second-model')
  await app.setAccess('ask-for-approval',true,'Nova permissão')
  const turn=await app.send(thread,{text:'/compact',images:[{mediaType:'image/png',data:'eA=='}]})
  await until(()=>events.some(event=>event.kind==='completed'&&event.turnId===turn))
  assert.equal(events.findLast(e=>e.kind==='item'&&e.item.kind==='text'&&e.item.text==='Resumido')?.threadId,thread)
})

async function claudeCommands(t:import('node:test').TestContext){
  const cwd=await mkdtemp(join(tmpdir(),'mirai-claude-commands-'))
  const events:ProviderEvent[]=[]
  const approvals:{turn?:string;tool:string}[]=[]
  const app=new Claude(cwd,event=>events.push(event),{...permissions,ask:async(turn,ask)=>{
    approvals.push({turn,tool:ask.tool})
    return {decision:'deny'}
  }},claudeProgram('commands'))
  t.after(async()=>{await app.close();await rm(cwd,{recursive:true,force:true,maxRetries:8,retryDelay:100})})
  const id=await app.open()
  return {app,id,events,approvals}
}

test('MIRAI-SESSION-VIEW T15 Claude acompanha o catálogo da sessão sem iniciar turno',async t=>{
  const {app,id,events}=await claudeCommands(t)
  assert.deepEqual(await app.commands(),[{name:'compact',description:'Compactar',argumentHint:''}])
  await app.refreshCommands()
  await until(()=>events.some(e=>e.kind==='commandsChanged'))
  assert.deepEqual(await app.commands(),[{name:'review',description:'Revisão nativa',argumentHint:'arquivo'}])
  assert.deepEqual(app.terminalCommands().map(c=>c.name),['clear'])
  assert.deepEqual(events.map(e=>[e.kind,e.threadId]),[['commandsChanged',id]])
})

test('MIRAI-SESSION-VIEW T15 Claude exibe a saída do comando nativo e o texto comum',async t=>{
  const {app,id,events,approvals}=await claudeCommands(t)
  await app.refreshCommands()
  await until(()=>events.some(e=>e.kind==='commandsChanged'))
  const native=await app.runCommand(id,{text:'/review   "arquivo de teste.md"'})
  await until(()=>events.some(e=>e.kind==='completed'&&e.turnId===native&&e.status==='completed'))
  const ordinary=await app.send(id,{text:'/review/arquivo comum'})
  await until(()=>events.some(e=>e.kind==='completed'&&e.turnId===ordinary&&e.status==='completed'))
  assert.deepEqual(events.flatMap(e=>e.kind==='item'&&e.item.kind==='text'?[[e.turnId,e.item.text]]:[]),
    [[native,'Validação nativa'],[ordinary,'Resposta de texto comum']])
  assert.deepEqual(approvals,[{turn:native,tool:'Bash'}])
})

test('PACK Claude não abre substituta e isola resumo sem ferramentas',async t=>{
  const cwd=await mkdtemp(join(tmpdir(),'mirai-claude-summary-'))
  const marker=join(cwd,'processo-iniciado')
  const missing=new Claude(cwd,()=>{},permissions,async path=>({
    ...await claudeProgram()(path),env:{...process.env,CLAUDE_CONFIG_DIR:join(cwd,'perfil-vazio')},
    prefix:['-e','require("node:fs").writeFileSync(process.argv[1], "iniciado")',marker,'--'],
  }))
  await assert.rejects(missing.open(thread,[],undefined,{strictResume:true}),
    {issue:{code:'claudeConversationUnavailableForResume',args:[]}})
  await assert.rejects(access(marker),{code:'ENOENT'})
  const events:ProviderEvent[]=[]
  const summary=new Claude(cwd,event=>events.push(event),undefined,claudeProgram('summary'))
  t.after(async()=>{summary.close();await rm(cwd,{recursive:true,force:true,maxRetries:8,retryDelay:100})})
  const id=await summary.open(undefined,tools,'Resumo isolado',{summary:true})
  await summary.send(id,{text:'Resuma'})
  await until(()=>events.some(e=>e.kind==='completed'))
  assert.equal(events.some(e=>e.kind==='tool'),false)
  assert.ok(events.some(e=>e.kind==='item'&&e.item.kind==='text'&&e.item.text==='Resumido'))
})

const permissions={mode:'ask-for-approval' as const,mediated:false,ask:async()=>({decision:'deny' as const})}
async function until(condition:()=>boolean){
  for(let i=0;i<100;i++){
    if(condition())return
    await new Promise(r=>setTimeout(r,20))
  }
  assert.fail('O cliente não concluiu o turno')
}

test('PICKER-C58 Claude confirma pelo desfecho nativo ligado ao prompt',async t=>{
  const cwd=await mkdtemp(join(tmpdir(),'mirai-claude-receipt-'))
  const folder=join(cwd,'projects',cwd.replace(/[^A-Za-z0-9]/g,'-'))
  await mkdir(folder,{recursive:true})
  const previous=process.env.CLAUDE_CONFIG_DIR
  process.env.CLAUDE_CONFIG_DIR=cwd
  const app=new Claude(cwd,()=>{},permissions,claudeProgram('effort-resume'))
  t.after(async()=>{
    app.close()
    if(previous===undefined)delete process.env.CLAUDE_CONFIG_DIR
    else process.env.CLAUDE_CONFIG_DIR=previous
    await rm(cwd,{recursive:true,force:true,maxRetries:8,retryDelay:100})
  })
  const marker='Mirai handoff receipt\n',user='prompt-uuid'
  const rows:Data[]=[{type:'user',sessionId:thread,cwd,uuid:user,parentUuid:null,message:{role:'user',content:marker+'contexto'}}]
  const log=join(folder,thread+'.jsonl')
  const save=()=>writeFile(log,rows.map(row=>JSON.stringify(row)).join('\n')+'\n')
  await save()
  await app.open(thread,[],undefined,{effort:'high'})
  assert.equal(await app.findHandoffReceipt(thread,marker,user),undefined)
  rows.push({type:'assistant',sessionId:thread,cwd,uuid:'unrelated',parentUuid:'outro',
    message:{id:'message-unrelated',role:'assistant',content:[{type:'text',text:'Outra resposta'}],stop_reason:'end_turn'}})
  await save()
  assert.equal(await app.findHandoffReceipt(thread,marker,user),undefined)
  rows.push({type:'assistant',sessionId:thread,cwd,uuid:'confirmed',parentUuid:user,
    message:{id:'message-confirmed',role:'assistant',content:[{type:'text',text:'Recebido'}],stop_reason:'end_turn'}})
  await save()
  assert.equal(await app.findHandoffReceipt(thread,marker,user),'confirmed')
  assert.equal(await app.findHandoffReceipt(thread,marker,'wrong-turn'),undefined)
})

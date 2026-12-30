import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import test, { type TestContext } from 'node:test'
import { appError, command, composerCommand, skillReference, type Data } from '@mirai/contracts'
import { liveTerminalCount } from '../src/environment/terminal'
import { Claude } from '../src/providers/claude'
import { CodexComposerData } from '../src/providers/codexComposer'
import type { Content, NativeCommand } from '../src/providers/provider'
import { enqueue, queued } from '../src/sessions/queue'
import { readImages, saveImages } from '../src/sessions/attachments'
import { fixture, fixtureProviders } from './fixtures/sessions'

async function nativeCommandFixture(t:TestContext){
  const providers=fixtureProviders(),base=providers.claude!
  const sent:{provider:string;thread:string;text:string;route:'native'|'text'}[]=[]
  const catalogues:Record<'claude'|'codex',()=>Promise<NativeCommand[]>>={
    claude:async()=>[{name:'review',description:'Revisão Claude',argumentHint:'alvo'}],
    codex:async()=>[{name:'review',description:'Revisão Codex',argumentHint:'arquivo'}],
  }
  const notify:Partial<Record<'claude'|'codex',()=>void>>={}
  for(const name of ['claude','codex'] as const){
    providers[name]=(cwd,emit,permissions)=>{
      const provider=base(cwd,emit,permissions)
      const open=provider.open.bind(provider)
      return Object.assign(provider,{
        open:async (...args:Parameters<typeof provider.open>)=>{
          const thread=await open(...args)
          notify[name]=()=>emit({kind:'commandsChanged',threadId:thread})
          return thread
        },
        models:async()=>[],
        nativeCommands:{
          list:()=>catalogues[name](),supportsImages:true,
          execute:async(thread:string,{text}:Content)=>{sent.push({provider:name,thread,text,route:'native'});return randomUUID()},
        },
        send:async(thread:string,{text}:Content)=>{sent.push({provider:name,thread,text,route:'text'});return randomUUID()},
      })
    }
  }
  const f=await fixture(t,{providers})
  const codex=(target=f.first)=>f.call('chat.configure',target,{provider:'codex',model:'default'})
  return {...f,catalogues,sent,notify,codex}
}

test('ERR-04 envia comando homônimo ao provider ativo',async t=>{
  const {call,chats,first,create,codex,sent}=await nativeCommandFixture(t)
  const second=await create()
  await codex(second)
  await call('chat.send',first,{text:'/review relatorio'})
  await call('chat.send',second,{text:'/review  "outro arquivo" aussi'})
  assert.deepEqual(sent,[
    {provider:'claude',thread:chats.session(first).thread_id,text:'/review relatorio',route:'native'},
    {provider:'codex',thread:chats.session(second).thread_id,text:'/review  "outro arquivo" aussi',route:'native'},
  ])
})

test('CMD-10 envia caminhos absolutos como texto',async t=>{
  const {call,chats,first,sent,catalogues}=await nativeCommandFixture(t)
  const paths=['/review/equipe/pedido.txt','Leia /tmp/saida.log','/var/lib/relatorio.json é o arquivo que quero discutir']
  await call('chat.send',first,{text:paths[0]})
  catalogues.claude=async()=>{throw appError('agentInvalidReply','Claude Code')}
  await assert.rejects(call('chat.commands',first),{issue:{code:'agentInvalidReply',args:['Claude Code']}})
  for(const text of paths.slice(1))await call('chat.send',first,{text})
  assert.deepEqual(sent,paths.map(text=>({
    provider:'claude',thread:chats.session(first).thread_id,text,route:'text',
  })))
})

test('T17 recusa o catálogo concluído após troca de provider',async t=>{
  const {call,first,codex,catalogues}=await nativeCommandFixture(t)
  let release!:()=>void,entered!:()=>void
  const ready=new Promise<void>(resolve=>{entered=resolve})
  catalogues.claude=async()=>{
    await new Promise<void>(resolve=>{release=resolve;entered()})
    return [{name:'review',description:'Resposta antiga',argumentHint:''}]
  }
  const stale=call('chat.commands',first)
  const rejected=assert.rejects(stale,{issue:{code:'agentNativeCommandContextChanged',args:[]}})
  await ready
  await codex()
  const current=await call('chat.commands',first)
  release()
  await rejected
  assert.equal((current.context as Data).provider,'codex')
  assert.deepEqual((current.commands as NativeCommand[]).find(c=>c.name==='review'),
    {name:'review',description:'Revisão Codex',argumentHint:'arquivo'})
})

test('T17 vincula lista vazia e atualização à geração da conexão',async t=>{
  const {call,first,store,catalogues,notify}=await nativeCommandFixture(t)
  assert.equal((await call('chat.commands',first,{connect:false})).status,'loading')
  catalogues.claude=async()=>[]
  const empty=await call('chat.commands',first)
  assert.equal(empty.status,'empty')
  assert.equal(typeof (empty.context as Data).connectionId,'string')
  catalogues.claude=async()=>[{name:'review',description:'Revisão nova',argumentHint:'novo argumento'}]
  notify.claude!()
  const updated=await call('chat.commands',first)
  assert.equal(updated.status,'ready')
  assert.deepEqual(updated.context,empty.context)
  assert.deepEqual(store.events(0).findLast(e=>e.kind==='chat.commands.changed')?.payload.context,updated.context)
})

test('Os painéis respeitam o agente e não capturam caminhos, menções ou comandos de projeto',()=>{
  for(const provider of ['claude','copilot','opencode','antigravity'] as const){
    for(const name of ['plan','goal','rename','logout','compact','clear','resume','new'])
      assert.equal(composerCommand(provider,' / '+name.toUpperCase()+' alvo'),'blocked')
    for(const panel of ['skills','status','model'])
      assert.deepEqual(composerCommand(provider,'/'+panel),{panel})
    for(const text of ['/review arquivo','/equipe/plan','/clear/arquivo','Leia /goal','/skills-local'])
      assert.equal(composerCommand(provider,text),undefined)
  }
  assert.equal(composerCommand('copilot','/allow-all'),'blocked')
  assert.equal(composerCommand('copilot','/session rename outro'),'arguments')
  assert.equal(composerCommand('copilot','/mcp list'),undefined)
  assert.equal(composerCommand('copilot','/mcp show docs'),undefined)
  assert.equal(composerCommand('copilot','/mcp show docs\n/mcp enable outro'),'arguments')
  assert.equal(composerCommand('claude','/remote-control'),'blocked')
  assert.equal(composerCommand('claude','/update-config'),'blocked')
  assert.deepEqual(composerCommand('claude','/effort'),{panel:'model'})
  assert.deepEqual(composerCommand('codex','/mcp reconnect'),{panel:'mcp',reconnect:true})
  assert.deepEqual(composerCommand('opencode','/mcps'),{panel:'mcp'})
  for(const provider of ['codex','opencode','antigravity','claude','copilot'] as const)
    for(const panel of ['mcp','skills','model','status'])assert.deepEqual(composerCommand(provider,'/'+panel),{panel})
})

test('CMD-06 bloqueia alterações de sessão antes do envio, mesmo fora do menu',async t=>{
  const {call,scope,first,create,store,chats,catalogues,sent}=await nativeCommandFixture(t)
  const ended=await create()
  await call('chat.send',ended,{text:'Conversa anterior da atividade'})
  await call('session.end',ended)
  const names=['new','clear','resume']
  catalogues.claude=async()=>[]
  assert.deepEqual((await call('chat.commands',first,{connect:false})).commands,[])
  assert.deepEqual((await call('chat.commands',first)).commands,[])
  await call('chat.send',first,{text:'Conversa em andamento'})
  const thread=chats.session(first).thread_id
  assert.ok(thread)
  const endedAt=chats.session(ended,true).ended_at
  const endedThread=chats.session(ended,true).thread_id
  assert.ok(endedAt&&endedThread)
  const originalHistory=store.events(0).filter(event=>event.kind==='chat.message')
  const tabs=await call('tabs.read',scope)
  const resets=store.events(0).filter(event=>event.kind==='session.reset')
  const originalSends=sent.length

  for(const advertised of [false,true]){
    if(advertised)catalogues.claude=async()=>names.map(name=>({name,description:'Nativo '+name,argumentHint:''}))
    assert.deepEqual((await call('chat.commands',first)).commands,[])
    for(const name of names)await assert.rejects(call('chat.send',first,{text:'/'+name}),
      {issue:{code:'agentNativeCommandUnavailable',args:[]}})
  }
  assert.equal(sent.length,originalSends)
  assert.deepEqual(store.events(0).filter(event=>event.kind==='chat.message'),originalHistory)
  assert.equal(liveTerminalCount(store),0)
  assert.equal(chats.session(first).thread_id,thread)
  assert.equal(chats.session(first).conversation,first.conversationId)
  assert.equal(chats.session(ended,true).thread_id,endedThread)
  assert.equal(chats.session(ended,true).ended_at,endedAt)
  assert.deepEqual(await call('tabs.read',scope),tabs)
  assert.deepEqual(store.events(0).filter(event=>event.kind==='session.reset'),resets)
  assert.deepEqual(store.events(0).filter(event=>event.kind==='chat.message').slice(0,originalHistory.length),originalHistory)
})

test('T26 lê catálogo enquanto a conexão reserva o primeiro ID',async t=>{
  const {call,first}=await nativeCommandFixture(t)
  let reserve!:()=>void
  const reserved=new Promise<void>(resolve=>{reserve=resolve})
  t.mock.method(Claude.prototype,'open',async()=>{
    await reserved
    return 'first-native-command-thread'
  })
  const firstRead=call('chat.commands',first)
  const duplicate=call('chat.commands',first)
  reserve()
  const [original,current]=await Promise.all([firstRead,duplicate])
  assert.equal((original.context as Data).threadId,'first-native-command-thread')
  assert.deepEqual(current.context,original.context)
  assert.deepEqual(current.commands,original.commands)
})

test('Fila preserva o texto ao recusar edição ou retomada de comando reservado',async t=>{
  const {store,call,first,sent}=await nativeCommandFixture(t)
  store.sql.prepare("INSERT INTO chat_queue VALUES('q',?,?,'op','texto','[]',0,1,1)").run(first.sessionId!,first.conversationId!)
  const unavailable={issue:{code:'agentNativeCommandUnavailable',args:[]}}
  for(const text of ['/clear','/status','/new[mirai-skill=local]']){
    await assert.rejects(call('chat.queue.edit',first,{id:'q',text}),unavailable)
    assert.equal(queued(store,first)[0].text,'texto')
  }
  // A profile from an older build can already contain a reserved command.
  store.sql.prepare("UPDATE chat_queue SET text='/clear' WHERE id='q'").run()
  await assert.rejects(call('chat.queue.sendNow',first,{id:'q'}),unavailable)
  await call('chat.queue.resume',first)
  await t.waitFor(()=>assert.equal(queued(store,first)[0]?.paused,true))
  assert.equal(queued(store,first)[0].text,'/clear')
  assert.equal(sent.length,0)
  assert.equal(store.events(0).some(e=>e.kind==='chat.message'||e.kind==='chat.failed'),false)
  await call('chat.queue.edit',first,{id:'q',text:'/review arquivo'})
  await call('chat.queue.resume',first)
  await t.waitFor(()=>assert.equal(sent[0]?.route,'native'))
  assert.equal(sent[0].text,'/review arquivo')
  assert.deepEqual(queued(store,first),[])
})

test('Fila revalida uma edição feita durante a consulta de comandos',async t=>{
  const {store,call,first,sent,catalogues}=await nativeCommandFixture(t)
  store.sql.prepare("INSERT INTO chat_queue VALUES('q',?,?,'op','/review antigo','[]',0,1,1)").run(first.sessionId!,first.conversationId!)
  let entered!:()=>void,release!:(commands:NativeCommand[])=>void
  const started=new Promise<void>(resolve=>{entered=resolve})
  const done=new Promise<NativeCommand[]>(resolve=>{release=resolve})
  catalogues.claude=()=>{entered();return done}
  await call('chat.queue.resume',first)
  await started
  try {
    await call('chat.queue.edit',first,{id:'q',text:'texto atualizado'})
  } finally {
    release([{name:'review',description:'',argumentHint:''}])
  }
  await t.waitFor(()=>assert.equal(sent.length,1))
  assert.equal(sent[0].text,'texto atualizado')
  assert.equal(sent[0].route,'text')
  assert.deepEqual(store.events(0).filter(e=>e.kind==='chat.message').map(e=>e.payload.text),['texto atualizado'])
})

test('Comando com imagem incompatível preserva histórico e fila até a correção',async t=>{
  const providers=fixtureProviders()
  const base=providers.copilot!
  providers.copilot=(...args)=>Object.assign(base(...args),{
    open:async()=>randomUUID(),
    commands:async()=>[{name:'review',description:'',argumentHint:''}],
    send:async()=>randomUUID(),
  })
  const {store,call,create}=await fixture(t,{providers})
  const target=await create({provider:'copilot'})
  const images=[{name:'captura.png',data:'iVBORw0KGgo='}]
  const error={issue:{code:'agentNativeCommandImagesUnavailable',args:[]}}
  await assert.rejects(call('chat.send',target,{text:'/review',images}),error)
  assert.equal(store.sql.prepare('SELECT 1 FROM chat_attachments').get(),undefined)
  const attachments=saveImages(store,target.sessionId!,readImages(images))
  enqueue(store,command('chat.send',target),'/review',false,attachments)
  const [item]=queued(store,target)
  await assert.rejects(call('chat.queue.sendNow',target,{id:item.id}),error)
  await call('chat.queue.resume',target)
  await t.waitFor(()=>assert.equal(queued(store,target)[0]?.paused,true))
  assert.deepEqual(queued(store,target),[{...item,paused:true}])
  assert.equal(store.events(0).some(event=>event.kind==='chat.message'||event.kind==='chat.failed'),false)
  await call('chat.queue.edit',target,{id:item.id,text:'texto comum'})
  await call('chat.queue.resume',target)
  await t.waitFor(()=>assert.equal(queued(store,target).length,0))
  assert.deepEqual(store.events(0).filter(e=>e.kind==='chat.message').map(e=>e.payload.text),['texto comum'])
})

test('Skill removida antes da entrega preserva a mensagem nos três caminhos de envio',async t=>{
  const providers=fixtureProviders()
  const text=skillReference('docs','/skills/docs/SKILL.md')
  const catalog=new CodexComposerData({request:async()=>({data:[]})},'thread','dir','local')
  providers.codex=(...args)=>Object.assign(providers.claude!(...args),{
    preparePrompt:(draft:string)=>catalog.prompt(draft),
  })
  const {store,call,create,sent}=await fixture(t,{providers})
  const target=await create({provider:'codex'})
  const missing={issue:{code:'codexSkillUnavailable',args:['docs']}}
  await assert.rejects(call('chat.send',target,{text}),missing)
  enqueue(store,command('chat.send',target),text,true)
  const [item]=queued(store,target)
  await assert.rejects(call('chat.queue.sendNow',target,{id:item.id}),missing)
  await call('chat.queue.resume',target)
  await t.waitFor(()=>assert.equal(queued(store,target)[0]?.paused,true))
  assert.deepEqual(queued(store,target),[{...item,paused:true}])
  assert.equal(store.events(0).some(e=>e.kind==='chat.message'||e.kind==='chat.failed'),false)
  assert.equal(sent.length,0)
  await call('chat.queue.edit',target,{id:item.id,text:'texto comum'})
  await call('chat.queue.resume',target)
  await t.waitFor(()=>assert.equal(sent[0]?.text,'texto comum'))
})

test('Sugestões de comandos distinguem catálogo malformado de lista vazia e permitem nova consulta',async t=>{
  const {call,first,catalogues,sent}=await nativeCommandFixture(t)
  catalogues.claude=async()=>[{name:'bad name',description:'SECRET',argumentHint:''}]
  await assert.rejects(call('chat.commands',first),{issue:{code:'agentInvalidReply',args:['Claude Code']}})
  catalogues.claude=async()=>[{name:'tools/review',description:'Review',argumentHint:''}]
  assert.equal((await call('chat.commands',first,{refresh:true})).status,'ready')
  assert.equal(sent.length,0)
})

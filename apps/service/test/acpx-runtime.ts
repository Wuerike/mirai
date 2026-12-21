import assert from 'node:assert/strict'
import { access,mkdtemp,readFile,rm,writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join,resolve } from 'node:path'
import test,{type TestContext} from 'node:test'
import { AcpxConversation } from '../src/providers/acpx'
import type { Permissions,ProviderEvent } from '../src/providers/provider'
import type { Answer } from '../src/sessions/requests'

async function fixture(t:TestContext){
  const cwd=await mkdtemp(join(tmpdir(),'mirai-acpx-test-'))
  const events:ProviderEvent[]=[]
  const listeners=new Set<(event:ProviderEvent)=>void>()
  const clients:AcpxConversation[]=[]
  const create=(permissions?:Permissions)=>{
    const app=new AcpxConversation(cwd,'copilot',event=>{
      events.push(event)
      for(const listener of listeners)listener(event)
    },()=>({cwd,argv:[process.execPath,resolve('apps/service/test/fixtures/acpx-agent.mjs')]}),permissions)
    clients.push(app)
    return app
  }
  function next(predicate:(event:ProviderEvent)=>boolean){
    const present=events.find(predicate)
    if(present)return Promise.resolve(present)
    return new Promise<ProviderEvent>(resolve=>{
      const listener=(event:ProviderEvent)=>{if(predicate(event)){listeners.delete(listener);resolve(event)}}
      listeners.add(listener)
    })
  }
  t.after(async()=>{
    await Promise.all(clients.map(app=>app.close()))
    await rm(cwd,{force:true,recursive:true,maxRetries:5,retryDelay:100})
  })
  return {create,events,next,cwd}
}

const done=(turn:string)=>(event:ProviderEvent)=>event.turnId===turn&&event.kind==='completed'
const finalText=(f:Awaited<ReturnType<typeof fixture>>,turn:string)=>f.events.flatMap(event=>
  event.kind==='item'&&event.turnId===turn&&event.item.kind==='text'&&!event.item.streaming?[event.item.text]:[]).join('')

function deferred<T>(){
  let resolve!:(value:T)=>void
  const promise=new Promise<T>(finish=>{resolve=finish})
  return {promise,resolve}
}

test('ACPX-02 entrega texto e ferramentas na sessão de origem',{timeout:30000},async t=>{
  const f=await fixture(t), app=f.create(), thread=await app.open()
  const turn=await app.send(thread,{text:'trace'})
  assert.deepEqual(await app.commands(),[{name:'inspect',description:'Inspect',argumentHint:'path'}])
  const release=join(f.cwd,'release-trace')
  await t.waitFor(()=>{
    assert.ok(f.events.some(event=>event.kind==='item'&&event.turnId===turn&&event.item.kind==='text'&&
      event.item.streaming&&event.item.text==='fixture: '))
    assert.ok(f.events.some(event=>event.kind==='item'&&event.turnId===turn&&event.item.kind==='tool'&&
      event.item.state==='running'))
    assert.ok(!f.events.some(done(turn)))
  },{timeout:5000}).finally(()=>writeFile(release,''))
  const result=await f.next(done(turn))
  assert.equal(result.kind==='completed'&&result.status,'completed')
  const items=f.events.filter(event=>event.kind==='item')
  assert.ok(items.every(event=>event.threadId===thread&&event.turnId===turn))
  const tools=items.flatMap(event=>event.item.kind==='tool'?[event]:[])
  assert.equal(tools.length,2)
  assert.deepEqual(tools.map(event=>event.item.itemId),[tools[0].item.itemId,tools[0].item.itemId])
  assert.equal(tools[1].item.kind==='tool'&&tools[1].item.state,'completed')
  assert.equal(tools[1].output,'file body')
  assert.ok(items.some(event=>event.item.kind==='text'&&!event.item.streaming&&event.item.text==='fixture: trace'))
})

test('ACPX-03 envia a imagem no turno correspondente',{timeout:30000},async t=>{
  const f=await fixture(t), app=f.create(), thread=await app.open()
  const images=[{mediaType:'image/png',data:'aW1hZ2U='},{mediaType:'image/jpeg',data:'c2VndW5kYQ=='}]
  const turn=await app.send(thread,{text:'image',images})
  await f.next(done(turn))
  assert.deepEqual(JSON.parse(finalText(f,turn)),images.map(image=>[image.mediaType,image.data]))
  assert.ok(f.events.filter(event=>event.kind==='item').every(event=>event.threadId===thread&&event.turnId===turn))
})

test('ACPX-ERR-01 isola texto, ferramenta e catálogo de outro vínculo',{timeout:30000},async t=>{
  const f=await fixture(t),app=f.create(),thread=await app.open()
  const initial=await app.commands()
  assert.deepEqual(initial.map(command=>command.name),['inspect'])
  const turn=await app.send(thread,{text:'foreign-update'})
  await f.next(done(turn))
  assert.equal(finalText(f,turn),'active text')
  assert.ok(f.events.every(event=>event.kind!=='item'||event.item.kind!=='tool'))
  assert.deepEqual(await app.commands(),initial)
})

test('ACPX-04 cancela o turno ativo e publica o desfecho',{timeout:30000},async t=>{
  const f=await fixture(t), app=f.create(), thread=await app.open()
  const turn=await app.send(thread,{text:'hold'})
  await f.next(event=>event.kind==='item'&&event.turnId===turn)
  await app.interrupt()
  const result=await f.next(done(turn))
  assert.equal(result.kind==='completed'&&result.status,'interrupted')
  assert.equal(app.running,false)
})

test('ACPX-05 distingue fila de envio ao turno ativo',{timeout:30000},async t=>{
  const f=await fixture(t), app=f.create(), thread=await app.open()
  const turn=await app.send(thread,{text:'hold'})
  await f.next(event=>event.kind==='item'&&event.turnId===turn)
  await assert.rejects(app.send(thread,{text:'later'}),/turno|turn/i)
  assert.equal(await app.send(thread,{text:'now'},{priority:'now'}),turn)
  await f.next(done(turn))
  assert.ok(f.events.some(event=>event.kind==='item'&&event.turnId===turn&&event.item.kind==='text'&&
    event.item.text.includes('steered: now')))
  assert.equal(f.events.some(event=>event.kind==='item'&&event.item.kind==='text'&&event.item.text.includes('later')),false)
  assert.equal(f.events.filter(event=>event.kind==='started').length,1)
})

test('ACPX-06 retoma as opções confirmadas de modelo e esforço',{timeout:30000},async t=>{
  const f=await fixture(t), app=f.create(), thread=await app.open()
  await app.setModel('model-b')
  await app.setEffort('high')
  await app.close()
  const resumed=f.create()
  assert.equal(await resumed.open(thread,[],'',{model:'model-b',effort:'high',strictResume:true}),thread)
  const turn=await resumed.send(thread,{text:'choices'})
  await f.next(done(turn))
  assert.ok(f.events.some(event=>event.kind==='item'&&event.turnId===turn&&event.item.kind==='text'&&
    event.item.text==='model-b high'))
})

test('ACPX-POL-01 impede edição e comando sem aprovação',{timeout:40000},async t=>{
  const f=await fixture(t)
  const approvals=new Map<string,ReturnType<typeof deferred<Answer>>>()
  const received=new Map<string,ReturnType<typeof deferred<string|undefined>>>()
  for(const tool of ['Edit','Bash']){
    approvals.set(tool,deferred())
    received.set(tool,deferred())
  }
  const app=f.create({mode:'ask-for-approval',mediated:false,ask:(turn,ask)=>{
    received.get(ask.tool)?.resolve(turn)
    return approvals.get(ask.tool)?.promise??Promise.resolve({decision:'deny'})
  }})
  const thread=await app.open()
  for(const [operation,tool,decision] of [['write','Edit','deny'],['execute','Bash','allow']] as const){
    const turn=await app.send(thread,{text:operation})
    assert.equal(await received.get(tool)?.promise,turn)
    const file=join(f.cwd,operation)
    await assert.rejects(access(file),{code:'ENOENT'})
    approvals.get(tool)?.resolve({decision})
    await f.next(done(turn))
    if(decision==='deny'){
      await assert.rejects(access(file),{code:'ENOENT'})
      assert.equal(finalText(f,turn),'denied')
    }else{
      assert.equal(await readFile(file,'utf8'),operation)
      assert.equal(finalText(f,turn),'allowed')
    }
  }
})

test('ACPX-POL-02 devolve a resposta à pergunta de origem',{timeout:40000},async t=>{
  const f=await fixture(t), responded=deferred<Answer>(), received=deferred<string|undefined>()
  const app=f.create({mode:'ask-for-approval',mediated:false,ask:(turn,ask)=>{
    assert.equal(ask.kind,'question')
    assert.deepEqual(ask.questions?.map(q=>[q.question,q.multiSelect]),[['level',false],['formats',true]])
    received.resolve(turn)
    return responded.promise
  }})
  const thread=await app.open(),turn=await app.send(thread,{text:'form'})
  assert.equal(await received.promise,turn)
  responded.resolve({decision:'answer',answers:{level:'2',formats:'a, b, text'},selections:{level:['2'],formats:['a, b','text']}})
  await f.next(done(turn))
  assert.deepEqual(JSON.parse(finalText(f,turn)),{action:'accept',content:{level:2,formats:['a, b','text']}})
})

test('ACPX-POL-03 restringe ferramentas à atividade autorizada',{timeout:40000},async t=>{
  const f=await fixture(t)
  const app=f.create({mode:'ask-for-approval',mediated:false,ask:async()=>({decision:'deny'})})
  const thread=await app.open(undefined,[{name:'mirai_file',description:'Active workspace file',inputSchema:{type:'object'}}])
  const turn=await app.send(thread,{text:'mcp'})
  const call=await f.next(event=>event.kind==='tool')
  assert.equal(call.threadId,thread)
  assert.equal(call.turnId,turn)
  assert.equal(call.kind==='tool'&&call.tool,'mirai_file')
  assert.deepEqual(call.kind==='tool'&&call.args,{path:'./note.txt'})
  if(call.kind==='tool')app.toolResult(call.requestId,'activity authorized',true)
  await f.next(done(turn))
  assert.equal(f.events.filter(event=>event.kind==='tool').length,1)
  assert.deepEqual(JSON.parse(finalText(f,turn)),{outside:-32601,inside:{isError:false,content:[{type:'text',text:'activity authorized'}]}})
})

test('ACPX-POL-04 aplica a mudança de acesso às operações seguintes',{timeout:40000},async t=>{
  const f=await fixture(t), pending=deferred<Answer>(), asked=deferred<void>()
  const permissions:Permissions={mode:'full-access',mediated:false,ask:async()=>{
    if(permissions.mode==='ask-for-approval')return {decision:'deny'}
    asked.resolve()
    return pending.promise
  }}
  const app=f.create(permissions), thread=await app.open(),before=await app.send(thread,{text:'execute'})
  await asked.promise
  app.setAccess('ask-for-approval',false,'Require approval')
  pending.resolve({decision:'allow'})
  await f.next(done(before))
  assert.equal(finalText(f,before),'denied')
  const after=await app.send(thread,{text:'write'})
  await f.next(done(after))
  assert.equal(finalText(f,after),'denied')
  await assert.rejects(access(join(f.cwd,'execute')),{code:'ENOENT'})
  await assert.rejects(access(join(f.cwd,'write')),{code:'ENOENT'})
})

test('ACPX preserva tokens do prompt e converte custo acumulado em custo do turno',{timeout:15000},async t=>{
  const f=await fixture(t),app=f.create(),thread=await app.open()
  for(const [total,delta] of [[1,1],[1.25,.25],[.5,.5]]){
    const turn=await app.send(thread,{text:'cost-fixture '+total})
    const result=await f.next(done(turn))
    assert.ok(result.kind==='completed')
    assert.deepEqual(result.usage,{inputTokens:60,outputTokens:10,cachedReadTokens:10,cachedWriteTokens:0,contextTokens:70,costUsd:delta})
  }
})

test('Copilot prioriza USD informado, inclusive zero, e estima quando ausente',async t=>{
  const f=await fixture(t),app=f.create(),thread=await app.open()
  app.openedModel={model:'claude-sonnet-4.6'}
  for(const amount of ['0','unknown']){
    const turn=await app.send(thread,{text:'cost-fixture '+amount})
    const result=await f.next(done(turn))
    assert.ok(result.kind==='completed')
    assert.equal(result.usage?.costUsd,amount==='0'?0:.000303)
    assert.equal(result.usage?.apiEstimate,amount==='0'?undefined:true)
  }
})

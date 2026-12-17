import assert from 'node:assert/strict'
import { mkdtemp,rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join,resolve } from 'node:path'
import test,{type TestContext} from 'node:test'
import { AcpxConversation } from '../src/providers/acpx'
import type { ProviderEvent } from '../src/providers/provider'

async function fixture(t:TestContext){
  const cwd=await mkdtemp(join(tmpdir(),'mirai-acpx-test-'))
  const events:ProviderEvent[]=[]
  const listeners=new Set<(event:ProviderEvent)=>void>()
  const clients:AcpxConversation[]=[]
  const create=()=>{
    const app=new AcpxConversation(cwd,'copilot',event=>{
      events.push(event)
      for(const listener of listeners)listener(event)
    },()=>({cwd,argv:[process.execPath,resolve('apps/service/test/fixtures/acpx-agent.mjs')]}))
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
  return {create,events,next}
}

const done=(turn:string)=>(event:ProviderEvent)=>event.turnId===turn&&event.kind==='completed'

test('ACPX-02 entrega texto e ferramentas na sessão de origem',{timeout:30000},async t=>{
  const f=await fixture(t), app=f.create(), thread=await app.open()
  const turn=await app.send(thread,{text:'trace'})
  assert.deepEqual(await app.commands(),[{name:'inspect',description:'Inspect',argumentHint:'path'}])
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
  const turn=await app.send(thread,{text:'image',images:[{mediaType:'image/png',data:'aW1hZ2U='}]})
  await f.next(done(turn))
  assert.ok(f.events.some(event=>event.kind==='item'&&event.turnId===turn&&event.item.kind==='text'&&
    event.item.text==='image: image/png aW1hZ2U='))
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

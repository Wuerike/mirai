import assert from 'node:assert/strict'
import {mkdtemp,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import test,{type TestContext} from 'node:test'
import type {ChatProvider} from '../src/providers/provider'
import {ModelCatalogCache} from '../src/sessions/modelCatalogCache'

const minute=60_000
const models=[{value:'one',displayName:'One',description:''}]
const scope={key:'catalog-1',revision:'1',persistent:true,current:()=>true}

async function cacheFixture(t:TestContext){
  const dir=await mkdtemp(join(tmpdir(),'mirai-catalog-'))
  let now=1000
  const cache=new ModelCatalogCache(dir,()=>now)
  t.after(async()=>{await cache.close();await rm(dir,{recursive:true,force:true})})
  return {cache,advance:(elapsed:number)=>{now+=elapsed},now:()=>now}
}

test('O cache considera uma lista recente no último milissegundo',async t=>{
  const {cache,advance}=await cacheFixture(t)
  await cache.refresh(scope,async()=>models)
  advance(30*minute-1)
  const cached=await cache.refresh(scope,async()=>assert.fail('não inicia outra sondagem'))
  assert.deepEqual(cached?.models,models)
})

test('O cache compartilha uma listagem em andamento',async t=>{
  const {cache}=await cacheFixture(t)
  let publish!:()=>void
  const ready=new Promise<void>(resolve=>{publish=resolve})
  let release!:()=>void
  const pending=new Promise<void>(resolve=>{release=resolve})
  const first=cache.refresh(scope,async()=>{publish();await pending;return models})
  await ready
  const second=cache.refresh(scope,async()=>assert.fail('limite de uma sondagem'))
  release()
  const entries=await Promise.all([first,second])
  assert.deepEqual(entries.map(entry=>entry?.models),[models,models])
})

test('CATAPI-04 preserva a próxima antecipação e dá prioridade à demanda explícita',async t=>{
  const {cache}=await cacheFixture(t)
  const distinct=(key:string)=>({...scope,key})
  let start!:()=>void,release!:()=>void
  const ready=new Promise<void>(resolve=>{start=resolve})
  const blocked=new Promise<void>(resolve=>{release=resolve})
  const first=cache.refresh(scope,async()=>{start();await blocked;return models},{background:true})
  await ready
  const events:string[]=[]
  const second=cache.refresh(distinct('two'),async()=>{events.push('queued');return models},{background:true})
  const promoted=cache.refresh(distinct('three'),async()=>assert.fail('a demanda explícita já cumpriu esta sondagem'),{background:true})
  await cache.refresh(distinct('three'),async()=>{events.push('explicit');return models})
  assert.deepEqual(events,['explicit'])
  release()
  const results=await Promise.all([first,second,promoted])
  assert.deepEqual(events,['explicit','queued'])
  assert.deepEqual(results.map(result=>result?.models),[models,models,models])
})

test('O cache revalida a lista a partir do limite de idade',async t=>{
  const {cache,advance,now}=await cacheFixture(t)
  await cache.refresh(scope,async()=>models)
  advance(30*minute)
  const newer=[{value:'two',displayName:'Two',description:''}]
  const entry=await cache.refresh(scope,async()=>newer)
  assert.equal(entry?.confirmedAt,now())
  assert.deepEqual(entry?.models,newer)
})

test('A idade sozinha não dispara uma chamada no cache',async t=>{
  const {cache,advance}=await cacheFixture(t)
  let calls=0
  await cache.refresh(scope,async()=>{calls++;return models})
  advance(24*60*minute)
  await new Promise<void>(resolve=>setImmediate(resolve))
  assert.equal(calls,1)
  assert.equal((await cache.snapshot(scope))?.confirmedAt,1000)
})

test('O cache grava esforço de um único ID de modelo',async t=>{
  const {cache}=await cacheFixture(t)
  await cache.refresh(scope,async()=>[...models,{value:'two',displayName:'Two',description:''}])
  const result=await cache.refreshEffort(scope,'two',async(_signal,model)=>{
    assert.equal(model,'two')
    return {levels:['medium','high']}
  })
  assert.deepEqual(result?.levels,['medium','high'])
  assert.deepEqual((await cache.snapshot(scope))?.efforts.map(row=>row.model),['two'])
})

test('O cache compartilha esforço de uma consulta em andamento',async t=>{
  const {cache}=await cacheFixture(t)
  await cache.refresh(scope,async()=>models)
  let start!:()=>void,release!:()=>void
  const ready=new Promise<void>(resolve=>{start=resolve})
  const blocked=new Promise<void>(resolve=>{release=resolve})
  const first=cache.refreshEffort(scope,'one',async()=>{start();await blocked;return {levels:['low']}})
  await ready
  const second=cache.refreshEffort(scope,'one',async()=>assert.fail('uma sondagem por modelo'))
  release()
  assert.deepEqual((await Promise.all([first,second])).map(row=>row?.levels),[['low'],['low']])
})

test('O cache conserva o esforço ausente numa listagem',async t=>{
  const {cache,advance,now}=await cacheFixture(t)
  await cache.refresh(scope,async()=>models)
  await cache.refreshEffort(scope,'one',async()=>({levels:['high']}))
  const effortTime=now()
  advance(30*minute)
  const entry=await cache.refresh(scope,async()=>models)
  assert.equal(entry?.confirmedAt,now())
  assert.deepEqual(entry?.efforts.map(row=>[row.confirmedAt,row.levels]),[[effortTime,['high']]])
})

test('O cache usa a idade do esforço para decidir a revalidação',async t=>{
  const {cache,advance,now}=await cacheFixture(t)
  await cache.refresh(scope,async()=>models)
  await cache.refreshEffort(scope,'one',async()=>({levels:['low']}))
  advance(30*minute-1)
  assert.deepEqual((await cache.refreshEffort(scope,'one',async()=>assert.fail('esforço ainda recente')))?.levels,['low'])
  advance(1)
  const refreshed=await cache.refreshEffort(scope,'one',async()=>({levels:['high']}))
  assert.deepEqual(refreshed,{model:'one',confirmedAt:now(),levels:['high']})
})

test('O cache reaproveita um conjunto de opções vazio',async t=>{
  const {cache}=await cacheFixture(t)
  await cache.refresh(scope,async()=>models)
  await cache.refreshEffort(scope,'one',async()=>({levels:[]}))
  assert.deepEqual((await cache.refreshEffort(scope,'one',async()=>assert.fail('zero níveis é dado conhecido')))?.levels,[])
})

test('A sonda isolada é exclusiva, expira e não troca de revisão ou de pasta',async t=>{
  t.mock.timers.enable({apis:['setTimeout']})
  const {cache}=await cacheFixture(t)
  const close=t.mock.fn()
  const app={close,reusableCatalogProbe:true} as unknown as ChatProvider
  assert.equal(cache.keepProbe(scope,app),true)
  assert.equal(cache.takeProbe({...scope,revision:'2'}),undefined)
  assert.equal(cache.takeProbe({...scope,key:'other'}),undefined)
  assert.equal(cache.takeProbe(scope),app)
  assert.equal(cache.takeProbe(scope),undefined)
  t.mock.timers.tick(20_000)
  assert.equal(close.mock.calls.length,0)
  cache.keepProbe(scope,app)
  t.mock.timers.tick(20_000)
  assert.equal(cache.takeProbe(scope),undefined)
  await cache.close()
  assert.equal(close.mock.calls.length,1)
  assert.equal(cache.keepProbe(scope,app),false)
})

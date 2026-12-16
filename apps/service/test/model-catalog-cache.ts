import assert from 'node:assert/strict'
import {mkdtemp,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import test,{type TestContext} from 'node:test'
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

test('CAT-04 faz zero sondagens para lista com menos de trinta minutos',async t=>{
  const {cache,advance}=await cacheFixture(t)
  await cache.refresh(scope,async()=>models)
  advance(30*minute-1)
  const cached=await cache.refresh(scope,async()=>assert.fail('não inicia outra sondagem'))
  assert.deepEqual(cached?.models,models)
})

test('CAT-07 compartilha uma sondagem de listagem entre demandas equivalentes',async t=>{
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

test('CAT-09 inicia a atualização sob demanda no limite de trinta minutos',async t=>{
  const {cache,advance,now}=await cacheFixture(t)
  await cache.refresh(scope,async()=>models)
  advance(30*minute)
  const newer=[{value:'two',displayName:'Two',description:''}]
  const entry=await cache.refresh(scope,async()=>newer)
  assert.equal(entry?.confirmedAt,now())
  assert.deepEqual(entry?.models,newer)
})

test('CAT-10 mantém zero sondagens após vencer o prazo sem demanda',async t=>{
  const {cache,advance}=await cacheFixture(t)
  let calls=0
  await cache.refresh(scope,async()=>{calls++;return models})
  advance(24*60*minute)
  await new Promise<void>(resolve=>setImmediate(resolve))
  assert.equal(calls,1)
  assert.equal((await cache.snapshot(scope))?.confirmedAt,1000)
})

test('EFF-02 consulta só o modelo ACP selecionado com esforço desconhecido',async t=>{
  const {cache}=await cacheFixture(t)
  await cache.refresh(scope,async()=>[...models,{value:'two',displayName:'Two',description:''}])
  const result=await cache.refreshEffort(scope,'two',async(_signal,model)=>{
    assert.equal(model,'two')
    return {levels:['medium','high']}
  })
  assert.deepEqual(result?.levels,['medium','high'])
  assert.deepEqual((await cache.snapshot(scope))?.efforts.map(row=>row.model),['two'])
})

test('EFF-03 compartilha uma sondagem de esforço para duas demandas do mesmo modelo',async t=>{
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

test('EFF-04 conserva a idade do esforço ausente na nova lista',async t=>{
  const {cache,advance,now}=await cacheFixture(t)
  await cache.refresh(scope,async()=>models)
  await cache.refreshEffort(scope,'one',async()=>({levels:['high']}))
  const effortTime=now()
  advance(30*minute)
  const entry=await cache.refresh(scope,async()=>models)
  assert.equal(entry?.confirmedAt,now())
  assert.deepEqual(entry?.efforts.map(row=>[row.confirmedAt,row.levels]),[[effortTime,['high']]])
})

test('EFF-05 revalida esforço do modelo ao selecionar após trinta minutos',async t=>{
  const {cache,advance,now}=await cacheFixture(t)
  await cache.refresh(scope,async()=>models)
  await cache.refreshEffort(scope,'one',async()=>({levels:['low']}))
  advance(30*minute-1)
  assert.deepEqual((await cache.refreshEffort(scope,'one',async()=>assert.fail('esforço ainda recente')))?.levels,['low'])
  advance(1)
  const refreshed=await cache.refreshEffort(scope,'one',async()=>({levels:['high']}))
  assert.deepEqual(refreshed,{model:'one',confirmedAt:now(),levels:['high']})
})

test('EFF-11 considera completo o modelo com zero níveis anunciados',async t=>{
  const {cache}=await cacheFixture(t)
  await cache.refresh(scope,async()=>models)
  await cache.refreshEffort(scope,'one',async()=>({levels:[]}))
  assert.deepEqual((await cache.refreshEffort(scope,'one',async()=>assert.fail('zero níveis é dado conhecido')))?.levels,[])
})

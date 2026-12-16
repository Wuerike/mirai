import assert from 'node:assert/strict'
import {mkdtemp,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import test,{type TestContext} from 'node:test'
import {command} from '@mirai/contracts'
import {providerSetupFor} from '../src/providers/setup'
import {Store} from '../src/storage/database'
import {ModelCatalogCache} from '../src/sessions/modelCatalogCache'

const model=(value:string)=>({value,displayName:value,description:''})

async function fixture(t:TestContext){
  const cwd=await mkdtemp(join(tmpdir(),'mirai-catalog-identity-'))
  const store=new Store(join(cwd,'mirai.sqlite'),'local')
  const cache=new ModelCatalogCache(cwd)
  let account='alice',version='1.0.0'
  const setup=providerSetupFor(store,{inspect:async(id,environment)=>({id,status:'ready',version,
    catalogIdentity:`${environment.id}:${account}`})})
  t.after(async()=>{await cache.close();await setup.close();store.close();await rm(cwd,{recursive:true,force:true})})
  const local={id:'local',cwd},guest={id:'local:wsl:ubuntu',cwd}
  const detect=async(environment=local)=>setup.request(command('providers.detect',{environmentId:environment.id}),store)
  const scope=(environment=local)=>setup.catalogContext(environment,cwd,'codex')
  return {cache,detect,scope,guest,changeAccount:(next:string)=>{account=next},changeVersion:(next:string)=>{version=next}}
}

test('CAT-16 só oferece catálogo da conta versão e ambiente atuais',async t=>{
  const {cache,detect,scope,guest,changeAccount,changeVersion}=await fixture(t)
  await detect()
  const alice=scope()
  assert.equal(alice.persistent,true)
  await cache.refresh(alice,async()=>[model('alice-private')])
  const reply=await detect()
  assert.equal(scope().key,alice.key)
  assert.equal(scope().revision,alice.revision)
  assert.equal(JSON.stringify(reply).includes('alice'),false)
  assert.deepEqual((await cache.snapshot(scope()))?.models,[model('alice-private')])
  changeVersion('2.0.0')
  await detect()
  const upgraded=scope()
  assert.equal(await cache.snapshot(upgraded),undefined)
  await cache.refresh(upgraded,async()=>[model('alice-upgraded')])
  changeAccount('bob')
  await detect()
  const bob=scope()
  assert.equal(await cache.snapshot(bob),undefined)
  await cache.refresh(bob,async()=>[model('bob-private')])
  await detect(guest)
  assert.equal(await cache.snapshot(scope(guest)),undefined)
  assert.equal(new Set([alice.key,upgraded.key,bob.key,scope(guest).key]).size,4)
})

test('CAT-17 descarta resposta da conta anterior após invalidação',async t=>{
  const {cache,detect,scope,changeAccount}=await fixture(t)
  await detect()
  const before=scope()
  let release!:()=>void,start!:()=>void
  const ready=new Promise<void>(resolve=>{start=resolve})
  const blocked=new Promise<void>(resolve=>{release=resolve})
  const published=cache.refresh(before,async()=>{start();await blocked;return [model('obsolete')]})
  await ready
  changeAccount('bob')
  await detect()
  changeAccount('alice')
  await detect()
  await cache.refresh(scope(),async()=>[model('new')])
  release()
  assert.equal(await published,undefined)
  assert.equal(scope().key,before.key)
  assert.deepEqual((await cache.snapshot(scope()))?.models,[model('new')])
})

import assert from 'node:assert/strict'
import {mkdtemp,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import test,{type TestContext} from 'node:test'
import {command} from '@mirai/contracts'
import {providerSetupFor} from '../src/providers/setup'
import {Store} from '../src/storage/database'

async function fixture(t:TestContext){
  const cwd=await mkdtemp(join(tmpdir(),'mirai-catalog-identity-'))
  const store=new Store(join(cwd,'mirai.sqlite'),'local')
  let account='alice',version='1.0.0'
  const setup=providerSetupFor(store,{inspect:async(id,environment)=>({id,status:'ready',version,
    catalogIdentity:`${environment.id}:${account}`})})
  t.after(async()=>{await setup.close();store.close();await rm(cwd,{recursive:true,force:true})})
  const local={id:'local',cwd},guest={id:'local:wsl:ubuntu',cwd}
  const detect=async(environment=local)=>setup.request(command('providers.detect',{environmentId:environment.id}),store)
  const scope=(environment=local)=>setup.catalogContext(environment,cwd,'codex')
  return {detect,scope,guest,changeAccount:(next:string)=>{account=next},changeVersion:(next:string)=>{version=next}}
}

test('CAT-16 só oferece catálogo da conta versão e ambiente atuais',async t=>{
  const {detect,scope,guest,changeAccount,changeVersion}=await fixture(t)
  await detect()
  const alice=scope()
  assert.equal(alice.persistent,true)
  const reply=await detect()
  assert.equal(scope().key,alice.key)
  assert.equal(scope().revision,alice.revision)
  assert.equal(JSON.stringify(reply).includes('alice'),false)
  changeVersion('2.0.0')
  await detect()
  const upgraded=scope()
  changeAccount('bob')
  await detect()
  const bob=scope()
  await detect(guest)
  assert.equal(new Set([alice.key,upgraded.key,bob.key,scope(guest).key]).size,4)
})

test('CAT-17 descarta resposta da conta anterior após invalidação',async t=>{
  const {detect,scope,changeAccount}=await fixture(t)
  await detect()
  const before=scope()
  let resolve!:(value:string)=>void
  const result=new Promise<string>(complete=>{resolve=complete})
  const published=result.then(value=>before.current()?value:undefined)
  changeAccount('bob')
  await detect()
  changeAccount('alice')
  await detect()
  resolve('resultado anterior')
  assert.equal(await published,undefined)
  assert.equal(scope().key,before.key)
  assert.equal(scope().current(),true)
})

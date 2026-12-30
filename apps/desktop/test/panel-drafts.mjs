import assert from 'node:assert/strict'
import {mkdir,unlink,writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import test from 'node:test'
import {setTimeout as delay} from 'node:timers/promises'
import {PROTOCOL_VERSION} from '@mirai/contracts'
import {buildFixtures,desktop} from '../review/harness.mjs'

await buildFixtures()
for(const locale of ['pt-BR','en-US'])test('Panel draft markers · '+locale,async t=>{
  const app=await desktop(t,'scripted',{locale,visible:true})
  async function wait(check){
    for(let i=0;i<100;i++){
      if(await app.eval(check))return
      await delay(80)
    }
    assert.fail(String(check))
  }
  await wait(()=>!!document.querySelector('.workspace-tab'))
  await app.resize([500,480])
  await app.eval(async (target,version)=>{
    const call=(action,payload={})=>window.mirai.command({action,target,payload,version,operationId:crypto.randomUUID()})
    const {tabs,selected,revision}=await call('tabs.read')
    const path='notes.txt'
    await call('files.create',{path,content:'original'})
    const draft=await call('draft.read',{path})
    await call('draft.put',{path,content:'SECRET',revision:draft.revision,base:draft.base})
    await call('tabs.save',{tabs:[...tabs,{kind:'file',target,path}],selected,revision})
  },app.scope,PROTOCOL_VERSION)
  const marker=join(app.dir,'draft-list-failure')
  await writeFile(marker,'')
  await app.reload()
  await wait(()=>!!document.querySelector('.tab-issues button:enabled'))
  const message=await app.eval(()=>document.querySelector('.tab-issues').innerText)
  assert.doesNotMatch(message,/SECRET|private|notes.txt/)
  const output=process.env.MIRAI_TAB_CAPTURES
  if(output){
    const dir=join(output,locale)
    await mkdir(dir,{recursive:true})
    await delay(350)
    await app.capture(join(dir,'draftList.png'))
    await writeFile(join(dir,'draftList.txt'),message)
  }
  await app.eval(()=>document.querySelector('.tab-issues button').click())
  await wait(()=>!!document.querySelector('.tab-issues button:enabled'))
  await app.eval(()=>document.querySelectorAll('.tab-issues button')[1].click())
  await wait(()=>!!document.querySelector('.tab-diagnostics'))
  const preview=await app.eval(()=>document.querySelector('.tab-diagnostics').textContent)
  assert.doesNotMatch(preview,/SECRET|private|notes.txt/)
  assert.equal(JSON.parse(preview).operation,'draft.list')
  assert.equal(JSON.parse(preview).attempts.length,2)
  await app.key('Escape')
  await wait(()=>!document.querySelector('dialog'))
  await unlink(marker)
  await app.eval(()=>document.querySelector('.tab-issues button').click())
  await wait(()=>!document.querySelector('.tab-issues') && !!document.querySelector('[data-dirty=true]'))
  await app.eval(()=>document.querySelector('[data-dirty=true] .tab-close').click())
  await wait(()=>!!document.querySelector('dialog .danger:enabled'))
  await app.key('Escape')
  await wait(()=>!document.querySelector('dialog') && !!document.querySelector('[data-dirty=true]'))
})

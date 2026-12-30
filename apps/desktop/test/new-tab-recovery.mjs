import {bounds} from '../review/recovery.mjs'
import assert from 'node:assert/strict'
import {mkdir,writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import test from 'node:test'
import {setTimeout as delay} from 'node:timers/promises'
import {PROTOCOL_VERSION,tabKey} from '@mirai/contracts'
import {buildFixtures,desktop} from '../review/harness.mjs'

await buildFixtures()
const output=process.env.MIRAI_TAB_CAPTURES
const terminalCauses=['activityFolderUnavailable','checkoutUnavailableInThisActivity']
const sessionCauses=['activityArchived','activityUnavailable','chooseThisAccessModeWhenCreatingTheSession',
  'invalidAccessMode','invalidAgent','newIndependentSessionsStartAtTheActivityRoot','sessionUnavailable',
  'unknownActivity','invalidModel','invalidEffort']

for(const locale of ['pt-BR','en-US'])test(`New tab recovery · ${locale}`,async t=>{
  const app=await desktop(t,'scripted',{locale,visible:true})
  const messages={}
  if(output)await mkdir(join(output,locale),{recursive:true})
  const call=(action,payload={})=>app.eval(request=>window.mirai.command(request),
    {action,target:app.scope,payload,version:PROTOCOL_VERSION,operationId:crypto.randomUUID()})
  async function wait(predicate){
    for(let i=0;i<140;i++){
      if(await app.eval(predicate))return
      await delay(60)
    }
    assert.fail(predicate+'\n'+await app.eval(()=>document.body.innerText.slice(-600)))
  }
  const context='.recovery-list .tab-creation-error'
  const click=selector=>app.eval(selector=>document.querySelector(selector).click(),selector)
  async function snap(code,selector=context){
    await delay(210)
    const result=await app.eval(selector=>{
      const el=document.querySelector(selector),box=el.getBoundingClientRect()
      return {text:el.innerText,count:document.querySelectorAll(selector).length,
        fits:box.left>=0&&box.top>=0&&box.right<=innerWidth+1&&box.bottom<=innerHeight+1&&el.scrollWidth<=el.clientWidth+1}
    },selector)
    assert.equal(result.count,1)
    assert.ok(result.fits,code)
    assert.doesNotMatch(result.text,/SECRET|private-folder/)
    messages[code]=result.text
    if(output)await app.capture(join(output,locale,code+'.png'))
  }
  async function fault(code){
    await app.eval(code=>{window.newTabTest={code,creates:0,checks:0,saves:0,offline:code==='lost'}},code)
  }
  async function open(contextMenu=false){
    if(contextMenu){
      await app.eval(()=>document.querySelector('.nav-activity-link').focus())
      await app.chord('Shift+F10')
      await wait(()=>!!document.querySelector('.context-menu:popover-open button:focus'))
    }else{
      await app.eval(()=>document.querySelector('.new-tab-menu').previousElementSibling.focus())
      await app.key('Enter')
      await wait(()=>!!document.querySelector('.new-tab-menu:popover-open > button:focus'))
    }
  }
  async function close(){
    if(!await app.eval(()=>!!document.querySelector('.new-tab-menu:popover-open')))return
    await app.eval(()=>document.querySelector('.new-tab-menu > button:enabled').focus())
    await app.key('Escape')
    await wait(()=>!document.querySelector('.new-tab-menu:popover-open'))
    await wait(()=>document.activeElement===document.querySelector('.new-tab-menu').previousElementSibling)
  }
  await app.resize([1100,720])
  await wait(()=>!!document.querySelector('.new-tab-menu'))
  await call('workspace.rename',{title:locale==='pt-BR'?'Portal de clientes':'Customer portal'})
  const initial=await call('tabs.read')
  await app.eval(()=>{
    const api=window.mirai
    window.mirai={...api,command:async request=>{
      const test=window.newTabTest
      if(test){
        if(request.action==='session.create'||request.action==='terminal.create'){
          test.creates++
          if(test.code==='lost')await api.command(request)
          throw Object.assign(Error('SECRET /private-folder/'),{code:test.code})
        }
        if(request.action==='tabs.created'){
          test.checks++
          if(test.offline)throw Error('SECRET')
        }
        if(test.rejectOpen&&request.action==='tabs.save'){
          test.saves++
          throw Object.assign(Error('SECRET'),{code:'EBUSY'})
        }
      }
      return api.command(request)
    }}
  })
  for(const code of [...sessionCauses,...terminalCauses]){
    if(code==='invalidEffort')await app.resize([500,480])
    await fault(code)
    await open()
    if(terminalCauses.includes(code))await app.chord('ArrowDown')
    await app.key('Enter')
    await wait(()=>!!document.querySelector('.recovery-list .tab-creation-error [role=alert]'))
    assert.ok(await app.eval(()=>!document.querySelector('.new-tab-menu:popover-open,.new-tab-menu [role=alert],.nav-activity .tab-creation-error')))
    await snap(code)
    assert.equal(await app.eval(()=>window.newTabTest.creates),1)
    if(code==='invalidModel'){
      await click(context+' button:last-child')
      await wait(()=>!!document.querySelector('.tab-diagnostics'))
      const preview=await app.eval(()=>document.querySelector('.tab-diagnostics').textContent)
      assert.doesNotMatch(preview,/SECRET|private-folder|Customer portal|Portal de clientes/)
      assert.equal(JSON.parse(preview).cause,code)
      const geometry=()=>Promise.all([bounds(app,'dialog'),bounds(app,'dialog .primary')])
      const before=await geometry()
      const original=await app.clipboardText()
      await app.eval(()=>Object.defineProperty(navigator.clipboard,'writeText',{
        configurable:true,value:async()=>{throw Error('denied')}
      })&&true)
      await click('dialog .primary')
      await wait(()=>!!document.querySelector('dialog [role=status]'))
      assert.deepEqual(await geometry(),before)
      assert.equal(await app.clipboardText(),original)
      await app.eval(()=>{
        window.failedCopy=document.querySelector('dialog [role=status]').textContent
        delete navigator.clipboard.writeText
      })
      await click('dialog .primary')
      await wait(()=>document.querySelector('dialog [role=status]').textContent!==window.failedCopy)
      assert.deepEqual(await geometry(),before)
      assert.equal(await app.clipboardText(),preview)
      await app.key('Escape')
      await wait(()=>!document.querySelector('dialog'))
    }
    if(code==='invalidModel'||code==='invalidEffort'){
      await click(context+' button:nth-child(2)')
      await wait(()=>!!document.activeElement.closest('.session-models'))
      const field=code==='invalidModel'?'.picker-search input':'.picker-effort [role=radio][tabindex="0"]'
      await wait(()=>!!document.querySelector('.session-models .picker-search,.session-models .session-agent-detail'))
      assert.ok(await app.eval(selector=>{
        const section=document.querySelector('.session-models')
        const target=section.querySelector(selector+':enabled')
        return target?document.activeElement===target:section.contains(document.activeElement)
      },field))
      await click('.activity-rail button:first-child')
      await wait(()=>!!document.querySelector('.workspace-tabs'))
      if(code==='invalidEffort'){
        await wait(()=>!!document.querySelector('.shell.nav-open'))
        await app.key('Escape')
        await wait(()=>!document.querySelector('.shell.nav-open,main[inert]'))
      }
      assert.equal(await app.eval(()=>window.newTabTest.creates),1)
    }else await click(context+' button:first-child')
    await wait(()=>!document.querySelector('.tab-creation-error'))
    if(code==='invalidEffort')await app.resize([1100,720])
  }
  assert.deepEqual((await call('tabs.read')).tabs,initial.tabs)
  const row=()=>app.eval(()=>document.querySelector('.nav-activity').getBoundingClientRect().toJSON())
  // Wait for the wide layout to replace the drawer before comparing the row.
  await wait(()=>innerWidth===1100&&innerHeight===720)
  await app.eval(async()=>{
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))
    const row=document.querySelector('.nav-activity')
    for(let el=row;el;el=el.parentElement){
      await Promise.allSettled(el.getAnimations().filter(a=>a.effect?.getComputedTiming().iterations!==Infinity).map(a=>a.finished))
    }
  })
  const before=await row()
  await fault('invalidAgent')
  await open(true)
  await app.key('Enter')
  await wait(()=>!!document.querySelector('.tab-creation-error [role=alert]'))
  await snap('contextDenied',context)
  assert.deepEqual(await row(),before)
  assert.ok(await app.eval(()=>!document.querySelector('.nav-activity .tab-creation-error')))
  await click(context+' button:first-child')
  await wait(()=>!document.querySelector('.tab-creation-error'))

  // Keep an uncertain creation across Escape and another failed check.
  await fault('lost')
  await open()
  await app.key('Enter')
  await wait(()=>window.newTabTest.checks===1&&!!document.querySelector('.recovery-list .tab-creation-error [role=alert]'))
  await snap('sessionUnknown')
  await app.eval(()=>document.querySelector('.tab-creation-error button').focus())
  await app.key('Escape')
  await wait(()=>!!document.querySelector('.recovery-layer > [aria-expanded=false]:focus'))
  await app.key('Enter')
  await wait(()=>!!document.querySelector('.recovery-layer > [aria-expanded=true]'))
  await open()
  await close()
  await click(context+' button:first-child')
  await wait(()=>window.newTabTest.checks===2&&!!document.querySelector('.recovery-list .tab-creation-error button:first-child:enabled'))
  assert.equal(await app.eval(()=>window.newTabTest.creates),1)
  await app.eval(()=>{window.newTabTest.offline=false})
  await click(context+' button:first-child')
  await wait(()=>!document.querySelector('.new-tab-menu:popover-open')&&document.querySelectorAll('.workspace-tab').length===2)
  assert.equal(await app.eval(()=>window.newTabTest.creates),1)
  await wait(()=>document.querySelectorAll('.nav-session').length===2)

  // The terminal exists, but its tab cannot be stored yet. Retry only tabs.save.
  await fault('lost')
  await open(true)
  await app.chord('ArrowDown')
  await app.key('Enter')
  await wait(()=>window.newTabTest.checks===1&&!!document.querySelector('.tab-creation-error [role=alert]'))
  await open()
  await close()
  await snap('contextUnknown',context)
  await app.eval(()=>{window.newTabTest.offline=false;window.newTabTest.rejectOpen=true})
  await click(context+' button')
  await wait(()=>!!document.querySelector('.tab-issues button:enabled'))
  await snap('openRejected','.tab-issues')
  assert.equal(await app.eval(()=>window.newTabTest.saves),1)
  const {terminals}=await call('terminal.list')
  assert.equal(terminals.length,1)
  assert.equal((await call('tabs.read')).tabs.length,2)
  await app.eval(()=>{window.newTabTest.rejectOpen=false})
  await click('.tab-issues button')
  await wait(()=>!document.querySelector('.tab-issues')&&document.querySelectorAll('.workspace-tab').length===3)
  assert.equal(await app.eval(()=>window.newTabTest.creates),1)
  await wait(()=>!!document.querySelector('[data-tab-key*="terminal"][data-selected=true]'))
  await app.eval(()=>document.querySelector('[data-tab-key*="session"] [role=tab]').click())
  await wait(()=>!!document.querySelector('[data-tab-key*="session"][data-selected=true]'))
  await app.restart()
  await app.resize([1100,720])
  await wait(()=>document.querySelectorAll('.workspace-tab').length===3)
  const saved=await call('tabs.read')
  assert.equal(new Set(saved.tabs.map(tabKey)).size,3)
  assert.equal(saved.tabs.filter(tab=>tab.kind==='session').length,2)
  assert.equal(saved.tabs.find(tab=>tab.kind==='terminal').terminalId,terminals[0].id)
  assert.equal((await call('terminal.list')).terminals.length,1)
  assert.ok(await app.eval(()=>!document.querySelector('.tab-issues,.tab-creation-error')))
  await snap('recovered','.workspace-tabs')
  if(output)await writeFile(join(output,locale,'messages.json'),JSON.stringify(messages,null,2))
})

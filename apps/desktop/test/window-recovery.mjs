import assert from 'node:assert/strict'
import {mkdir,writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import test from 'node:test'
import {setTimeout as delay} from 'node:timers/promises'
import {PROTOCOL_VERSION} from '@mirai/contracts'
import {buildFixtures,desktop} from '../review/harness.mjs'

await buildFixtures()
const output=process.env.MIRAI_TAB_CAPTURES
for(const locale of ['pt-BR','en-US'])test(`Window and navigation recovery · ${locale}`,async t=>{
  const app=await desktop(t,'scripted',{locale,visible:true})
  const messages={}
  const title=locale==='pt-BR'?['Portal de clientes','Relatórios']:['Customer portal','Reports']
  if(output)await mkdir(join(output,locale),{recursive:true})
  const call=(action,payload={},target=app.scope)=>app.eval(request=>window.mirai.command(request),
    {action,target,payload,version:PROTOCOL_VERSION,operationId:crypto.randomUUID()})
  async function wait(predicate,...args){
    for(let i=0;i<140;i++){
      if(await app.eval(predicate,...args))return
      await delay(65)
    }
    assert.fail(predicate+' '+args.join(' ')+'\n'+await app.eval(()=>document.body.innerText.slice(-600)))
  }
  const click=selector=>app.eval(selector=>document.querySelector(selector).click(),selector)
  const nav='.window-issues [data-operation="navigation.select"]'
  const current='.nav-activity[data-current=true] .nav-activity-title'
  const active=index=>wait((selector,title)=>document.querySelector(selector)?.textContent===title&&
    !!document.querySelector('.workspace-tab'),current,title[index])
  async function choose(index){
    await app.eval(title=>Array.from(document.querySelectorAll('.nav-activity-link'))
      .find(el=>el.querySelector('.nav-activity-title')?.textContent===title).focus(),title[index])
    await app.key('Enter')
    await active(index)
    await delay(300)
  }
  async function snap(code,selector=current){
    await delay(250)
    const result=await app.eval(selector=>{
      const el=document.querySelector(selector),rect=el.getBoundingClientRect()
      return {text:el.innerText,count:document.querySelectorAll(selector).length,
        fits:rect.left>=0&&rect.top>=0&&rect.right<=innerWidth+1&&rect.bottom<=innerHeight+1&&el.scrollWidth<=el.clientWidth+1}
    },selector)
    assert.equal(result.count,1,code)
    assert.ok(result.fits,code)
    assert.doesNotMatch(result.text,/SECRET|private-folder/)
    messages[code]=result.text
    if(output){
      await app.capture(join(output,locale,code+'.png'))
      await writeFile(join(output,locale,'messages.json'),JSON.stringify(messages,null,2))
    }
  }
  const hook=()=>app.eval(()=>{
    const api=window.mirai
    const state={writes:0,reads:0,close:false}
    window.windowTest=state
    window.mirai={...api,command:async request=>{
      if(request.action==='tabs.save'&&state.close)throw Object.assign(Error('SECRET'),{code:'EBUSY'})
      if(request.action==='navigation.select'&&state.mode){
        state.writes++
        if(state.mode==='lost')await api.command(request)
        throw Object.assign(Error('SECRET /private-folder/'),{code:state.mode})
      }
      if(request.action==='navigation.read'){
        state.reads++
        if(state.offline)throw Error('SECRET')
      }
      return api.command(request)
    }}
  })
  async function restart(index){
    await app.restart()
    await app.resize([1100,720])
    await active(index)
    assert.ok(await app.eval(()=>!document.querySelector('.window-issues,.tab-issues')))
  }
  await app.resize([1100,720])
  await wait(()=>!!document.querySelector('.workspace-tab'))
  await call('workspace.rename',{title:title[0]})
  const other=await call('workspace.create',{title:title[1],selection:[],accessMode:'full-access'},{environmentId:app.scope.environmentId})
  await call('navigation.select')
  await call('files.create',{path:'menu.ts',content:'export const menu = []'})
  const strip=await call('tabs.read')
  await call('tabs.save',{tabs:[...strip.tabs,{kind:'file',path:'menu.ts',target:app.scope}],selected:strip.selected,revision:strip.revision})
  await app.reload()
  await active(0)
  await wait(()=>document.querySelectorAll('.nav-activity-link').length===2&&!!document.querySelector('[data-tab-key*="menu.ts"]'))
  await snap('before')
  await hook()
  await app.eval(()=>{window.windowTest.close=true})
  await click('[data-tab-key*="menu.ts"] .tab-close')
  await wait(()=>!!document.querySelector('.tab-issues'))
  await snap('tabFailed','.tab-issues')
  await app.eval(()=>{window.windowTest.close=false})
  await choose(1)
  assert.ok(await app.eval(()=>!document.querySelector('.tab-issues,[data-tab-key*="menu.ts"]')))
  await snap('isolated')
  await choose(0)
  await wait(()=>!!document.querySelector('.tab-issues'))
  await snap('back','.tab-issues')
  assert.equal(messages.back,messages.tabFailed)
  await click('.tab-issues button')
  await wait(()=>!document.querySelector('.tab-issues,[data-tab-key*="menu.ts"]'))

  // Confirm that a rejected selection changes the active view only until restart.
  await app.eval(()=>{window.windowTest.mode='unknownActivity'})
  await choose(1)
  await wait(selector=>!!document.querySelector(selector),nav)
  await snap('unknownActivity',nav)
  await app.eval(()=>{window.windowTest.mode=null})
  await choose(0)
  await app.eval(()=>{window.windowTest.mode='EBUSY'})
  await choose(1)
  await wait(selector=>!!document.querySelector(selector),nav)
  await snap('refused',nav)
  assert.equal((await call('navigation.read')).workspaceId,app.scope.workspaceId)
  await click(nav+' button')
  await wait(()=>window.windowTest.writes>=3)
  await wait(selector=>!!document.querySelector(selector+' button:enabled'),nav)
  await app.eval(selector=>document.querySelector(selector+' [data-recovery-action="details"]').click(),nav)
  await wait(()=>!!document.querySelector('.tab-diagnostics'))
  const preview=await app.eval(()=>document.querySelector('.tab-diagnostics').textContent)
  assert.equal(JSON.parse(preview).operation,'navigation.select')
  assert.doesNotMatch(preview,/SECRET|private-folder|Portal de clientes|Customer portal|Relatórios|Reports/)
  await click('dialog .primary')
  await wait(()=>!!document.querySelector('dialog [role=status]'))
  assert.equal(await app.clipboardText(),preview)
  await app.key('Escape')
  await wait(()=>!document.querySelector('dialog'))
  await restart(0)
  await snap('reopened')

  // Lose an acknowledgement after the service has stored the destination.
  await hook()
  await app.eval(()=>{window.windowTest.mode='lost';window.windowTest.offline=true})
  await choose(1)
  await wait(selector=>!!document.querySelector(selector),nav)
  await snap('unknown',nav)
  await app.resize([500,480])
  await snap('compact',nav)
  await app.eval(selector=>document.querySelector(selector+' button').focus(),nav)
  assert.ok(await app.eval(()=>{
    const button=document.querySelector('.window-recovery > button')
    const panel=document.querySelector('.window-issues')
    document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,isComposing:true}))
    return panel.isConnected&&panel.contains(document.activeElement)&&button.getAttribute('aria-controls')===panel.id
  }))
  await app.key('Escape')
  await wait(()=>!!document.querySelector('.window-recovery > button:focus[aria-expanded=false]'))
  await app.key('Enter')
  await wait(selector=>!!document.querySelector(selector),nav)
  await click(nav+' button')
  await wait(()=>window.windowTest.reads>=2)
  await wait(selector=>!!document.querySelector(selector+' button:enabled'),nav)
  await app.eval(()=>{window.windowTest.offline=false})
  await click(nav+' button')
  await wait(selector=>!document.querySelector(selector),nav)
  assert.equal(await app.eval(()=>window.windowTest.writes),1)
  assert.equal((await call('navigation.read')).workspaceId,other.target.workspaceId)
  await restart(1)
  await snap('restored')

  // A synthetic binding exercises the native command bridge without running a window action.
  await app.eval(()=>{
    const api=window.mirai
    window.menuTest={reject:true,calls:0,lookup:0}
    const denied=code=>{throw Object.assign(Error('SECRET /private-folder/'),{code})}
    window.mirai={...api,
      menuBindings:async()=>{
        window.menuTest.lookup++
        if(window.menuTest.reject)denied()
        return [{role:'zoom',label:'Zoom',accelerator:'Ctrl+Alt+Shift+Y',registered:true}]
      },
      ignoreMenuKeys:async value=>window.menuTest.rejectFocus?denied('unknownWindow'):api.ignoreMenuKeys(value),
      runMenuCommand:async()=>{window.menuTest.calls++;denied()},
    }
    window.dispatchEvent(new Event('mirai-locale'))
  })
  async function nativeIssue(code){
    const selector='.window-issues [data-operation="mirai:'+code+'"]'
    await wait(selector=>!!document.querySelector(selector+' [data-recovery-action="accept"]'),selector)
    await snap(code,selector)
    await click(selector+' [data-recovery-action="accept"]')
    await wait(selector=>!document.querySelector(selector),selector)
  }
  await nativeIssue('menuBindings')
  await app.eval(()=>{
    window.menuTest.reject=false
    window.dispatchEvent(new Event('mirai-locale'))
  })
  await wait(()=>window.menuTest.lookup>=2)
  await app.eval(()=>document.querySelector('.nav-activity-link').focus())
  await app.chord('Ctrl+Alt+Shift+Y')
  await nativeIssue('runMenuCommand')
  assert.equal(await app.eval(()=>window.menuTest.calls),1)
  await app.eval(()=>{
    window.menuTest.rejectFocus=true
    window.dispatchEvent(new Event('blur'))
  })
  await nativeIssue('menuFocus')
  await app.eval(()=>{
    window.menuTest.rejectFocus=false
    window.dispatchEvent(new Event('focus'))
  })
})

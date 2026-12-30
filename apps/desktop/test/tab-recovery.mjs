import {keyboardRecovery} from '../review/recovery.mjs'
import assert from 'node:assert/strict'
import test from 'node:test'
import { tabKey, PROTOCOL_VERSION } from '@mirai/contracts'
import { setTimeout as delay } from 'node:timers/promises'
import { buildFixtures, desktop } from '../review/harness.mjs'

await buildFixtures()
for(const locale of ['pt-BR','en-US'])test(`Tab recovery · ${locale}`,async t=>{
  const app=await desktop(t,'scripted',{locale,visible:true})
  async function until(predicate){
    for(let i=0;i<150;i++){
      if(await app.eval(predicate))return
      await delay(80)
    }
    assert.fail(String(predicate)+'\n'+await app.eval(()=>document.body.textContent.slice(-500)))
  }
  await until(()=>!!document.querySelector('.workspace-tab'))
  const keys=['alpha.txt','beta.txt'].map(path=>tabKey({kind:'file',path,target:app.scope}))
  await app.eval(async (target,keys,version,split)=>{
    const call=(action,payload={})=>window.mirai.command({action,target,payload,version,operationId:crypto.randomUUID()})
    const state=await call('tabs.read')
    const files=['alpha.txt','beta.txt'].map(path=>({kind:'file',target,path}))
    for(const {path} of files)await call('files.create',{path,content:path})
    const layout=split ? {focus:'primary',ratio:.5,split:{axis:'rows',first:'primary',second:'secondary'},
      groups:[{id:'primary',keys:[state.selected,keys[0]],selected:state.selected},
        {id:'secondary',keys:[keys[1]],selected:keys[1]}]} : undefined
    await call('tabs.save',{layout,tabs:[...state.tabs,...files],selected:state.selected,revision:state.revision})
  },app.scope,keys,PROTOCOL_VERSION,locale==='pt-BR')
  await app.reload()
  await until(()=>document.querySelectorAll('.workspace-tab').length===3)
  if(locale==='en-US'){await app.resize([500,480]);await until(()=>document.querySelector('.workspace-tabs').clientWidth>300)}
  const bounds=()=>app.eval(()=>{
    const {x,y,width,height}=document.querySelector('.workspace-tabs').getBoundingClientRect()
    return {x,y,width,height}
  })
  if(locale==='pt-BR')await until(()=>document.querySelectorAll('.workspace-tabs').length===2)
  const before=await bounds()
  await app.eval(()=>{
    const api=window.mirai
    let failures=2,refuseRead=false
    window.mirai={...api,command:async request=>{
      if(failures && request.action==='tabs.save'){
        refuseRead=failures===2
        failures--
        throw Object.assign(Error('SECRET /private/path'),{code:'EBUSY'})
      }
      if(request.action==='tabs.read'&&refuseRead){
        refuseRead=false
        throw Object.assign(Error('Read failed'),{code:'EBUSY'})
      }
      if(request.action==='tabs.read'&&window.waitForCheck)await window.waitForCheck
      return api.command(request)
    }}
    document.querySelector('[data-tab-key*="alpha.txt"] .tab-close').click()
  })
  await until(()=>!!document.querySelector('.tab-issues'))
  assert.deepEqual(await bounds(),before)
  await app.eval(()=>document.querySelector('[role=tab][aria-selected=true]').focus())
  await keyboardRecovery(app,'.tab-issues','.tab-recovery > button')
  await app.eval(()=>{
    document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',isComposing:true,bubbles:true,cancelable:true}))
    window.waitForCheck=new Promise(resolve=>{window.releaseCheck=resolve})
  })
  assert.ok(await app.eval(()=>document.activeElement.matches('.tab-issues button:first-of-type')))
  await app.key('Enter')
  await until(()=>!!document.querySelector('.tab-issues button[aria-busy=true]:focus'))
  await app.eval(()=>window.releaseCheck())
  await until(()=>!!document.querySelector('.tab-issues [data-recovery-action=accept]:enabled'))
  assert.ok(await app.eval(()=>document.activeElement.matches('.tab-issues button:first-of-type')))
  await app.chord('Tab')
  await app.chord('Tab')
  assert.ok(await app.eval(()=>document.activeElement.dataset.recoveryAction==='accept'))
  await app.key('Enter')
  await until(()=>!document.querySelector('.tab-issues'))
  assert.ok(await app.eval(()=>document.activeElement.matches('.workspace-tabs[data-pane=primary] [role=tab][aria-selected=true]')))

  // A second refusal with a successful read immediately offers retry.
  await app.eval(()=>document.querySelector('[data-tab-key*="alpha.txt"] .tab-close').click())
  await until(()=>!!document.querySelector('.tab-issues'))
  assert.match(await app.eval(()=>document.querySelector('.tab-issues').textContent),locale==='pt-BR'?/continua aberta/:/still open/)
  await app.eval(()=>document.querySelector('[data-tab-key*="alpha.txt"] [role=tab]').focus())
  await keyboardRecovery(app,'.tab-issues','.tab-recovery > button')
  await app.chord('Tab')
  await app.key('Enter')
  await until(()=>!!document.querySelector('.tab-diagnostics'))
  const preview=await app.eval(()=>document.querySelector('.tab-diagnostics').textContent)
  assert.doesNotMatch(preview,/SECRET|private|alpha|beta/)
  assert.equal(JSON.parse(preview).outcome,'confirmedOpen')
  const [from,to,copy]=await app.eval(()=>{
    Object.defineProperty(navigator.clipboard,'writeText',{configurable:true,value:()=>Promise.reject(Error('blocked'))})
    const text=document.querySelector('.tab-diagnostics').getBoundingClientRect()
    const button=document.querySelector('dialog .primary').getBoundingClientRect()
    return [{x:text.left+3,y:text.top+10},{x:text.left+140,y:text.top+90},
      {x:button.x+button.width/2,y:button.y+button.height/2}]
  })
  await app.drag(from,to)
  const selection=await app.eval(()=>getSelection().toString())
  assert.ok(selection.length)
  await app.clickAt(copy.x,copy.y)
  await until(()=>!!document.querySelector('dialog [role=status]'))
  assert.equal(await app.eval(()=>document.querySelector('.diagnostic-status').dataset.result),'tabCopyFailed')
  assert.equal(await app.eval(()=>getSelection().toString()),selection)
  await app.eval(()=>{
    delete navigator.clipboard.writeText
    window.blockedMessage=document.querySelector('.diagnostic-status').textContent
  })
  await app.clickAt(copy.x,copy.y)
  await until(()=>document.querySelector('.diagnostic-status').textContent!==window.blockedMessage)
  assert.equal(await app.eval(()=>document.querySelector('.diagnostic-status').dataset.result),'copied')
  assert.equal(await app.clipboardText(),preview)
  await app.key('Escape')
  await until(()=>!document.querySelector('dialog'))
  if(locale==='pt-BR'){
    // An edit arrived after the failure, before the retry.
    await app.eval(async (target,version)=>{
      const path='alpha.txt'
      const call=(action,payload)=>window.mirai.command({action,target,payload,version,operationId:crypto.randomUUID()})
      const {revision,base}=await call('draft.read',{path})
      await call('draft.put',{path,revision,base,content:'edited'})
      document.querySelector('.tab-issues button').click()
    },app.scope,PROTOCOL_VERSION)
    await until(()=>!!document.querySelector('dialog .danger:enabled'))
    await app.key('Escape')
    await until(()=>!document.querySelector('dialog'))
    assert.equal(await app.eval(()=>document.querySelectorAll('.workspace-tab').length),3)
    await app.eval(()=>document.querySelector('.tab-issues button').click())
    await until(()=>!!document.querySelector('dialog .danger:enabled'))
    await app.eval(()=>document.querySelector('dialog .primary').click())
  }else await app.eval(()=>document.querySelector('.tab-issues button').click())
  await until(()=>!document.querySelector('.tab-issues') && document.querySelectorAll('.workspace-tab').length===2)
  await app.chord('Mod+Shift+T')
  await until(()=>document.querySelectorAll('.workspace-tab').length===3)
  await app.restartService()
  await until(()=>document.querySelectorAll('.workspace-tab').length===3)
  assert.equal(await app.eval(()=>document.querySelector('[data-tab-key*="alpha.txt"]').dataset.selected),'true')
  const draft=await app.eval((target,version)=>window.mirai.command({action:'draft.read',target,version,
    operationId:crypto.randomUUID(),payload:{path:'alpha.txt'}}),app.scope,PROTOCOL_VERSION)
  assert.equal(draft.dirty,false)
  assert.equal(draft.saved,locale==='pt-BR'?'edited':'alpha.txt')
  assert.deepEqual(await app.eval(()=>Array.from(document.querySelectorAll('.workspace-tab')).slice(1).map(el=>JSON.parse(el.dataset.tabKey).at(-1))),['alpha.txt','beta.txt'])
})

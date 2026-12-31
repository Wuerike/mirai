import assert from 'node:assert/strict'
import {readFile,unlink,writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import test from 'node:test'
import {command} from '@mirai/contracts'
import {readConfig} from '@mirai/contracts/jsonc'
import {buildFixtures,desktop} from '../review/harness.mjs'

await buildFixtures()
async function setup(t){
  const app=await desktop(t,'naming',{visible:true})
  const call=(action,payload={},target=app.scope)=>app.eval(req=>window.mirai.command(req),command(action,target,payload))
  const wait=async (condition,...args)=>t.waitFor(async()=>assert.ok(await app.eval(condition,...args),String(condition)),{timeout:12000})
  const click=selector=>app.eval(s=>document.querySelector(s).click(),selector)
  await wait(()=>document.hasFocus() && document.querySelector('.nav-session[aria-current]')!==null)
  await app.eval(()=>{
    window.notifications=[]
    window.Notification=class {
      constructor(title,{body}){this.title=title;this.body=body;window.notifications.push(this)}
      close(){this.closed=true}
    }
  })
  const first=(await call('tabs.read')).tabs[0].target
  const {target:second}=await call('session.create',{provider:'claude',accessMode:'ask-for-approval'})
  const send=(target,text)=>call('chat.send',{text},target)
  await wait(()=>document.querySelectorAll('.session-row > .nav-session').length===2)
  return {app,call,wait,click,first,second,send}
}

test('Avisos preservam a sessão aberta e por padrão só chamam o sistema em segundo plano',async t=>{
  const {app,call,wait,click,first,second,send}=await setup(t)
  await click('.nav-session:not([aria-current])')
  await wait(()=>document.querySelectorAll('.session-row > .nav-session')[1].ariaCurrent==='page')
  await call('workspace.create',{title:'Busca',selection:[]},{environmentId:app.scope.environmentId})
  await wait(()=>document.querySelectorAll('.nav-activity-link').length===2)
  await click('.nav-activity-link:not([aria-current])')
  await wait(()=>document.querySelector('.nav-activity-link[aria-current]')?.textContent.includes('Busca'))
  await send(first,'NAME none')
  await wait(()=>!!document.querySelector('.nav-activity-link[data-session-alert]'))
  await click('.nav-activity-link[data-session-alert]')
  await wait(()=>document.querySelectorAll('.session-row > .nav-session')[1]?.ariaCurrent==='page')
  await wait(()=>!!document.querySelector('.nav-session[data-session-alert="sessionReady"]'))
  assert.equal(await app.eval(()=>document.querySelector('.nav-session[data-session-alert]').ariaCurrent),null)
  assert.equal(await app.eval(()=>document.querySelectorAll('.nav-activity-link[data-session-alert]').length),0)
  assert.ok(await app.eval(()=>{
    const style=getComputedStyle(document.querySelector('.nav-session[data-session-alert]').parentElement,'::after')
    return matchMedia('(prefers-reduced-motion: reduce)').matches ? style.animationName==='none' : style.animationIterationCount==='infinite'
  }))
  await click('.nav-session[data-session-alert]')
  await wait(()=>!document.querySelector('[data-session-alert]'))
  await send(second,'NAME fail')
  await wait(()=>!!document.querySelector('.nav-session[data-session-alert="turnFailed"]'))
  assert.equal(await app.eval(()=>window.notifications.length),0)
  await app.minimize()
  await wait(()=>!document.hasFocus())
  await send(second,'NAME none')
  await wait(()=>window.notifications.length===1)
  assert.equal(await app.eval(()=>window.notifications[0].title),'Sessão pronta')
  await app.eval(()=>window.notifications[0].onclick())
  await wait(()=>document.hasFocus() && document.querySelectorAll('.session-row > .nav-session')[1].ariaCurrent==='page')
  await wait(()=>!document.querySelector('[data-session-alert]') && window.notifications[0].closed)
  await send(first,'NAME question')
  await wait(()=>!!document.querySelector('.nav-session[data-session-alert="questionPending"]'))
  await click('.nav-session[data-session-alert]')
  await wait(()=>!document.querySelector('[data-session-alert]') && !!document.querySelector('.nav-status .attention'))
  await send(second,'NAME approval')
  await wait(()=>!!document.querySelector('.nav-session[data-session-alert="approvalPending"]'))
  assert.equal(await app.eval(()=>window.notifications.length),1)
  await app.reload()
  await wait(()=>document.querySelectorAll('.session-row > .nav-session').length===2)
  assert.equal(await app.eval(()=>document.querySelectorAll('[data-session-alert]').length),0)
})

test('Responder à pergunta mantém a aprovação não lida sem repetir o aviso do sistema',async t=>{
  const {app,call,wait,second,send}=await setup(t)
  await app.minimize()
  await wait(()=>!document.hasFocus())
  await send(second,'NAME approval')
  await wait(()=>window.notifications.length===1 && !!document.querySelector('.nav-session[data-session-alert="approvalPending"]'))
  await send(second,'NAME question')
  await wait(()=>window.notifications.length===2 && !!document.querySelector('.nav-session[data-session-alert="questionPending"]'))
  const {events}=await call('events.read',{after:0},{environmentId:second.environmentId})
  const question=events.find(event=>event.kind==='chat.request' && event.payload.kind==='question')
  await call('chat.respond',{requestId:question.payload.requestId,answers:{'Formato?':'Texto'}},second)
  await wait(()=>window.notifications[1].closed && !!document.querySelector('.nav-session[data-session-alert="approvalPending"]'))
  assert.equal(await app.eval(()=>window.notifications.length),2)
})

test('Avisos do sistema respeitam a escolha por atividade, por sessão ou desativada',async t=>{
  const {app,call,wait,click,first,second,send}=await setup(t)
  const field='mirai.sessions.systemNotifications'
  const saved=async()=>readConfig(await readFile(join(app.dir,'electron','settings.json'),'utf8'))[field]
  async function settings(value){
    await click('.rail-settings')
    await wait(()=>!!document.querySelector('[data-settings-page=sessions]'))
    await click('[data-settings-page=sessions]')
    await wait((id,expected)=>document.getElementById(id)?.value===expected,field,value)
  }
  const choose=mode=>app.eval((id,value)=>{
    const select=document.getElementById(id)
    select.value=value
    select.dispatchEvent(new Event('change',{bubbles:true}))
  },field,mode)
  async function back(mode){
    await t.waitFor(async()=>assert.equal(await saved(),mode))
    await click('.activity-rail > button:first-child')
    await wait(()=>document.hasFocus()&&!!document.querySelector('.nav-session[aria-current]'))
  }
  await settings('app')
  const marker=join(app.dir,'fail-preference-save')
  await writeFile(marker,'')
  await choose('activity')
  const issue='.session-issue[data-field="'+field+'"]'
  await wait(s=>document.querySelectorAll(s).length===1,issue)
  await unlink(marker)
  await click(issue+' button:enabled')
  await back('activity')
  await send(second,'NAME none')
  await wait(()=>!!document.querySelector('.nav-session[data-session-alert]'))
  assert.equal(await app.eval(()=>window.notifications.length),0)
  await call('workspace.create',{title:'Busca',selection:[]},{environmentId:app.scope.environmentId})
  await wait(()=>document.querySelectorAll('.nav-activity-link').length===2)
  await click('.nav-activity-link:not([aria-current])')
  await wait(()=>document.querySelector('.nav-activity-link[aria-current]')?.textContent.includes('Busca'))
  assert.equal(await app.eval(()=>window.notifications.length),0)
  await send(first,'NAME none')
  await wait(()=>window.notifications.length===1)
  await app.eval(()=>window.notifications[0].onclick())
  await wait(()=>window.notifications[0].closed && !!document.querySelector('.nav-session[data-session-alert]'))
  assert.equal(await app.eval(()=>document.querySelector('.nav-activity-link[aria-current]').hasAttribute('data-session-alert')),false)
  assert.ok(await app.eval(()=>document.querySelectorAll('.nav-session')[1].hasAttribute('data-session-alert')))
  // The archive's empty state hides the current activity, even though its tabs are retained.
  await click('.activity-rail > button:nth-child(3)')
  await wait(()=>!!document.querySelector('.activity-rail > button:nth-child(3)[aria-current]') && !document.querySelector('.workspace-panes'))
  await send(first,'NAME none')
  await wait(()=>window.notifications.length===2)
  await app.eval(()=>window.notifications[1].onclick())
  await wait(()=>window.notifications[1].closed && !!document.querySelector('.nav-session[aria-current]'))
  await settings('activity')
  await choose('session')
  await back('session')
  assert.equal(await app.eval(()=>window.notifications.length),2)
  await send(second,'NAME fail')
  await wait(()=>window.notifications.length===3)
  await settings('session')
  await choose('off')
  await wait(()=>window.notifications[2].closed)
  await back('off')
  await app.minimize()
  await wait(()=>!document.hasFocus())
  await send(second,'NAME none')
  await wait(()=>!!document.querySelector('.nav-session[data-session-alert="sessionReady"]'))
  assert.equal(await app.eval(()=>window.notifications.length),3)
  await app.restart()
  await wait(()=>!!document.querySelector('.rail-settings'))
  await settings('off')
  await click('[data-restore="'+field+'"]:enabled')
  await wait(id=>document.getElementById(id)?.value==='app',field)
  await t.waitFor(async()=>assert.equal(await saved(),undefined))
})

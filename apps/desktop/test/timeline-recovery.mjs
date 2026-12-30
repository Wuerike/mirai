import {selectedSession,unobstructed} from '../review/recovery.mjs'
import assert from 'node:assert/strict'
import {writeFile,mkdir,realpath} from 'node:fs/promises'
import {join} from 'node:path'
import test from 'node:test'
import {setTimeout as delay} from 'node:timers/promises'
import {command} from '@mirai/contracts'
import {buildFixtures,desktop} from '../review/harness.mjs'

const output=process.env.MIRAI_TAB_CAPTURES
const failed='.turn-end[data-state=failed][data-cause=agentDisconnected]'
const field='.composer-field textarea'
const sendIssue='.message-send-issue[data-operation="chat.send"]'
const link='.chat-markdown a'
const copy='.message-copy-issue'
const panel='dialog:has(> .dialog-body > .tab-diagnostics)'
await buildFixtures()
for(const locale of ['pt-BR','en-US'])test(`Timeline recovery · ${locale}`,async t=>{
  const app=await desktop(t,'picker-timeline',{locale,visible:true})
  await app.resize([1100,720])
  const messages={}
  if(output)await mkdir(join(output,locale),{recursive:true})
  async function wait(predicate,...args){
    for(let i=0;i<150;i++){
      if(await app.eval(predicate,...args))return
      await delay(75)
    }
    assert.fail(predicate+' '+args.join(' ')+'\n'+await app.eval(()=>document.body.innerText.slice(-850)))
  }
  const visible=s=>wait(s=>!!document.querySelector(s),s)
  const gone=s=>wait(s=>!document.querySelector(s),s)
  async function enter(selector){
    await visible(selector)
    await app.eval(s=>document.querySelector(s).focus(),selector)
    await app.key('Enter')
  }
  async function snap(code,selector){
    await visible(selector)
    await app.eval(s=>document.querySelector(s).scrollIntoView({block:'nearest'}),selector)
    await delay(240)
    const result=await app.eval(s=>{
      const el=document.querySelector(s),box=el.getBoundingClientRect()
      return {text:el.innerText.replace(/[\uE000-\uF8FF]\n?/gu,''),count:document.querySelectorAll(s).length,
        fits:box.top>=-1&&box.left>=-1&&box.right<=innerWidth+1&&box.bottom<=innerHeight+1&&el.scrollWidth<=el.clientWidth+1}
    },selector)
    assert.equal(result.count,1,code)
    assert.ok(result.fits,code)
    assert.doesNotMatch(await app.eval(()=>document.body.innerText),/SECRET|private-folder|Falha de detecção no ensaio/)
    messages[code]=result.text
    await unobstructed(app,code)
    if(output){
      await app.capture(join(output,locale,code+'.png'))
      await writeFile(join(output,locale,'messages.json'),JSON.stringify(messages,null,2))
    }
    return result.text
  }
  async function diagnostics(selector,operation){
    const button=selector+' [data-turn-details]'
    const before=await app.clipboardText()
    await enter(button)
    await visible('.tab-diagnostics')
    const text=await snap('details','.tab-diagnostics')
    assert.equal(JSON.parse(text).operation,operation)
    assert.doesNotMatch(text,/SECRET|private-folder|Falha de detecção no ensaio|mirai-desktop-test|portal-clientes|customer-portal/)
    await app.key('Escape')
    await gone('.tab-diagnostics')
    assert.equal(await app.clipboardText(),before)
    await enter(button)
    await enter(panel+' .primary')
    await visible(panel+' [role=status]')
    assert.equal(await app.clipboardText(),text)
    await app.key('Escape')
    await gone('.tab-diagnostics')
  }
  const pt=locale==='pt-BR'
  const call=(action,payload={},target=app.scope)=>app.eval(request=>window.mirai.command(request),command(action,target,payload))
  await visible('.workspace-tab')
  await call('workspace.rename',{title:pt?'Portal de clientes':'Customer portal'})
  const {path}=await call('workspace.verifyAccess')
  assert.ok((await realpath(path)).startsWith(join(await realpath(app.dir),'activities')+'/'))
  await writeFile(join(path,'report.txt'),'Milestone 407',{flag:'wx'})
  await visible(failed)
  await app.eval(()=>{
    const api=window.mirai
    const state={copy:false,open:false,sends:0,links:0}
    window.timelineTest=state
    const writeText=navigator.clipboard.writeText.bind(navigator.clipboard)
    navigator.clipboard.writeText=async text=>{
      if(state.copy)throw new DOMException('SECRET','NotAllowedError')
      await writeText(text)
    }
    window.mirai={...api,command:async request=>{
      if(request.action==='chat.send'){
        state.sends++
        throw Object.assign(Error('SECRET /private-folder/'),{code:'EACCES'})
      }
      if(request.action==='files.resolveLink'){
        state.links++
        if(state.open==='invalid')return {kind:'file',path:'report.txt',target:{environmentId:'other',workspaceId:'other'}}
        if(!state.open)throw Object.assign(Error('SECRET /private-folder/'),{code:'EACCES'})
      }
      return api.command(request)
    }}
  })
  const state=()=>app.eval(()=>window.timelineTest)
  const draft=pt?'Revisar o cronograma':'Review the schedule'
  const preserved=()=>wait((s,v)=>document.querySelector(s)?.value===v,field,draft)
  const focused=()=>wait(s=>document.activeElement===document.querySelector(s),field)
  await visible(field+':enabled')
  await app.eval(s=>document.querySelector(s).focus(),field)
  await app.type(draft)
  await preserved()
  await snap('interrupted','.turn-end[data-state=interrupted]')
  await snap('limit','.turn-end[data-state=limit]')
  await snap('unknown','.turn-end[data-state=failed][data-cause=unknown]')
  await snap('failed',failed)
  await diagnostics(failed,'turn.completed')
  assert.equal(JSON.parse(messages.details).cause,'agentDisconnected')
  for(const secret of [path,draft,'report.txt'])assert.ok(!messages.details.includes(secret))
  await app.resize([500,480])
  await snap('compact',failed)
  await app.resize([1100,720])
  await enter(failed+' [data-turn-review]')
  await focused()
  await preserved()
  assert.equal((await state()).sends,0)
  await visible('.composer-send:enabled')
  await app.key('Enter')
  await snap('send',sendIssue+'[data-outcome=unchanged]')
  assert.ok(messages.send.includes(pt?'Confira a permissão':'Check access'))
  await preserved()
  const clipboard=await app.clipboardText()
  await app.eval(()=>{window.timelineTest.copy=true})
  await enter('.user-message .user-actions button')
  await snap('copy',copy)
  assert.equal(await app.clipboardText(),clipboard)
  await app.eval(()=>{window.timelineTest.copy=false})
  await enter(copy+' button:enabled')
  await gone(copy)
  assert.equal(await app.clipboardText(),draft)
  await snap('recovered','.user-bubble')
  await enter(sendIssue+' [data-message-review]')
  await focused()
  await preserved()
  assert.equal((await state()).sends,1)
  await gone(sendIssue)
  await enter('.fold-toggle[aria-expanded=false]')
  await enter('.tool-row .tool-path')
  await snap('tool','.recovery-list .chat-link-issue')
  await enter('.fold-toggle[aria-expanded=true]')
  await enter(link)
  await snap('link','.chat-link-issue')
  await enter('.chat-link-issue button:last-child')
  await visible('.tab-diagnostics')
  const diagnostic=await app.eval(()=>document.querySelector('.tab-diagnostics').innerText)
  assert.equal(JSON.parse(diagnostic).operation,'files.resolveLink')
  assert.doesNotMatch(diagnostic,/report.txt|SECRET|private-folder/)
  await app.key('Escape')
  await gone('.tab-diagnostics')
  await app.eval(()=>{window.timelineTest.open='invalid'})
  await enter('.chat-link-issue [data-link-retry]')
  await wait(()=>window.timelineTest.links===3&&!!document.querySelector('.chat-link-issue [aria-busy=false]'))
  assert.equal(await app.eval(()=>document.querySelectorAll('.file-bar').length),0)
  await app.eval(()=>{window.timelineTest.open=true})
  await enter('.chat-link-issue [data-link-retry]')
  await wait(()=>document.querySelector('.code-editor .view-line')?.innerText.replaceAll('\u00a0',' ')==='Milestone 407')
  await snap('opened','.file-bar')
  assert.equal((await state()).links,4)
  assert.equal((await state()).sends,1)
  await enter('.nav-session')
  await preserved()
  await selectedSession(call,(await call('tabs.read')).tabs.find(tab=>tab.kind==='session').target)
  await app.restart()
  await app.resize([1100,720])
  await visible(failed)
  await preserved()
  await gone(sendIssue)
  await snap('reopened',failed)
  assert.equal(messages.reopened,messages.failed)
})

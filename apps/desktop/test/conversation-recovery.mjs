import assert from 'node:assert/strict'
import {writeFile,mkdir,unlink} from 'node:fs/promises'
import {join} from 'node:path'
import test from 'node:test'
import {setTimeout as delay} from 'node:timers/promises'
import {command} from '@mirai/contracts'
import {buildFixtures,desktop} from '../review/harness.mjs'

const output=process.env.MIRAI_TAB_CAPTURES
const notice='.history-access',allow=notice+' [data-allow-history]:enabled'
const issue='.history-issue[data-operation="chat.allowHistory"]'
const retry=issue+' button:enabled'
const field='.composer-field textarea'
const detection='.conversation-body .agent-detection-note'
const previous='.previous-conversations'
const panel='dialog:has(> .dialog-body > .tab-diagnostics)'
await buildFixtures()
for(const locale of ['pt-BR','en-US'])test(`Conversation recovery · ${locale}`,async t=>{
  const app=await desktop(t,'picker-history',{locale,visible:true})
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
    if(output){
      await app.capture(join(output,locale,code+'.png'))
      await writeFile(join(output,locale,'messages.json'),JSON.stringify(messages,null,2))
    }
    return result.text
  }
  async function diagnostics(selector,operation){
    const button=selector+' button:nth-of-type(2)'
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
  const marker=join(app.dir,'agent-detection-failure')
  await writeFile(marker,'')
  await app.reload()
  await visible('.chat-note.actions [data-detect-agent]:enabled')
  await delay(220)
  if(await app.eval(()=>!!document.querySelector("dialog.agent-setup[open]"))){
    await app.key("Escape")
    await gone("dialog.agent-setup")
  }
  await snap('detection',detection)
  await unlink(marker)
  await enter('.chat-note.actions [data-detect-agent]:enabled')
  await gone(detection)
  await visible(allow)
  await visible(field+':enabled')
  const draft=pt?'Revisar o cronograma':'Review the schedule'
  const preserved=()=>wait((s,v)=>document.querySelector(s)?.value===v,field,draft)
  await app.eval(s=>document.querySelector(s).focus(),field)
  await app.type(draft)
  await preserved()
  await snap('previous',notice)
  await app.eval(()=>{
    const api=window.mirai
    const state={mode:'denied',requests:[],checks:[],sends:0}
    window.consentTest=state
    const fail=code=>{throw Object.assign(Error('SECRET /private-folder/'),{code})}
    window.mirai={...api,command:async request=>{
      const {action,payload,operationId,target}=request
      if(action==='chat.send'){
        state.sends++
        fail('EACCES')
      }
      if(action==='chat.allowHistory'){
        state.requests.push({operationId,target})
        if(state.mode==='denied')fail('EACCES')
        if(state.mode==='offline')fail('serviceDisconnected')
        assertNeverReplay()
        await api.command(request)
        fail('serviceDisconnected')
      }
      if(action==='chat.historyStatus'){
        state.checks.push(payload.operationId)
        if(state.mode==='offline')fail('serviceDisconnected')
      }
      return api.command(request)
    }}
    function assertNeverReplay(){
      if(state.requests.length!==3||state.mode!=='lost')fail('invalidOperation')
    }
  })
  const mode=value=>app.eval(value=>{window.consentTest.mode=value},value)
  const state=()=>app.eval(()=>window.consentTest)
  await enter(allow)
  const refused=issue+'[data-outcome=unchanged]'
  await snap('denied',refused)
  const first=await state()
  assert.equal(first.requests.length,1)
  assert.ok(first.checks.includes(first.requests[0].operationId))
  await diagnostics(issue,'chat.allowHistory')
  const {target}=first.requests[0]
  for(const secret of [draft,'Milestone 407',target.sessionId,target.conversationId])assert.ok(!messages.details.includes(secret))
  await app.resize([500,480])
  await snap('compact',issue)
  await app.resize([1100,720])
  await enter(retry)
  await gone(issue)
  await visible(allow)
  await preserved()
  assert.equal((await state()).requests.length,1)
  await mode('offline')
  await enter(allow)
  await snap('unknown',issue+'[data-outcome=unknown]')
  await gone(allow)
  await preserved()
  await mode('online')
  await enter(retry)
  await snap('reviewed',refused)
  const reviewed=await state()
  assert.equal(reviewed.requests.length,2)
  assert.equal(reviewed.checks.at(-1),reviewed.requests[1].operationId)
  await enter(retry)
  await gone(issue)
  await visible(allow)
  assert.equal((await state()).requests.length,2)
  await mode('lost')
  await enter(allow)
  await gone(notice)
  await gone(issue)
  await preserved()
  const confirmed=await state()
  assert.equal(confirmed.requests.length,3)
  assert.equal(confirmed.sends,0)
  assert.ok(confirmed.requests.every(r=>r.target.conversationId===target.conversationId))
  const {operationId}=confirmed.requests.at(-1)
  async function verify(){
    const result=await call('chat.historyStatus',{operationId},target)
    assert.equal(result.allowed,true)
    assert.equal(result.previous,true)
  }
  await verify()
  await enter(previous+' summary')
  await wait(s=>document.querySelector(s)?.innerText.includes('Milestone 407'),previous)
  await snap('allowed',previous)
  await app.restart()
  await app.resize([1100,720])
  await visible(previous)
  await gone(notice)
  await gone(issue)
  await preserved()
  await verify()
  await snap('reopened',previous+' summary')
})

import assert from 'node:assert/strict'
import {writeFile,mkdir,unlink} from 'node:fs/promises'
import {join} from 'node:path'
import test from 'node:test'
import {setTimeout as delay} from 'node:timers/promises'
import {command} from '@mirai/contracts'
import {buildFixtures,desktop} from '../review/harness.mjs'

const output=process.env.MIRAI_TAB_CAPTURES
const notice='.connection-recovery'
const auth='codexRequiresSignInRunCodexLoginIn'
const history='codexHistoryUnavailable'
const retry='[data-reconnect]:enabled'
const field='.composer-field textarea'
const login='.agent-login-issue[data-provider=codex]'
const panel='dialog:has(> .dialog-body > .tab-diagnostics)'
await buildFixtures()
for(const locale of ['pt-BR','en-US'])test(`Agent reconnection recovery · ${locale}`,async t=>{
  const app=await desktop(t,'native-commands',{locale,visible:true})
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
  async function diagnostics(key,cause){
    const button='[data-connection-details]'
    const before=await app.clipboardText()
    await enter(button)
    await visible('.tab-diagnostics')
    const text=await snap(key,'.tab-diagnostics')
    assert.equal(JSON.parse(text).operation,'chat.reconnect')
    assert.equal(JSON.parse(text).cause,cause)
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
  const marker=join(app.dir,'acpx-open-unavailable')
  const {target}=await call('session.create',{accessMode:'full-access',provider:'codex'})
  await wait(()=>document.querySelectorAll('.nav-session').length===2)
  await writeFile(marker,'history')
  await app.eval(()=>document.querySelectorAll('.nav-session')[1].focus())
  await app.key('Enter')
  await visible(notice+'[data-cause='+history+']')
  const draft=pt?'Revisar o cronograma':'Review the schedule'
  const preserved=()=>wait((s,v,id)=>{
    const input=document.querySelector(s)
    return input?.id.includes(id)&&input.value===v
  },field,draft,target.sessionId)
  await app.eval(s=>document.querySelector(s).focus(),field)
  await app.type(draft)
  await preserved()
  await snap('history',notice)
  await diagnostics('details',history)
  await app.resize([500,480])
  await snap('compact','.connection-error')
  await app.resize([1100,720])
  await app.eval(()=>{
    const api=window.mirai
    const state={mode:'normal',requests:[],checks:[],sends:0,logins:0,sessions:0}
    window.reconnectTest=state
    const fail=code=>{throw Object.assign(Error('SECRET /private-folder/'),{code})}
    window.mirai={...api,command:async request=>{
      const {action,payload,operationId,target}=request
      if(action==='chat.send'){
        state.sends++
        fail('EACCES')
      }
      if(action==='session.create'){
        state.sessions++
        fail('EACCES')
      }
      if(action==='providers.login'){
        state.logins++
        fail('invalidAccess')
      }
      if(action==='chat.reconnect'){
        state.requests.push({provider:payload.provider,operationId,target})
        if(state.mode==='offline')fail('serviceDisconnected')
        if(state.mode==='lost'){
          await api.command(request)
          fail('serviceDisconnected')
        }
      }
      if(action==='chat.connectionStatus'){
        state.checks.push(payload.operationId)
        if(state.mode==='offline')fail('serviceDisconnected')
      }
      return api.command(request)
    }}
  })
  const mode=value=>app.eval(value=>{window.reconnectTest.mode=value},value)
  const state=()=>app.eval(()=>window.reconnectTest)
  await enter('[data-connection-new]:enabled')
  await snap('create','.connection-new-issue[data-outcome=unchanged]')
  assert.equal((await state()).sessions,1)
  assert.equal(await app.eval(()=>document.querySelectorAll('.nav-session').length),2)
  await preserved()
  await writeFile(marker,'auth')
  await enter(retry)
  await snap('auth',notice+'[data-cause='+auth+']')
  await diagnostics('auth-details',auth)
  for(const key of ['details','auth-details']){
    for(const secret of [target.sessionId,target.conversationId,draft,app.dir])assert.ok(!messages[key].includes(secret))
  }
  await preserved()
  await enter('[data-connection-login]:enabled')
  await snap('login',login+'[data-outcome=unchanged]')
  await enter(login+' button:nth-of-type(3)')
  await gone(login)
  assert.equal((await state()).logins,1)
  await mode('offline')
  await enter(retry)
  await snap('unknown',notice+'[data-outcome=unknown]')
  await preserved()
  const first=await state()
  assert.equal(first.requests.length,2)
  assert.equal(first.checks.at(-1),first.requests.at(-1).operationId)
  await mode('normal')
  await enter(retry)
  await gone(notice+'[data-outcome=unknown]')
  await visible(retry)
  const verified=await state()
  assert.deepEqual(verified.requests,first.requests)
  assert.equal(verified.checks.at(-1),first.requests.at(-1).operationId)
  assert.equal(verified.checks.length,first.checks.length+1)
  await unlink(marker)
  await mode('lost')
  await enter(retry)
  await gone(notice)
  await preserved()
  const done=await state()
  assert.equal(done.requests.length,3)
  assert.equal(done.sends,0)
  assert.ok(done.requests.every(r=>r.provider==='codex'&&r.target.conversationId===target.conversationId))
  assert.equal((await call('chat.connectionStatus',{provider:'codex',operationId:done.requests.at(-1).operationId},target)).status,'connected')
  await snap('recovered','.composer-field')
  await app.restart()
  await app.resize([1100,720])
  await preserved()
  await gone(notice)
  await snap('reopened','.composer-field')
  assert.equal(await app.eval(()=>document.querySelectorAll('.nav-session').length),2)
})

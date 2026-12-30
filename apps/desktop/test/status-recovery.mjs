import assert from 'node:assert/strict'
import {writeFile,mkdir} from 'node:fs/promises'
import {join} from 'node:path'
import test from 'node:test'
import {setTimeout as delay} from 'node:timers/promises'
import {command} from '@mirai/contracts'
import {buildFixtures,desktop} from '../review/harness.mjs'

const output=process.env.MIRAI_TAB_CAPTURES
const field='.composer-field textarea'
const status='dialog.agent-panel.agent-status'
const grid=status+' .agent-status-grid'
const facts=status+' .agent-facts'
const issue=operation=>'.status-issue[data-operation="'+operation+'"]'
const info=issue('status.read')
const usage=issue('usage.read')
const copy=issue('clipboard.writeText')
const refresh=status+' footer button:first-child[aria-busy=false]'
const quota=status+' .agent-readings .agent-metric:not(.agent-context) progress'
const panel='dialog:has(> .dialog-body > .tab-diagnostics)'
await buildFixtures()
for(const locale of ['pt-BR','en-US'])test(`Status panel recovery · ${locale}`,async t=>{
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
  await visible(field+':enabled')
  const {target}=await call('session.create',{provider:'codex',accessMode:'ask-for-approval'})
  await enter('.nav-session:not([aria-current]):has(.nav-session-title)')
  const active=()=>wait((s,id)=>document.querySelector(s)?.id.includes(id),field,target.sessionId)
  await active()
  async function open(){
    await app.eval(s=>document.querySelector(s).focus(),field)
    await app.type('/status')
    await wait(s=>document.querySelector(s)?.value==='/status',field)
    await app.key('Enter')
    await visible(grid)
    await visible(refresh)
  }
  async function close(){
    await app.key('Escape')
    await gone(status)
    await wait(s=>document.activeElement===document.querySelector(s)&&document.activeElement.value==='',field)
  }
  await app.eval(()=>{
    const api=window.mirai
    const state={mode:'offline',usage:0,info:0,sends:0,copies:[]}
    window.statusTest=state
    const fail=code=>{throw Object.assign(Error('SECRET /private-folder/'),{code})}
    const original=navigator.clipboard.writeText.bind(navigator.clipboard)
    navigator.clipboard.writeText=async text=>{
      if(state.mode==='copy'){
        state.copies.push(text)
        throw new DOMException('SECRET','NotAllowedError')
      }
      await original(text)
    }
    window.mirai={...api,command:async request=>{
      const {action,payload}=request
      if(action==='chat.send'){state.sends++;fail('EACCES')}
      if(action==='chat.codexComposer'&&payload.action==='status.read'){
        state.info++
        if(state.mode==='offline')fail('serviceDisconnected')
        const result=await api.command(request)
        state.thread=result.threadId
        if(state.mode==='invalid')return {...result,threadId:'SECRET',account:'SECRET'}
        if(state.mode==='account')return {...result,account:undefined,accountUnavailable:true}
        return result
      }
      if(action==='usage.read'&&payload.statusPanel){
        state.usage++
        if(state.mode==='usage')fail('serviceDisconnected')
        if(state.mode==='empty')return api.command(request)
        const stale=state.mode==='stale'
        const summary={label:'5h',percent:stale?32:21}
        return {subscription:{provider:'codex',status:stale?'stale':'available',updatedAt:Date.now()-(stale?600000:0),
          windows:[summary],balances:[],summary}}
      }
      return api.command(request)
    }}
  })
  const mode=value=>app.eval(value=>{window.statusTest.mode=value},value)
  const state=()=>app.eval(()=>window.statusTest)
  const metric=percent=>wait((s,n)=>document.querySelector(s)?.value===n,quota,percent)
  const account=()=>wait(s=>document.querySelector(s)?.textContent.includes('ChatGPT'),facts)
  const hidden=async()=>{
    const native=await app.eval(s=>document.querySelector(s).innerText,facts)
    assert.ok(!native.includes((await state()).thread))
    assert.doesNotMatch(native,/ChatGPT/)
  }
  async function update(value){
    const before=await state()
    await mode(value)
    await enter(refresh)
    await wait(n=>window.statusTest.info>n,before.info)
    await visible(refresh)
    await wait(s=>document.activeElement===document.querySelector(s),refresh)
  }
  await open()
  await metric(21)
  await snap('info',info)
  await diagnostics(info,'status.read')
  assert.doesNotMatch(messages.details,/ChatGPT|5h|21%/)
  await app.resize([500,480])
  await snap('compact',info)
  await app.resize([1100,720])
  const start=await state()
  await mode('normal')
  await enter(info+' button:enabled')
  await gone(info)
  await account()
  await metric(21)
  assert.equal((await state()).usage,start.usage)
  await snap('available',grid)
  await update('offline')
  await snap('previous',info+'[data-stale=true]')
  await hidden()
  await mode('account')
  await enter(info+' button:enabled')
  await snap('account',info+'[data-cause=statusAccountUnavailable]')
  assert.doesNotMatch(await app.eval(s=>document.querySelector(s).innerText,facts),/ChatGPT/)
  await mode('normal')
  await enter(info+' button:enabled')
  await gone(info)
  await account()
  await update('invalid')
  await snap('invalid',info)
  await hidden()
  await update('usage')
  await snap('usage',usage)
  await gone(quota)
  await gone('[data-quota-empty]')
  await account()
  const count=(await state()).info
  await mode('stale')
  await enter(usage+' button:enabled')
  await metric(32)
  await snap('stale',usage+'[data-stale=true]')
  await mode('empty')
  await enter(usage+' button:enabled')
  await gone(usage)
  await gone(quota)
  await snap('empty','[data-quota-empty]')
  assert.equal((await state()).info,count)
  await update('normal')
  await metric(21)
  await mode('copy')
  const before=await app.clipboardText()
  await enter('[data-status-copy]:enabled')
  await snap('copy',copy)
  assert.equal(await app.clipboardText(),before)
  const failed=await state()
  assert.equal(failed.copies.length,1)
  const text=failed.copies[0]
  assert.ok(text.trim())
  assert.doesNotMatch(text,/SECRET|private-folder|ChatGPT|mirai-desktop-test|customer-portal|portal-clientes|5h|21%|79%/)
  for(const id of [failed.thread,target.sessionId,target.conversationId])assert.ok(id&&!text.includes(id))
  await mode('normal')
  await enter(copy+' button:enabled')
  await gone(copy)
  assert.equal(await app.clipboardText(),text)
  const footer=await snap('recovered',status+' footer')
  assert.equal(footer.split(locale==='pt-BR'?'Copiado':'Copied').length,2)
  await close()
  assert.equal((await state()).sends,0)
  await app.restart()
  await app.resize([1100,720])
  await active()
  await open()
  await account()
  await visible('[data-quota-empty]')
  await gone('.status-issue')
  await snap('reopened',grid)
  await close()
})

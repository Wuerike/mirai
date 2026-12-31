import {focusedRecovery,reachable,unobstructed} from '../review/recovery.mjs'
import assert from 'node:assert/strict'
import {writeFile,mkdir} from 'node:fs/promises'
import {join} from 'node:path'
import test from 'node:test'
import {setTimeout as delay} from 'node:timers/promises'
import {command} from '@mirai/contracts'
import {buildFixtures,desktop} from '../review/harness.mjs'

const output=process.env.MIRAI_TAB_CAPTURES
const field='.composer-field textarea'
const trigger='.picker-trigger:enabled'
const picker='.model-catalog-menu:popover-open'
const issue='.model-issue[data-operation="chat.configure"]'
const refused=picker+' '+issue+'[data-outcome=unchanged]'
const unknown=issue+'[data-outcome=unknown]'
const query='.composer-configuration-query'
const initial='.composer-configuration-issue'
const opus='.picker-model-row[data-provider=claude][data-model=opus]'
const star=opus+' [data-picker-star]'
const selected=opus+'[data-selected=true]'
const apply='.picker-footer .primary:enabled'
const panel='dialog:has(> .dialog-body > .tab-diagnostics)'
await buildFixtures()
test('Model picker groups failed agents and retries only the visible failures',async t=>{
  const app=await desktop(t,'picker-composer',{locale:'pt-BR',visible:true,catalogClock:Date.now()-48*60*60_000})
  await app.resize([1440,820])
  const wait=async(selector,present=true)=>t.waitFor(async()=>{
    assert.equal(await app.eval(s=>!!document.querySelector(s),selector),present,selector)
  },{timeout:10000})
  const click=async selector=>{
    await wait(selector)
    await app.eval(s=>document.querySelector(s).click(),selector)
  }
  await wait(trigger)
  await app.eval(()=>{
    const api=window.mirai
    window.failedAgents=['antigravity','codex','copilot','opencode']
    window.retries=[]
    window.mirai={...api,command:async request=>{
      const {provider,catalogPolicy}=request.payload
      if(request.action==='chat.models'){
        if(catalogPolicy==='retry')window.retries.push(provider)
        if(window.failedAgents.includes(provider)){
          if(catalogPolicy==='snapshot')return api.command({...request,payload:{...request.payload,catalogPolicy:'refresh'}})
          const code=request.payload.model&&window.effortCause || (provider==='codex'?'codexCatalogAuth':'serviceDisconnected')
          throw Object.assign(Error('SECRET'),{code})
        }
      }
      return api.command(request)
    }}
  })
  await click(trigger)
  await click('[data-filter=all]')
  const faults=picker+' .recovery-list .model-issue'
  const messages=()=>app.eval(s=>[...document.querySelectorAll(s)].map(el=>el.textContent),faults)
  await t.waitFor(async()=>{
    const notices=await messages()
    assert.equal(notices.length,1)
    for(const label of ['Google Antigravity','Codex','GitHub Copilot','OpenCode','Tentar de novo','Ver detalhes','desatualizadas','Entre na conta do agente'])
      assert.equal(notices[0].split(label).length,2,label)
  })
  await t.waitFor(async()=>assert.ok(await app.eval(s=>{
    const list=document.querySelector(s).closest('.recovery-list')
    return list.scrollHeight<=list.clientHeight+1
  },faults)))
  if(output){
    await mkdir(output,{recursive:true})
    await app.capture(join(output,'grouped.png'))
  }
  await click(faults+' button.ghost-button')
  await wait('.tab-diagnostics')
  const details=await app.eval(()=>document.querySelector('.tab-diagnostics').textContent)
  assert.doesNotMatch(details,/SECRET/)
  assert.deepEqual(JSON.parse(details).map(report=>report.provider).sort(),['antigravity','codex','copilot','opencode'])
  await app.key('Escape')
  await click('.picker-wide-agents [data-filter=codex]')
  await wait(faults+'[data-cause=codexCatalogAuth]')
  await click('.picker-model-row[data-model=gpt] .picker-model-select')
  await wait('[data-effort-retry]')
  const combined=await messages()
  assert.equal(combined.length,1)
  assert.match(combined[0],/modelos e opções de esforço para Codex/)
  assert.equal(combined[0].match(/Entre na conta do agente/g)?.length,1)
  await click('[data-filter=all]')
  assert.equal((await messages())[0].match(/Entre na conta do agente/g)?.length,1)
  await click('.picker-wide-agents [data-filter=codex]')
  await app.eval(()=>{window.effortCause='EACCES'})
  await click('[data-effort-retry]')
  await t.waitFor(async()=>{
    const notices=await messages()
    assert.equal(notices.length,1)
    assert.match(notices[0],/Entre na conta do agente/)
    assert.match(notices[0],/Confira as permissões do agente/)
  })
  await click('[data-filter=all]')
  const all=await messages()
  assert.equal(all.length,1)
  assert.equal(all[0].match(/Entre na conta do agente/g)?.length,1)
  assert.equal(all[0].match(/Confira as permissões do agente/g)?.length,1)
  await click('.picker-wide-agents [data-filter=claude]')
  await app.eval(()=>{window.failedAgents=['copilot'];window.retries=[]})
  await click('[data-filter=all]')
  await click('[data-retry=all]')
  await wait('[data-retry=copilot]')
  assert.deepEqual(await app.eval(()=>window.retries.sort()),['antigravity','codex','copilot','opencode'])
  await app.eval(()=>{window.failedAgents=[];window.retries=[]})
  await click('[data-retry=copilot]')
  await wait(faults,false)
  assert.deepEqual(await app.eval(()=>window.retries),['copilot'])
  await wait('.picker-model-row[data-model=gpt]')
})

for(const locale of ['pt-BR','en-US'])test(`Model picker recovery · ${locale}`,async t=>{
  const app=await desktop(t,'picker-composer',{locale,visible:true})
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
  const draft=pt?'Rever o plano de entrega':'Review the delivery plan'
  const value=()=>wait((s,v)=>document.querySelector(s)?.value===v,field,draft)
  const filter=id=>enter('.picker-wide-agents [data-filter="'+id+'"]')
  await app.eval(()=>{
    const api=window.mirai
    const state={mode:'query',writes:[],checks:[],sends:0}
    window.modelTest=state
    const fail=code=>{throw Object.assign(Error('SECRET /private-folder/'),{code})}
    const save=Storage.prototype.setItem
    Storage.prototype.setItem=function(key,value){
      if(key==='mirai.modelFavorites'&&state.mode==='quota')throw new DOMException('SECRET','QuotaExceededError')
      return save.call(this,key,value)
    }
    window.mirai={...api,command:async request=>{
      const {action,payload,operationId}=request
      if(action==='chat.send'){state.sends++;fail('EACCES')}
      if(action==='chat.models'){
        if(payload.provider==='claude'&&state.mode==='query')fail('serviceDisconnected')
        if(payload.provider==='codex'&&['query','models','quota'].includes(state.mode))fail('codexCatalogAuth')
        if(payload.provider==='opencode'&&payload.model==='enhanced'&&state.mode==='effort')fail('serviceDisconnected')
      }
      if(action==='chat.configurationStatus'){
        state.checks.push(payload)
        if(state.mode==='offline')fail('serviceDisconnected')
      }
      if(action==='chat.configure'){
        state.writes.push({operationId,payload})
        if(state.mode==='denied')fail('invalidEffort')
        if(state.mode==='offline')fail('serviceDisconnected')
        if(state.mode==='lost'){
          await api.command(request)
          fail('serviceDisconnected')
        }
      }
      return api.command(request)
    }}
  })
  const mode=value=>app.eval(value=>{window.modelTest.mode=value},value)
  const state=()=>app.eval(()=>window.modelTest)
  const {target}=await call('session.create',{accessMode:'ask-for-approval',provider:'claude',model:'legacy'})
  await enter('.nav-session:not([aria-current]):has(.nav-session-title)')
  await wait((s,id)=>document.querySelector(s)?.id.includes(id),field,target.sessionId)
  await app.eval(s=>document.querySelector(s).focus(),field)
  await app.type(draft)
  await value()
  await snap('query',query)
  await diagnostics(query,'chat.models')
  assert.ok(!messages.details.includes(draft))
  await mode('models')
  await enter(query+' button:enabled')
  await gone(query)
  await snap('initial',initial)
  const label=()=>app.eval(s=>document.querySelector(s)?.getAttribute('aria-label'),'.picker-trigger')
  const original=await label()
  await app.eval(()=>localStorage.setItem('mirai.modelFavorites','{SECRET'))
  await enter(initial+' button:enabled')
  await visible(picker)
  await visible('[data-filter=all][aria-pressed=true]')
  await visible(star+'[aria-pressed=false]')
  const invalid='.favorite-issue[data-cause=invalidResponse]'
  await snap('favorites',invalid)
  assert.equal(await app.eval(()=>localStorage.getItem('mirai.modelFavorites')),'{SECRET')
  await enter(invalid+' > button:enabled')
  await gone(invalid)
  assert.ok(await app.eval(()=>Object.keys(localStorage).some(key=>
    key.startsWith('mirai.modelFavorites.backup.')&&localStorage.getItem(key)==='{SECRET')))
  await mode('quota')
  await enter(star)
  const quota='.favorite-issue[data-cause=ENOSPC]'
  await snap('star',quota)
  await visible(star+'[aria-pressed=false]')
  await mode('models')
  await enter(quota+' button:enabled')
  await gone(quota)
  assert.equal(await app.eval(()=>localStorage.getItem('mirai.modelFavorites')),'[]')
  await enter(star)
  await visible(star+'[aria-pressed=true]')
  await app.key('Escape')
  await gone(picker)
  await enter(trigger)
  await visible('[data-filter=favorites][aria-pressed=true]')
  await visible(star+'[aria-pressed=true]')
  await filter('codex')
  await snap('models','.recovery-list .model-issue:has([data-retry=codex])')
  await mode('normal')
  await enter('[data-retry=codex]')
  await visible('.picker-model-row[data-model=gpt]')
  await gone('[data-retry=codex]')
  assert.equal(await label(),original)
  await mode('effort')
  await filter('opencode')
  await enter('.picker-model-row[data-model=enhanced] .picker-model-select')
  await snap('effort','.picker-effort-error')
  await visible('.picker-model-row[data-model=enhanced][data-selected=true]')
  await gone(apply)
  assert.equal(await label(),original)
  await mode('normal')
  await enter('[data-effort-retry]')
  await gone('.picker-effort-error')
  await visible('.picker-effort [data-effort=high]')
  await filter('claude')
  await enter(opus+' .picker-model-select')
  await enter('.picker-effort [data-effort=max]')
  await mode('denied')
  await enter(apply)
  await snap('refused',refused)
  await enter(refused+' button:nth-of-type(2)')
  await visible('.tab-diagnostics')
  await app.key('Escape')
  await gone('.tab-diagnostics')
  await visible(refused)
  await visible(selected)
  await visible('[data-effort=max][aria-checked=true]')
  assert.equal(await label(),original)
  await app.resize([500,480])
  await snap('compact',refused)
  await focusedRecovery(app)
  await reachable(app,selected)
  await app.resize([1100,720])
  await enter(refused+' button:enabled')
  await gone(refused)
  await visible(selected)
  assert.equal((await state()).writes.length,1)
  await mode('offline')
  await enter(apply)
  await snap('unknown',picker+' '+unknown)
  await app.key('Escape')
  await gone(picker)
  await snap('outside',unknown)
  await value()
  await enter(trigger)
  await visible(selected)
  await mode('normal')
  await enter(picker+' '+unknown+' button:enabled')
  await snap('verified',refused)
  await enter(refused+' button:enabled')
  await gone(refused)
  const before=await state()
  assert.equal(before.writes.length,2)
  assert.equal(before.checks.at(-1).operationId,before.writes.at(-1).operationId)
  assert.equal(before.writes.at(-1).payload.expected.model,'legacy')
  await visible(selected)
  await visible('[data-effort=max][aria-checked=true]')
  await mode('lost')
  await enter(apply)
  await gone(picker)
  await gone(issue)
  await gone(initial)
  await value()
  await wait(s=>document.querySelector(s)?.textContent.includes('Opus'),trigger)
  await snap('changed',trigger)
  const end=await state()
  assert.equal(end.sends,0)
  assert.equal(end.writes.length,3)
  const last=end.writes.at(-1)
  assert.equal(last.payload.model,'opus')
  assert.equal(last.payload.effort,'max')
  assert.equal((await call('chat.configurationStatus',{operationId:last.operationId,...last.payload},target)).status,'applied')
  await app.restart()
  await app.resize([1100,720])
  await value()
  await enter(trigger)
  await visible('[data-filter=favorites][aria-pressed=true]')
  await visible(selected+' [data-picker-star][aria-pressed=true]')
  await visible('[data-effort=max][aria-checked=true]')
  await gone(issue)
  await snap('reopened','.picker-catalog')
})

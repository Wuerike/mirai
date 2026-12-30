import assert from 'node:assert/strict'
import {writeFile,mkdir} from 'node:fs/promises'
import {join} from 'node:path'
import test from 'node:test'
import {setTimeout as delay} from 'node:timers/promises'
import {command} from '@mirai/contracts'
import {buildFixtures,desktop} from '../review/harness.mjs'

const captures=process.env.MIRAI_TAB_CAPTURES
const section='.subagent-view'
const issue=state=>section+' .subagent-issue[data-state='+state+']'
const nav=state=>'.nav-subagents li.'+state+' button:enabled'
const field='.composer-field textarea'
const panel='dialog:has(> .dialog-body > .tab-diagnostics)'
await buildFixtures()
for(const locale of ['pt-BR','en-US'])test(`Subagent recovery · ${locale}`,async t=>{
  const app=await desktop(t,'picker-subagents',{locale,visible:true})
  await app.resize([1100,720])
  const messages={}
  if(captures)await mkdir(join(captures,locale),{recursive:true})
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
    if(captures){
      await app.capture(join(captures,locale,code+'.png'))
      await writeFile(join(captures,locale,'messages.json'),JSON.stringify(messages,null,2))
    }
    return result.text
  }
  async function diagnostics(selector,operation){
    const button=selector+' [data-task-details]'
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
  await snap('missing',issue('missing'))
  await app.eval(()=>{
    const api=window.mirai
    window.agentSends=0
    window.mirai={...api,command:request=>{
      if(['chat.send','chat.reconnect','session.create'].includes(request.action)){
        window.agentSends++
        return Promise.reject(Error('SECRET'))
      }
      return api.command(request)
    }}
  })
  await enter(issue('missing')+' [data-review-session]')
  await visible(field+':enabled')
  const draft=pt?'Revisar os resultados':'Review results'
  const preserved=()=>wait((s,v)=>document.querySelector(s)?.value===v,field,draft)
  await app.eval(s=>document.querySelector(s).focus(),field)
  await app.type(draft)
  await preserved()
  const toggle='.nav-subagents-toggle'
  await visible(toggle)
  await app.eval(s=>document.querySelector(s).focus(),toggle)
  await app.chord('ArrowLeft')
  await visible(toggle+'[aria-expanded=false]')
  await app.chord('ArrowRight')
  await visible(toggle+'[aria-expanded=true]')
  await visible('.nav-subagents li[data-unavailable=true]')
  await snap('sidebar','.nav-subagents')
  assert.equal(await app.eval(()=>document.querySelectorAll('.nav-subagents li').length),5)
  await gone('.subagent-strip')
  await gone('[title*="SECRET"]')
  await enter('.timeline-row.fold .fold-toggle[aria-expanded=false]')
  await snap('inline','.subagent-row.failed .subagent-issue')
  const states=['failed','stopped','unfinished','completed']
  async function own(state){
    const index=states.indexOf(state)
    const text='Report '+(407+index)
    await wait(t=>document.querySelector('.subagent-view .assistant-bubble')?.textContent.includes(t),text)
    const body=await app.eval(()=>document.querySelector('.subagent-view').innerText)
    for(const [other] of states.entries())if(other!==index)assert.ok(!body.includes('Report '+(407+other)))
    await gone(section+' '+field)
    await gone('[title*="SECRET"]')
  }
  for(const state of states){
    await enter(nav(state))
    await own(state)
    if(state==='completed'){
      await gone(section+' .subagent-issue')
      assert.ok((await snap(state,'.subagent-head')).includes('Docs 410'))
      continue
    }
    await snap(state,issue(state))
    if(state==='failed'){
      await diagnostics(issue(state),'chat.task')
      assert.doesNotMatch(messages.details,/Report 407|API/)
      await app.resize([500,480])
      await snap('compact',issue(state))
      await app.resize([1100,720])
      await enter(issue(state)+' [data-review-session]')
      await preserved()
      await snap('reviewed','.composer-field')
    }
  }
  assert.equal(await app.eval(()=>window.agentSends),0)
  await enter(nav('failed'))
  await own('failed')
  await wait(async target=>{
    const result=await window.mirai.command(target)
    return result.tabs.length===6&&result.tabs.some(t=>t.name==='API'&&result.selected.includes(t.toolUseId))
  },command('tabs.read',app.scope))
  await app.restart()
  await app.resize([1100,720])
  await own('failed')
  await snap('reopened',issue('failed'))
  assert.equal(messages.reopened,messages.failed)
  await enter(issue('failed')+' [data-review-session]')
  await preserved()
})

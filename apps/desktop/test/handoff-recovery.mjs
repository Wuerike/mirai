import assert from 'node:assert/strict'
import {writeFile,mkdir,readFile,unlink} from 'node:fs/promises'
import {join} from 'node:path'
import test from 'node:test'
import {setTimeout as delay} from 'node:timers/promises'
import {command} from '@mirai/contracts'
import {buildFixtures,desktop} from '../review/harness.mjs'

const output=process.env.MIRAI_TAB_CAPTURES
const field='.composer-field textarea'
const trigger='.picker-trigger:enabled'
const picker='.model-catalog-menu:popover-open'
const issue=operation=>'.handoff-issue[data-operation="handoff.'+operation+'"]'
const review='.picker-review'
const apply='.picker-catalog .picker-footer .primary:enabled'
const confirm=review+' .primary:enabled'
const status=state=>'.picker-handoff-status[data-state="'+state+'"]'
const action=name=>'[data-handoff="'+name+'"]:enabled'
const panel='dialog:has(> .dialog-body > .tab-diagnostics)'
await buildFixtures()
for(const locale of ['pt-BR','en-US'])test(`Handoff recovery · ${locale}`,async t=>{
  const app=await desktop(t,'picker',{locale,visible:true})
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
  const draft=pt?'Rever o plano de entrega':'Review the delivery plan'
  const value=()=>wait((s,v)=>document.querySelector(s)?.value===v,field,draft)
  const target=(await call('tabs.read')).tabs[0].target
  const marker=name=>writeFile(join(app.dir,name),'')
  const clear=name=>unlink(join(app.dir,name))
  const trace=async()=> (await readFile(join(app.dir,'agent-transport.jsonl'),'utf8')).trim().split('\n').map(line=>JSON.parse(line))
  const deliveries=async()=> (await trace()).filter(r=>r.action==='send'&&r.text.startsWith('Mirai handoff '))
  await call('chat.send',{text:pt?'Objetivo: Revisar o cronograma':'Goal: Review the schedule'},target)
  await visible('.user-bubble')
  await app.eval(s=>document.querySelector(s).focus(),field)
  await app.type(draft)
  await value()
  await app.eval(()=>{
    const api=window.mirai
    const state={fault:'prepare',calls:[]}
    window.handoffTest=state
    window.mirai={...api,command:async request=>{
      const {action,payload,operationId}=request
      if(action.startsWith('handoff.')){
        state.calls.push({action,payload,operationId})
        if(action==='handoff.'+state.fault)
          throw Object.assign(Error('SECRET /private-folder/'),{code:'EACCES'})
      }
      return api.command(request)
    }}
  })
  const fault=value=>app.eval(value=>{window.handoffTest.fault=value},value)
  const calls=action=>app.eval(action=>window.handoffTest.calls.filter(row=>row.action==='handoff.'+action),action)
  async function choose(provider,model){
    await enter(trigger)
    await enter('.picker-wide-agents [data-filter="'+provider+'"]')
    const row='.picker-model-row[data-provider="'+provider+'"][data-model="'+model+'"]'
    await enter(row+' .picker-model-select')
    await visible(row+'[data-selected=true]')
    await enter(apply)
  }
  async function select(method){
    const radio=review+' input[value="'+method+'"]'
    await visible(radio)
    await app.eval(s=>document.querySelector(s).click(),radio)
    await visible(radio+':checked')
  }
  const provider=name=>wait(name=>document.querySelector('.picker-trigger .picker-provider')?.textContent===name,name)
  await choose('codex','gpt')
  await snap('prepare',issue('prepare'))
  await fault('')
  await enter(issue('prepare')+' button:enabled')
  await gone(issue('prepare'))
  assert.equal((await calls('prepare')).length,1)
  await enter(apply)
  await visible(review)
  await select('history')
  await snap('review',review)
  await call('chat.send',{text:pt?'AGUARDAR TURNO':'WAIT FOR TURN'},target)
  await visible(review+' .primary:disabled')
  await snap('blocked',review+' .picker-footer')
  await fault('cancel')
  await enter(review+' header button')
  await snap('cancel',issue('cancel'))
  await marker('terminar-turno')
  await fault('')
  await enter(issue('cancel')+' button:enabled')
  await gone(issue('cancel'))
  const cancellations=await calls('cancel')
  assert.equal(cancellations.length,2)
  assert.equal(cancellations[0].payload.id,cancellations[1].payload.id)
  assert.equal((await deliveries()).length,0)
  await provider('Claude Code')
  await value()
  await enter(apply)
  await select('summary')
  await fault('confirm')
  await enter(confirm)
  await gone(picker)
  await snap('confirm',issue('confirm'))
  await provider('Claude Code')
  await value()
  await fault('')
  await enter(issue('confirm')+' button:enabled')
  await visible(review)
  await gone(confirm)
  assert.equal((await calls('confirm')).length,1)
  assert.equal((await deliveries()).length,0)
  await marker('picker-quota')
  await select('summary')
  await enter(confirm)
  await gone(picker)
  await visible(action('history'))
  await snap('summary',status('rejected'))
  await clear('picker-quota')
  await marker('picker-context')
  await enter(action('history'))
  await visible(review+' input[value=history]:checked')
  await enter(confirm)
  await gone(picker)
  await visible(action('summary'))
  await snap('context',status('rejected'))
  await provider('Claude Code')
  await value()
  await clear('picker-context')
  await marker('picker-drop-receipt')
  await enter(action('summary'))
  await visible(review+' input[value=summary]:checked')
  await enter(confirm)
  await gone(picker)
  await visible(action('check'))
  await snap('uncertain',status('uncertain'))
  await provider('Claude Code')
  await gone(trigger)
  const sent=await deliveries()
  assert.equal(sent.length,2)
  assert.notEqual(sent[0].thread,sent[1].thread)
  assert.ok(sent[1].text.startsWith('Mirai handoff '+(await calls('confirm')).at(-1).payload.id+'\n'))
  assert.ok(!sent[1].text.includes(draft))
  await fault('check')
  await enter(action('check'))
  await snap('check',issue('check'))
  await diagnostics(issue('check'),'handoff.check')
  assert.ok(!messages.details.includes(draft))
  await app.resize([500,480])
  await snap('compact',issue('check'))
  await app.resize([1100,720])
  await value()
  assert.equal((await deliveries()).length,2)
  await app.restart()
  await app.resize([1100,720])
  await value()
  await visible(action('check'))
  await snap('reopened',status('uncertain'))
  await provider('Claude Code')
  await clear('picker-drop-receipt')
  await marker('comprovante-disponivel')
  await enter(action('check'))
  await gone(status('uncertain'))
  await provider('Codex')
  await snap('delivered',status('delivered'))
  await value()
  assert.deepEqual(await deliveries(),sent)
  await choose('claude','opus')
  await select('history')
  await marker('falha-retomada')
  await enter(confirm)
  await visible(action('newConversation'))
  await snap('resume',status('resume_failed'))
  await provider('Codex')
  await clear('falha-retomada')
  await enter(action('newConversation'))
  await snap('replacement',review)
  await app.key('Escape')
  await gone(review)
  await provider('Codex')
  await value()
  assert.deepEqual(await deliveries(),sent)
})

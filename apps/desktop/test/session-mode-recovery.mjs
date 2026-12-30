import assert from 'node:assert/strict'
import {writeFile,mkdir,readFile} from 'node:fs/promises'
import {join} from 'node:path'
import test from 'node:test'
import {setTimeout as delay} from 'node:timers/promises'
import {command} from '@mirai/contracts'
import {buildFixtures,desktop} from '../review/harness.mjs'

const output=process.env.MIRAI_TAB_CAPTURES
const field='.composer-field textarea'
const full='full-access',ask='ask-for-approval'
const current=mode=>'.composer-mode[data-access="'+mode+'"]'
const trigger='.composer-mode .menu-trigger:enabled'
const menu='.composer-mode [role=listbox]:popover-open'
const issue='.mode-issue[data-operation="session.setAccessMode"]'
const refusal=issue+'[data-outcome=unchanged]'
const unknown=issue+'[data-outcome=unknown]'
const pending='.mode-status[data-current="ask-for-approval"][data-next="full-access"]'
const panel='dialog:has(> .dialog-body > .tab-diagnostics)'
await buildFixtures()
for(const locale of ['pt-BR','en-US'])test(`Session mode recovery · ${locale}`,async t=>{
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
  const target=(await call('tabs.read')).tabs[0].target
  const draft=pt?'Revisar o plano de entrega':'Review the delivery plan'
  const message=pt?'Verificar a lista':'Check the list'
  const value=text=>wait((s,v)=>document.querySelector(s)?.value===v,field,text)
  await visible(current(full))
  await app.eval(s=>document.querySelector(s).focus(),field)
  await app.type(draft)
  await value(draft)
  await app.eval(()=>{
    const api=window.mirai
    const state={mode:'denied',writes:[],checks:[]}
    window.modeTest=state
    const fail=code=>{throw Object.assign(Error('SECRET /private-folder/'),{code})}
    window.mirai={...api,command:async request=>{
      const {action,payload,operationId}=request
      if(action==='session.accessStatus'){
        state.checks.push(payload)
        if(state.mode==='offline')fail('serviceDisconnected')
      }
      if(action==='session.setAccessMode'){
        state.writes.push({operationId,payload})
        if(state.mode==='denied')fail('EACCES')
        if(state.mode==='offline')fail('serviceDisconnected')
        if(state.mode==='race')await api.command({...request,operationId:crypto.randomUUID()})
        if(state.mode==='lost'){
          await api.command(request)
          fail('serviceDisconnected')
        }
      }
      return api.command(request)
    }}
  })
  const mode=value=>app.eval(value=>{window.modeTest.mode=value},value)
  const state=()=>app.eval(()=>window.modeTest)
  async function choose(next){
    await enter(trigger)
    await visible(menu+' [role=option][aria-selected=true]')
    await app.chord(next===ask?'Home':'End')
    await wait(s=>document.activeElement===document.querySelector(s),menu+' [role=option]:'+(next===ask?'first':'last')+'-of-type')
    await app.key('Enter')
    await gone(menu)
  }
  async function review(){
    const count=(await state()).writes.length
    await enter(issue+' button:enabled')
    await gone(issue)
    await visible(trigger)
    if(await app.eval(s=>!!document.querySelector(s),menu))await app.key('Escape')
    await gone(menu)
    assert.equal((await state()).writes.length,count)
    await value(draft)
  }
  await enter(trigger)
  await visible(menu+' [role=option]:last-of-type[aria-selected=true]')
  await snap('menu',menu)
  await app.key('Escape')
  await gone(menu)
  await wait(s=>document.activeElement===document.querySelector(s),trigger)
  assert.equal((await state()).writes.length,0)
  await choose(ask)
  await snap('refused',refusal)
  await visible(current(full))
  await diagnostics(refusal,'session.setAccessMode')
  assert.ok(!messages.details.includes(draft))
  await app.resize([500,480])
  await snap('compact',refusal)
  await app.resize([1100,720])
  await review()
  await mode('offline')
  await choose(ask)
  await snap('unknown',unknown)
  await value(draft)
  await mode('normal')
  await enter(unknown+' button:enabled')
  await snap('verified',refusal)
  await visible(current(full))
  const before=await state()
  assert.equal(before.writes.length,2)
  assert.equal(before.checks.at(-1).operationId,before.writes.at(-1).operationId)
  await review()
  await mode('lost')
  await choose(ask)
  await visible(current(ask))
  await visible(trigger)
  await gone(issue)
  await snap('changed',current(ask))
  assert.equal((await state()).writes.length,3)
  await mode('race')
  await choose(full)
  await snap('concurrent',issue+'[data-outcome=changed]')
  await visible(current(full))
  await review()
  await mode('normal')
  await choose(ask)
  await visible(current(ask))
  await visible(trigger)
  await call('chat.send',{text:message},target)
  await visible('.user-bubble')
  await choose(full)
  await snap('pending',pending)
  await visible(current(ask))
  await enter(pending+' [data-cancel-mode]:enabled')
  await gone(pending)
  await visible(current(ask))
  await visible(trigger)
  await snap('cancelled',current(ask))
  await gone(issue)
  await value(draft)
  const end=await state()
  assert.deepEqual(end.writes.map(w=>w.payload.accessMode),[ask,ask,ask,full,ask,full,ask])
  const last=end.writes.at(-1)
  assert.equal(last.payload.expectedMode,ask)
  assert.equal(last.payload.expectedNextMode,full)
  const read=()=>call('session.accessStatus',{operationId:last.operationId,...last.payload},target)
  const status=await read()
  assert.equal(status.status,'applied')
  assert.equal(status.accessMode,ask)
  assert.equal(status.nextAccessMode,null)
  await app.restart()
  await app.resize([1100,720])
  await value(draft)
  await gone(issue+','+pending)
  await snap('reopened',current(ask))
  assert.equal((await read()).accessMode,ask)
  const argument=pt?'teste':'test'
  await app.eval(s=>{const el=document.querySelector(s);el.focus();el.select()},field)
  await app.type('/status '+argument)
  await value('/status '+argument)
  await enter('.composer-send:enabled')
  await snap('panel','.composer-error:has([data-review-panel])')
  await enter('.composer-error [data-review-panel]')
  await wait((s,arg)=>{
    const e=document.querySelector(s)
    return e===document.activeElement&&e.value.slice(e.selectionStart,e.selectionEnd).trim()===arg
  },field,argument)
  await gone('dialog.agent-panel')
  await gone('.queue')
  const trace=(await readFile(join(app.dir,'agent-transport.jsonl'),'utf8')).trim().split('\n').map(line=>JSON.parse(line))
  assert.deepEqual(trace.filter(row=>row.action==='send').map(row=>row.text),[message])
})

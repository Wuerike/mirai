import {unobstructed} from '../review/recovery.mjs'
import assert from 'node:assert/strict'
import {writeFile,mkdir,readFile} from 'node:fs/promises'
import {join} from 'node:path'
import test from 'node:test'
import {setTimeout as delay} from 'node:timers/promises'
import {command} from '@mirai/contracts'
import {buildFixtures,desktop} from '../review/harness.mjs'

const output=process.env.MIRAI_TAB_CAPTURES
const field='.composer-field textarea'
const editor='.queue-row.editing textarea'
const save='.queue-row.editing .primary:enabled'
const issue=(action,outcome)=>'.queue-issue[data-operation="chat.queue.'+action+'"][data-outcome="'+outcome+'"]'
const item=text=>'.queue-text[title="'+text+'"]'
const row=text=>'.queue-row:has('+item(text)+')'
const stop='.composer-stop:enabled'
const resume='.queue-paused button:enabled'
const panel='dialog:has(> .dialog-body > .tab-diagnostics)'
await buildFixtures()
for(const locale of ['pt-BR','en-US'])test(`Message queue recovery · ${locale}`,async t=>{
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
    const button=selector+' [data-queue-details]'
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
  const initial=pt?'Revisar o plano':'Review the plan'
  const first=pt?'Verificar as datas':'Check the dates'
  const second=pt?'Organizar as tarefas':'Organize the tasks'
  const third=pt?'Conferir os prazos':'Check the deadlines'
  const suffix=pt?' da entrega':' for delivery'
  const updated=second+suffix
  const queued=()=>app.eval(()=>Array.from(document.querySelectorAll('.queue-row .queue-text'),e=>e.title))
  const trace=async()=> (await readFile(join(app.dir,'agent-transport.jsonl'),'utf8')).trim().split('\n').map(line=>JSON.parse(line))
  const sends=async()=> (await trace()).filter(r=>r.action==='send').map(r=>r.text)
  await call('chat.send',{text:initial},target)
  await visible(stop)
  for(const text of [first,second,third])assert.equal((await call('chat.send',{text},target)).queued,true)
  await visible(item(third))
  assert.deepEqual(await queued(),[first,second,third])
  async function edit(text){
    await enter(item(text))
    await wait(s=>document.activeElement===document.querySelector(s),editor)
    await app.type(suffix)
    await wait((s,v)=>document.querySelector(s)?.value===v,editor,text+suffix)
  }
  const id=await app.eval(s=>document.querySelector(s).dataset.queueId,row(first))
  assert.ok(id)
  await edit(first)
  await call('chat.queue.remove',{id,expectedText:first},target)
  const removed=issue('edit','changed')
  await snap('gone',removed)
  await gone(save)
  await enter(removed+' button:enabled')
  await wait((s,v)=>{
    const e=document.querySelector(s)
    return document.activeElement===e&&e.value===v&&e.selectionStart===0&&e.selectionEnd===v.length
  },editor,first+suffix)
  await app.key('Escape')
  await gone(editor)
  assert.deepEqual(await queued(),[second,third])
  await app.eval(()=>{
    const api=window.mirai
    const state={mode:'denied',writes:[],checks:[]}
    window.queueTest=state
    const fail=code=>{throw Object.assign(Error('SECRET /private-folder/'),{code})}
    window.mirai={...api,command:async request=>{
      const {action,payload,operationId}=request
      if(action==='chat.queue.status'){
        state.checks.push(payload)
        if(state.mode==='offline')fail('serviceDisconnected')
      }else if(action.startsWith('chat.queue.')){
        state.writes.push({action,payload,operationId})
        if(state.mode==='offline')fail('serviceDisconnected')
        if(state.mode==='denied')fail(action==='chat.queue.sendNow'?'immediateSendUnavailableWhileRunning':'EACCES')
        if(state.mode==='lost'){
          await api.command(request)
          fail('serviceDisconnected')
        }
      }
      return api.command(request)
    }}
  })
  const mode=value=>app.eval(value=>{window.queueTest.mode=value},value)
  const state=()=>app.eval(()=>window.queueTest)
  async function review(action,key){
    const refusal=issue(action,'unchanged')
    await snap(key,refusal)
    const before=(await state()).writes.length
    await enter(refusal+' button:enabled')
    await gone(refusal)
    assert.equal((await state()).writes.length,before)
  }
  await edit(second)
  await enter(save)
  const refused=issue('edit','unchanged')
  await visible(refused)
  await diagnostics(refused,'chat.queue.edit')
  assert.ok(!messages.details.includes(second))
  await app.resize([500,480])
  await snap('compact',refused)
  await app.resize([1100,720])
  await review('edit','edit')
  await wait((s,v)=>document.activeElement===document.querySelector(s)&&document.activeElement.value===v,editor,updated)
  await mode('lost')
  await enter(save)
  await visible(item(updated))
  await gone('.queue-issue')
  await snap('edited',item(updated))
  assert.deepEqual(await queued(),[updated,third])
  await mode('denied')
  await enter(row(updated)+' .queue-actions button:nth-of-type(2):enabled')
  await review('sendNow','send')
  await mode('offline')
  await enter(row(third)+' .queue-actions button:last-child:enabled')
  const unknown=issue('remove','unknown')
  await snap('unknown',unknown)
  await mode('normal')
  await enter(unknown+' button:enabled')
  await review('remove','remove')
  const {checks,writes}=await state()
  assert.equal(checks.at(-1).operationId,writes.at(-1).operationId)
  assert.equal(checks.at(-1).expectedText,third)
  assert.deepEqual(await queued(),[updated,third])
  assert.deepEqual(await sends(),[initial])
  await enter(stop)
  await visible(resume)
  await snap('paused','.queue-paused')
  await mode('denied')
  await enter(resume)
  await review('resume','resume')
  assert.deepEqual(await sends(),[initial])
  await mode('normal')
  await enter(resume)
  await gone('.queue-paused')
  await gone(item(updated))
  await visible(stop)
  await gone('.queue-issue')
  assert.deepEqual(await queued(),[third])
  assert.deepEqual(await sends(),[initial,updated])
  await snap('resumed','.queue')
  const end=await state()
  assert.deepEqual(end.writes.map(w=>w.action),['edit','edit','sendNow','remove','resume','resume'].map(a=>'chat.queue.'+a))
  assert.equal(end.writes.at(-1).payload.expectedIds.length,2)
  await app.restart()
  await app.resize([1100,720])
  await visible(item(third))
  assert.deepEqual(await queued(),[third])
  await gone('.queue-issue')
  await snap('reopened','.queue')
  assert.deepEqual(await sends(),[initial,updated])
})

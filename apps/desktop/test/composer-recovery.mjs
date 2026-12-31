import {keyboardRecovery} from '../review/recovery.mjs'
import assert from 'node:assert/strict'
import {writeFile,mkdir,readFile} from 'node:fs/promises'
import {join} from 'node:path'
import test from 'node:test'
import {setTimeout as delay} from 'node:timers/promises'
import {command} from '@mirai/contracts'
import {buildFixtures,desktop} from '../review/harness.mjs'

const output=process.env.MIRAI_TAB_CAPTURES
const field='.composer-field textarea'
const draftIssue='.composer-issue[data-operation="composer.draft.write"]'
const sendIssue='.message-send-issue[data-operation="chat.send"]'
const stopIssue='.composer-issue[data-operation="chat.stop"]'
const stop='.composer-stop:enabled'
const send='.composer-send:enabled'
const rejected=sendIssue+'[data-outcome=unchanged]'
const unknown=sendIssue+'[data-outcome=unknown]'
const panel='dialog:has(> .dialog-body > .tab-diagnostics)'
await buildFixtures()
test('First message stays visible between acceptance and the history update',async t=>{
  const app=await desktop(t,'picker-composer',{visible:true})
  await app.resize([1100,720])
  async function wait(predicate){
    for(let i=0;i<150;i++){
      if(await app.eval(predicate))return
      await delay(50)
    }
    assert.fail(String(predicate))
  }
  await wait(()=>!!document.querySelector('.chat-start'))
  await app.eval(()=>{
    const api=window.mirai
    window.mirai={...api,command:async request=>{
      if(request.action!=='chat.send')return api.command(request)
      // Return the receipt first. Send the same operation through the fixture only when the test releases it.
      window.deliverMessage=()=>api.command(request)
      await new Promise(resolve=>{window.acceptMessage=resolve})
      return {accepted:true}
    }}
    document.querySelector('.composer-field textarea').focus()
  })
  const prompt='Organize os documentos da atividade'
  await app.type(prompt)
  await wait(()=>!!document.querySelector('.composer-send:enabled'))
  await app.key('Enter')
  await wait(()=>!!window.acceptMessage&&!!document.querySelector('.user-message[data-pending]'))
  await app.eval(()=>{
    window.firstBubble=document.querySelector('.user-bubble')
    window.acceptMessage()
  })
  await wait(()=>!Object.keys(localStorage).some(key=>key.startsWith('mirai.sending.')))
  const check=async()=>assert.deepEqual(await app.eval(()=>({
    initial:!!document.querySelector('.chat-start'),
    same:window.firstBubble===document.querySelector('.user-bubble'),
    messages:Array.from(document.querySelectorAll('.user-bubble'),node=>node.textContent),
  })),{initial:false,same:true,messages:[prompt]})
  await check()
  await app.eval(()=>window.deliverMessage())
  await wait(()=>!!document.querySelector('.timeline-row.working'))
  await check()
})

for(const locale of ['pt-BR','en-US'])test(`Composer recovery · ${locale}`,async t=>{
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
  await app.eval(()=>{
    const api=window.mirai
    const state={mode:'quota',sends:[],stops:[],sendChecks:[],stopChecks:[]}
    window.composerTest=state
    const clear=Storage.prototype.removeItem
    Storage.prototype.removeItem=function(key){
      if(key.startsWith('mirai.draft.')&&state.mode==='lost')throw new DOMException('SECRET','SecurityError')
      return clear.call(this,key)
    }
    const save=Storage.prototype.setItem
    Storage.prototype.setItem=function(key,value){
      if(key.startsWith('mirai.draft.')&&state.mode==='quota')
        throw new DOMException('SECRET','QuotaExceededError')
      return save.call(this,key,value)
    }
    const fail=code=>{throw Object.assign(Error('SECRET /private-folder/'),{code})}
    window.mirai={...api,command:async request=>{
      const {action,payload,target,operationId}=request
      if(action==='chat.send'||action==='chat.stop'){
        const calls=action==='chat.send'?state.sends:state.stops
        calls.push({operationId,target,payload})
        if(action==='chat.send'&&state.mode==='denied')
          await new Promise(resolve=>{window.releaseSend=resolve})
        if(state.mode==='lost'&&calls.length<=(action==='chat.send'?3:2)){
          await api.command(request)
          fail('serviceDisconnected')
        }
        fail(state.mode==='offline'?'serviceDisconnected':'EACCES')
      }
      if(action==='chat.sendStatus'||action==='chat.stopStatus'){
        const checks=action==='chat.sendStatus'?state.sendChecks:state.stopChecks
        checks.push(payload)
        if(state.mode==='offline')fail('serviceDisconnected')
      }
      return api.command(request)
    }}
  })
  const mode=value=>app.eval(value=>{window.composerTest.mode=value},value)
  const state=()=>app.eval(()=>window.composerTest)
  const trace=async()=> (await readFile(join(app.dir,'agent-transport.jsonl'),'utf8')).trim().split('\n').map(line=>JSON.parse(line))
  const value=text=>wait((s,v)=>document.querySelector(s)?.value===v,field,text)
  const focused=()=>wait(s=>document.activeElement===document.querySelector(s),field)
  async function type(text){
    await app.eval(s=>{
      const input=document.querySelector(s)
      input.focus()
      input.setSelectionRange(input.value.length,input.value.length)
    },field)
    await app.type(text)
  }
  const draft=pt?'Revisar o cronograma':'Review the schedule'
  const suffix=pt?' da entrega':' for delivery'
  const final=draft+suffix
  const next=pt?'Conferir o resultado':'Check the result'
  await type(draft)
  await value(draft)
  await snap('draft',draftIssue)
  await app.key('Escape')
  await keyboardRecovery(app,draftIssue)
  await mode('denied')
  await app.key('Enter')
  await gone(draftIssue)
  await value(draft)
  assert.ok(await app.eval(v=>Object.keys(localStorage).some(k=>k.startsWith('mirai.draft.')&&localStorage.getItem(k)===v),draft))
  await enter(send)
  await visible('.user-message[data-pending]')
  await value('')
  assert.ok(await app.eval(v=>Object.keys(localStorage).some(k=>k.startsWith('mirai.draft.')&&localStorage.getItem(k)===v),draft))
  await wait(()=>!!window.releaseSend)
  await app.eval(()=>window.releaseSend())
  await snap('denied',rejected)
  await diagnostics(rejected,'chat.send')
  assert.ok(!messages.details.includes(draft))
  await app.resize([500,480])
  await snap('compact',rejected)
  await app.resize([1100,720])
  await enter(rejected+' [data-message-review]')
  await gone(sendIssue)
  await focused()
  await value(draft)
  assert.equal((await state()).sends.length,1)
  await mode('offline')
  await enter(send)
  await snap('unknown',unknown)
  await value(draft)
  await gone(send)
  await type(suffix)
  await value(final)
  await mode('normal')
  await enter(unknown+' button:enabled')
  await snap('reviewed',rejected)
  await enter(rejected+' [data-message-review]')
  await gone(sendIssue)
  await focused()
  await value(final)
  const checked=await state()
  assert.equal(checked.sends.length,2)
  assert.equal(checked.sendChecks.at(-1).operationId,checked.sends.at(-1).operationId)
  await mode('lost')
  await enter(send)
  await visible(draftIssue)
  await value('')
  await gone(sendIssue)
  await visible('.user-bubble')
  assert.equal(await app.eval(()=>document.querySelectorAll('.user-bubble').length),1)
  await mode('normal')
  await enter(draftIssue+' button:enabled')
  await gone(draftIssue)
  await visible(stop)
  await gone(sendIssue)
  assert.equal(await snap('confirmed','.user-bubble'),final)
  const sent=await state()
  assert.equal(sent.sends.length,3)
  const original=sent.sends.at(-1)
  assert.equal((await call('chat.sendStatus',{operationId:original.operationId},original.target)).status,'accepted')
  await mode('offline')
  await enter(stop)
  const stopped=stopIssue+'[data-outcome=unknown]'
  await snap('stop-unknown',stopped)
  await mode('normal')
  await enter(stopped+' button:enabled')
  await snap('stop',stopIssue+'[data-outcome=unchanged]')
  await enter(stopIssue+' button:enabled')
  await gone(stopIssue)
  const before=await state()
  assert.equal(before.stops.length,1)
  assert.equal(before.stopChecks.at(-1).operationId,before.stops[0].operationId)
  assert.ok(before.stops[0].payload.expectedTurnId)
  await mode('lost')
  await enter(stop)
  await snap('interrupted','.turn-end[data-state=interrupted]')
  await gone(stopIssue)
  await gone('.composer-stop')
  await type(next)
  await value(next)
  const done=await state()
  assert.equal(done.stops.length,2)
  assert.equal(done.sends.length,3)
  const records=await trace()
  assert.deepEqual(records.filter(r=>r.action==='send').map(r=>r.text),[final])
  assert.deepEqual(records.filter(r=>r.action==='interrupt').map(r=>r.turnId),[before.stops[0].payload.expectedTurnId])
  await app.restart()
  await app.resize([1100,720])
  await value(next)
  await gone(sendIssue+','+stopIssue+','+draftIssue)
  assert.equal(await snap('reopened','.user-bubble'),final)
  await visible('.turn-end[data-state=interrupted]')
  await app.eval(()=>{
    const api=window.mirai
    window.mirai={...api,command:request=>['chat.send','chat.sendStatus'].includes(request.action)?
      Promise.reject(Object.assign(Error(),{code:'serviceDisconnected'})):api.command(request)}
  })
  await enter(send)
  await visible(unknown)
  await app.restart()
  await app.resize([1100,720])
  await visible(unknown)
  await value(next)
  await gone(send)
  await enter(unknown+' button:enabled')
  await visible(rejected)
  await enter(rejected+' [data-message-review]')
  await gone(sendIssue)
  await value(next)
  assert.deepEqual((await trace()).filter(r=>r.action==='send').map(r=>r.text),[final])

  // A slow acceptance must leave the next draft intact, even if Enter is pressed again.
  await app.eval(()=>{
    const api=window.mirai
    window.mirai={...api,command:async request=>{
      if(request.action==='chat.send')await new Promise(resolve=>{window.releaseSend=resolve})
      return api.command(request)
    }}
  })
  await enter(field)
  await wait(()=>!!window.releaseSend)
  await visible('.user-message[data-pending]')
  await value('')
  await type(draft)
  await app.key('Enter')
  await gone(send)
  await app.eval(()=>window.releaseSend())
  await gone('.user-message[data-pending]')
  await visible(send)
  await value(draft)
  assert.deepEqual((await trace()).filter(r=>r.action==='send').map(r=>r.text),[final,next])
})

import assert from 'node:assert/strict'
import {writeFile,mkdir,readFile,unlink} from 'node:fs/promises'
import {join} from 'node:path'
import test from 'node:test'
import {setTimeout as delay} from 'node:timers/promises'
import {command} from '@mirai/contracts'
import {buildFixtures,desktop} from '../review/harness.mjs'

const output=process.env.MIRAI_TAB_CAPTURES
const field='.composer-field textarea'
const card='.pending-dock .request-card.question.pending'
const option=card+' .request-options button'
const second=option+':nth-of-type(2)'
const other=card+' .request-question:first-child [data-request-other]'
const submit=card+' .request-actions .primary:enabled'
const issue='.recovery-list .response-issue[data-operation="chat.respond"][data-question=true]'
const refused=issue+'[data-outcome=unchanged]'
const unknown=issue+'[data-outcome=unknown]'
const changed=issue+'[data-outcome=changed]'
const panel='dialog:has(> .dialog-body > .tab-diagnostics)'
await buildFixtures()
for(const locale of ['pt-BR','en-US'])test(`Question recovery · ${locale}`,async t=>{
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
  await app.eval(s=>document.querySelector(s).focus(),field)
  await app.type(draft)
  await value()
  await app.eval(()=>{
    const api=window.mirai
    const state={mode:'deny',writes:[],checks:[]}
    window.responseTest=state
    const fail=code=>{throw Object.assign(Error('SECRET /private-folder/'),{code})}
    window.mirai={...api,command:async request=>{
      const {action,payload,operationId}=request
      if(action==='chat.responseStatus'){
        state.checks.push(payload)
        if(state.mode==='offline'||state.mode==='lost')fail('serviceDisconnected')
      }
      if(action==='chat.respond'){
        state.writes.push({operationId,payload})
        if(state.mode==='deny')fail('EACCES')
        if(state.mode==='offline')fail('serviceDisconnected')
        if(state.mode==='hold')await new Promise(resolve=>{window.releaseQuestion=resolve})
        if(state.mode==='race')await api.command({...request,operationId:crypto.randomUUID(),
          payload:{requestId:payload.requestId,answers:{[Object.keys(payload.answers)[0]]:['TXT']}}})
        if(state.mode==='lost'){
          await api.command(request)
          fail('serviceDisconnected')
        }
      }
      return api.command(request)
    }}
  })
  const mode=value=>app.eval(value=>{window.responseTest.mode=value},value)
  const state=()=>app.eval(()=>window.responseTest)
  const records=async()=> (await trace()).filter(r=>r.action==='question')
  const inspect=entry=>call('chat.responseStatus',{operationId:entry.operationId,...entry.payload},target)
  async function review(){
    const count=(await state()).writes.length
    await enter(issue+' button:enabled')
    await gone(issue)
    assert.equal((await state()).writes.length,count)
    await value()
  }
  const formats=pt?'Quais formatos incluir?':'Which formats should be included?'
  const note=pt?'Observações':'Notes'
  const format=pt?'Qual formato usar?':'Which format should be used?'
  const free=pt?'XML da versão 2':'XML for version 2'
  async function request(multi=false){
    const questions=multi?[
      {question:formats,required:true,multiSelect:true,options:[{label:'PDF'},{label:'CSV'}]},
      {question:note,required:false,multiSelect:false,options:[]},
    ]:[{question:format,required:true,multiSelect:false,options:[{label:'TXT'},{label:'HTML'}]}]
    await writeFile(join(app.dir,'question-fixture'),JSON.stringify(questions))
    await call('chat.send',{text:pt?'Prepare o relatório':'Prepare the report'},target)
    await visible(second+':enabled')
    await value()
  }
  const retained=()=>wait(()=>{
    const el=document.querySelector('.response-draft textarea')
    return el?.readOnly&&el.value.includes('HTML')
  })
  async function digit(){
    await app.eval(s=>document.querySelector(s).focus(),option)
    await app.key('2')
  }
  async function preserved(){
    await wait((s,text)=>document.querySelector(s)?.value===text,other,free)
    await wait(s=>document.querySelectorAll(s).length===2,option+'[aria-pressed=true]')
  }
  await request(true)
  await gone(submit)
  await snap('incomplete',card+' .question-required')
  await enter(option)
  await enter(second)
  await app.eval(s=>document.querySelector(s).focus(),other)
  await app.type(free)
  await preserved()
  const session=(await call('session.create',{provider:'claude',accessMode:'ask-for-approval'})).target
  await enter('.nav-session:not([aria-current]):has(.nav-session-title)')
  await wait((s,id)=>document.querySelector(s)?.id.includes(id),field,session.sessionId)
  await gone(card)
  await enter('.nav-session:not([aria-current]):has(.nav-session-title)')
  await wait((s,id)=>document.querySelector(s)?.id.includes(id),field,target.sessionId)
  await preserved()
  await value()
  await enter(submit)
  await snap('denied',refused)
  await diagnostics(refused,'chat.respond')
  for(const secret of [free,draft,formats,note,'PDF','CSV'])assert.ok(!messages.details.includes(secret))
  await app.resize([500,480])
  await snap('compact',refused)
  await app.resize([1100,720])
  await review()
  await wait(s=>document.activeElement===document.querySelector(s),other)
  await preserved()
  await mode('offline')
  await enter(submit)
  await snap('unknown',unknown)
  await gone(submit)
  await gone(option+':enabled')
  await preserved()
  await mode('normal')
  await enter(unknown+' button:enabled')
  await snap('verified',refused)
  const before=await state()
  assert.equal(before.writes.length,2)
  assert.equal(before.checks.at(-1).operationId,before.writes.at(-1).operationId)
  assert.deepEqual(await records(),[])
  await review()
  await preserved()
  await enter(submit)
  await gone(card)
  assert.ok((await snap('answered','.receipt.answered')).includes(free))
  assert.deepEqual((await records())[0].selections,{[formats]:['PDF','CSV',free]})
  await mode('hold')
  await request()
  await digit()
  await wait(()=>typeof window.releaseQuestion==='function')
  await gone(option+':enabled')
  await marker('expire-question')
  await visible('.receipt.expired')
  await clear('expire-question')
  await app.eval(()=>window.releaseQuestion())
  await snap('expired',changed)
  await retained()
  await gone(card)
  assert.equal((await inspect((await state()).writes.at(-1))).status,'expired')
  await review()
  await mode('race')
  await request()
  await digit()
  await snap('changed',changed)
  await retained()
  await gone(card)
  const concurrent=await inspect((await state()).writes.at(-1))
  assert.equal(concurrent.status,'changed')
  assert.equal(concurrent.state,'answered')
  await review()
  await mode('deny')
  await request()
  await digit()
  await snap('digit',refused)
  await visible(second+'[aria-pressed=true]')
  await review()
  await wait(s=>document.activeElement===document.querySelector(s),second)
  await app.key('2')
  await visible(submit)
  assert.equal((await state()).writes.length,6)
  await mode('lost')
  await enter(submit)
  await gone(card)
  const answer='.receipt.answered[title*="HTML"]'
  await visible(answer)
  await snap('lost',unknown)
  await mode('normal')
  await review()
  const final=await state()
  assert.equal(final.writes.length,7)
  const last=final.writes.at(-1)
  assert.equal(final.checks.at(-1).operationId,last.operationId)
  assert.equal((await inspect(last)).status,'applied')
  const answers=await records()
  assert.deepEqual(answers.map(r=>r.decision),['answer','expired','answer','answer'])
  assert.deepEqual(answers[2].selections,{[format]:['TXT']})
  assert.deepEqual(answers[3].selections,{[format]:['HTML']})
  await app.restart()
  await app.resize([1100,720])
  await value()
  await gone(card+','+issue)
  await snap('reopened',answer)
  assert.equal((await inspect(last)).state,'answered')
  assert.deepEqual(await records(),answers)
})

import assert from 'node:assert/strict'
import {writeFile,mkdir,readFile,unlink} from 'node:fs/promises'
import {join} from 'node:path'
import test from 'node:test'
import {setTimeout as delay} from 'node:timers/promises'
import {command} from '@mirai/contracts'
import {buildFixtures,desktop} from '../review/harness.mjs'

const output=process.env.MIRAI_TAB_CAPTURES
const field='.composer-field textarea'
const card='.pending-dock .request-card.approval.pending'
const allow=card+' .request-actions .primary'
const grant=card+' .request-actions button[aria-describedby]'
const deny=card+' .request-actions button:last-child'
const reason='.request-deny input'
const submit='.request-deny button[type=submit]:enabled'
const issue='.recovery-list .response-issue[data-operation="chat.respond"]'
const refused=issue+'[data-outcome=unchanged]'
const unknown=issue+'[data-outcome=unknown]'
const changed=issue+'[data-outcome=changed]'
const panel='dialog:has(> .dialog-body > .tab-diagnostics)'
await buildFixtures()
for(const locale of ['pt-BR','en-US'])test(`Approval recovery · ${locale}`,async t=>{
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
  await marker('approval-fixture')
  await call('session.setAccessMode',{accessMode:'ask-for-approval'},target)
  await visible('.composer-mode[data-access=ask-for-approval]')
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
        if(state.mode==='offline')fail('serviceDisconnected')
      }
      if(action==='chat.respond'){
        state.writes.push({operationId,payload})
        if(state.mode==='deny')fail('EACCES')
        if(state.mode==='offline')fail('serviceDisconnected')
        if(state.mode==='hold')await new Promise(resolve=>{window.releaseApproval=resolve})
        if(state.mode==='race')await api.command({...request,operationId:crypto.randomUUID(),
          payload:{requestId:payload.requestId,decision:'deny'}})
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
  const decisions=async()=> (await trace()).filter(r=>r.action==='approval').map(r=>r.decision)
  const inspect=entry=>call('chat.responseStatus',{operationId:entry.operationId,...entry.payload},target)
  async function request(){
    await call('chat.send',{text:pt?'Atualize as notas da entrega':'Update the release notes'},target)
    await visible(allow+':enabled')
    await visible(grant+':enabled')
    await value()
  }
  async function review(){
    const count=(await state()).writes.length
    await enter(issue+' button:enabled')
    await gone(issue)
    assert.equal((await state()).writes.length,count)
    await value()
  }
  await request()
  await snap('pending',card)
  await enter(deny)
  const message=pt?'Manter as notas atuais':'Keep the current notes'
  await app.eval(s=>document.querySelector(s).focus(),reason)
  await app.type(message)
  const preserved=()=>wait((s,v)=>document.querySelector(s)?.value===v,reason,message)
  await preserved()
  await enter(submit)
  await snap('denied',refused)
  await diagnostics(refused,'chat.respond')
  assert.ok(!messages.details.includes(message))
  assert.ok(!messages.details.includes(draft))
  assert.ok(!messages.details.includes('notes.md'))
  await app.resize([500,480])
  await snap('compact',refused)
  assert.ok(await app.eval(()=>{
    const text=document.querySelector('.approval .request-detail span[data-recovery-protect]')
    const range=document.createRange()
    range.selectNodeContents(text)
    const box=range.getBoundingClientRect()
    const layer=document.querySelector('.recovery-layer:has(.notice)').getBoundingClientRect()
    return box.width>0&&(box.right<=layer.left||box.left>=layer.right||box.top>=layer.bottom||box.bottom<=layer.top)
  }),'Recovery should leave the text readable')
  await app.resize([1100,720])
  await review()
  await wait(s=>document.activeElement===document.querySelector(s),reason)
  await preserved()
  await mode('offline')
  await enter(submit)
  await snap('unknown',unknown)
  await gone(submit)
  await preserved()
  await mode('normal')
  await enter(unknown+' button:enabled')
  await snap('verified',refused)
  const before=await state()
  assert.equal(before.writes.length,2)
  assert.equal(before.checks.at(-1).operationId,before.writes.at(-1).operationId)
  assert.deepEqual(await decisions(),[])
  await review()
  await preserved()
  await enter(submit)
  await gone(card)
  assert.ok((await snap('rejected','.receipt.denied')).includes(message))
  await mode('hold')
  await request()
  await enter(grant)
  await wait(()=>typeof window.releaseApproval==='function')
  await gone(card+' .request-actions button:enabled')
  await snap('busy',card)
  await marker('expire-approval')
  await visible('.receipt.expired')
  await clear('expire-approval')
  await app.eval(()=>window.releaseApproval())
  await snap('expired',changed)
  await gone(allow)
  const expired=(await state()).writes.at(-1)
  assert.equal(expired.payload.decision,'allowSession')
  assert.equal((await inspect(expired)).status,'expired')
  await review()
  assert.deepEqual(await decisions(),['deny','expired'])
  await mode('race')
  await request()
  await enter(allow)
  await snap('changed',changed)
  await gone(allow)
  const concurrent=(await state()).writes.at(-1)
  const other=await inspect(concurrent)
  assert.equal(other.status,'changed')
  assert.equal(other.state,'denied')
  await review()
  await mode('lost')
  await request()
  await enter(allow)
  await gone(card)
  await snap('approved','.receipt.allowed')
  await gone(issue)
  const final=await state()
  assert.deepEqual(final.writes.map(entry=>entry.payload.decision),['deny','deny','deny','allowSession','allow','allow'])
  const last=final.writes.at(-1)
  assert.equal((await inspect(last)).status,'applied')
  assert.deepEqual(await decisions(),['deny','expired','deny','allow'])
  await app.restart()
  await app.resize([1100,720])
  await value()
  await gone(card+','+issue)
  await snap('reopened','.receipt.allowed')
  assert.equal((await inspect(last)).state,'allowed')
  assert.deepEqual(await decisions(),['deny','expired','deny','allow'])
})

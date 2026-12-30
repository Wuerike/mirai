import {reachable} from '../review/recovery.mjs'
import assert from 'node:assert/strict'
import {writeFile,mkdir} from 'node:fs/promises'
import {join} from 'node:path'
import test from 'node:test'
import {setTimeout as delay} from 'node:timers/promises'
import {command} from '@mirai/contracts'
import {buildFixtures,desktop} from '../review/harness.mjs'

const output=process.env.MIRAI_TAB_CAPTURES
const review='.code-block [data-review-command]:enabled'
const opening='.block-issue[data-operation="terminal.create"][data-outcome=unchanged]'
const field='.terminal-review textarea'
const issue='.terminal-view-issue[data-operation="terminal.submitReview"]'
const consumed=issue+'[data-cause=revisionUnavailable][data-consumed=true]'
const refused=issue+'[data-cause=serviceDisconnected][data-state=review]'
const unknown=issue+'[data-state=unknown]'
const session='[data-tab-key*="session"] [role=tab]'
const row=id=>'[data-terminal-id="'+id+'"] .nav-session'
const initial="printf 'Mirai-61\\n'"
const edited="printf 'Mirai-90\\n'"
const panel='dialog:has(> .dialog-body > .tab-diagnostics)'
await buildFixtures()
for(const locale of ['pt-BR','en-US'])test(`Terminal review recovery · ${locale}`,async t=>{
  const app=await desktop(t,'picker-rich',{locale,visible:true})
  await app.resize([1100,720])
  await delay(320)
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
    await wait(async s=>{
      const el=document.querySelector(s)
      el.scrollIntoView({block:'center',behavior:'instant'})
      await new Promise(resolve=>setTimeout(resolve,320))
      const box=el.getBoundingClientRect()
      return box.top>=-1&&box.bottom<=innerHeight+1&&box.left>=-1&&box.right<=innerWidth+1&&el.scrollWidth<=el.clientWidth+1
    },selector)
    await delay(60)
    const result=await app.eval(s=>{
      const el=document.querySelector(s),box=el.getBoundingClientRect()
      return {text:el.innerText.replace(/[\uE000-\uF8FF]\n?/gu,''),count:document.querySelectorAll(s).length,
        fits:box.top>=-1&&box.left>=-1&&box.right<=innerWidth+1&&box.bottom<=innerHeight+1&&el.scrollWidth<=el.clientWidth+1}
    },selector)
    assert.equal(result.count,1,code)
    assert.ok(result.fits,code+' '+JSON.stringify(await app.eval(s=>document.querySelector(s).getBoundingClientRect().toJSON(),selector)))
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
  const call=(action,payload={})=>app.eval(request=>window.mirai.command(request),command(action,app.scope,payload))
  const snapshot=()=>app.eval(()=>window.reviewProbe)
  const mode=value=>app.eval(value=>{window.reviewProbe.mode=value},value)
  const resume=selector=>enter(selector+' button:first-of-type')
  const expectText=text=>wait((s,value)=>document.querySelector(s)?.value===value,field,text)
  async function edit(value){
    await visible(field+':read-write')
    await app.eval(s=>document.querySelector(s).focus(),field)
    await app.selectAll()
    await app.type(value)
    await expectText(value)
  }
  const delivered=()=>wait(()=>Array.from(document.querySelectorAll('.terminal-host .xterm-rows > div'))
    .filter(line=>line.textContent.trim()==='Mirai-90').length===1)
  await visible(review)
  await call('workspace.rename',{title:locale==='pt-BR'?'Portal de clientes':'Customer portal'})
  await app.eval((initial,edited)=>{
    const api=window.mirai
    const probe={mode:'open',created:[],submits:[],checks:[],writes:0}
    window.reviewProbe=probe
    const fail=code=>{throw Object.assign(Error('SECRET /private-folder/'),{code})}
    window.mirai={...api,command:async request=>{
      const {action,payload,operationId}=request
      if(action==='terminal.create'){
        if(probe.mode==='open'||payload.intent!=='review'||payload.command!==initial)fail('invalidTerminalAction')
        const result=await api.command(request)
        probe.created.push(result.id)
        return result
      }
      if(action==='terminal.write'){
        probe.writes++
        fail('invalidTerminalInput')
      }
      if(action==='terminal.submitReview'){
        if(probe.mode==='peer'){
          const peer=await api.command({...request,operationId:crypto.randomUUID(),payload:{...payload,input:':'}})
          probe.peerAccepted=peer.accepted
        }
        probe.submits.push(operationId)
        if(payload.input!==edited)fail('invalidTerminalInput')
        if(probe.mode==='refuse')fail('serviceDisconnected')
        const result=await api.command(request)
        if(probe.mode==='lost')fail('serviceDisconnected')
        return result
      }
      if(action==='terminal.status'&&payload.operationId){
        probe.checks.push(payload.operationId)
        if(probe.mode==='lost')fail('serviceDisconnected')
      }
      return api.command(request)
    }}
  },initial,edited)
  await enter(review)
  await snap('open',opening)
  await mode('normal')
  await resume(opening)
  await gone(opening)
  assert.equal((await call('terminal.list')).terminals.length,0)
  await enter(review)
  await expectText(initial)
  await snap('review','.terminal-review')
  await edit('   ')
  await app.key('Enter')
  const empty=issue+'[data-cause=invalidTerminalInput][data-consumed=false]'
  await snap('empty',empty)
  assert.deepEqual((await snapshot()).submits,[])
  await resume(empty)
  await visible(field+':focus')
  await edit(edited)
  const [first]=(await snapshot()).created
  await mode('peer')
  await app.key('Enter')
  await visible(consumed)
  assert.equal((await snapshot()).peerAccepted,true)
  await mode('normal')
  await enter(session)
  await enter(row(first))
  await visible(consumed)
  await visible(field+':read-only')
  await expectText(edited)
  await reachable(app,field)
  await snap('consumed',consumed)
  await enter(consumed+' [data-copy-edit]')
  await visible(consumed+' [data-copy-edit] + [role=status]')
  assert.equal(await app.clipboardText(),edited)
  await expectText(edited)
  await diagnostics(consumed,'terminal.submitReview')
  assert.doesNotMatch(messages.details,/printf|Mirai-90|Mirai-61/)
  await resume(consumed)
  await gone(field)
  await gone(issue)
  assert.equal((await snapshot()).submits.length,1)
  await enter(session)
  await enter(review)
  await expectText(initial)
  await edit(edited)
  await mode('refuse')
  await app.key('Enter')
  await visible(refused)
  await app.resize([500,620])
  await wait(()=>innerWidth===500&&innerHeight===620)
  await delay(320)
  await snap('refused',refused)
  await expectText(edited)
  await app.resize([1100,720])
  await delay(320)
  await mode('lost')
  await resume(refused)
  await visible(field+':focus')
  assert.equal((await snapshot()).submits.length,2)
  await app.key('Enter')
  await visible(unknown)
  await visible(field+':read-only')
  await expectText(edited)
  await snap('unknown',unknown)
  const before=await snapshot()
  assert.equal(before.submits.length,3)
  assert.equal(before.checks.at(-1),before.submits.at(-1))
  await mode('normal')
  await resume(unknown)
  await gone(issue)
  await gone(field)
  await delivered()
  await snap('delivered','.terminal-host')
  const after=await snapshot()
  assert.deepEqual(after.submits,before.submits)
  assert.deepEqual(after.checks,[...before.checks,before.submits.at(-1)])
  assert.equal(after.writes,0)
  assert.equal(after.created.length,2)
  await app.restart()
  await app.resize([1100,720])
  await enter(row(after.created[1]))
  await delivered()
  await gone(field)
  await gone(issue)
  await snap('reopened','.terminal-host')
  assert.equal((await call('terminal.list')).terminals.length,2)
})

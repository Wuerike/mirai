import {checkActionHovers} from '../review/action-hover.mjs'
import {reachable} from '../review/recovery.mjs'
import assert from 'node:assert/strict'
import {writeFile,mkdir} from 'node:fs/promises'
import {join} from 'node:path'
import test from 'node:test'
import {setTimeout as delay} from 'node:timers/promises'
import {command} from '@mirai/contracts'
import {buildFixtures,desktop} from '../review/harness.mjs'

const output=process.env.MIRAI_TAB_CAPTURES
const link='.nav-session[aria-current=page]'
const title=link+' .nav-session-title'
const end='.session-row:has('+link+') [data-end-session]:enabled'
const blocked='.recovery-list .session-end-issue'
const open='[data-activity-resume]:enabled'
const ended='dialog .picker-items > button'
const pending='dialog .session-end-issue[data-outcome=unknown]'
const resume='dialog .session-resume-issue'
const question='.pending-dock .request-question'
const panel='dialog:has(> .dialog-body > .tab-diagnostics)'
await buildFixtures()
for(const locale of ['pt-BR','en-US'])test(`Session end and resume recovery · ${locale}`,async t=>{
  const app=await desktop(t,'naming',{locale,visible:true})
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
      return {text:el.innerText,count:document.querySelectorAll(s).length,
        fits:box.top>=-1&&box.left>=-1&&box.right<=innerWidth+1&&box.bottom<=innerHeight+1&&el.scrollWidth<=el.clientWidth+1}
    },selector)
    assert.equal(result.count,1,code)
    assert.ok(result.fits,code)
    assert.doesNotMatch(await app.eval(()=>document.body.innerText),/SECRET|private-folder/)
    messages[code]=result.text
    if(output){
      await app.capture(join(output,locale,code+'.png'))
      await writeFile(join(output,locale,'messages.json'),JSON.stringify(messages,null,2))
    }
    return result.text
  }
  async function diagnostics(selector,operation,key='details'){
    const button=selector+' button:nth-of-type(2)'
    const before=await app.clipboardText()
    await enter(button)
    await visible('.tab-diagnostics')
    const text=await snap(key,'.tab-diagnostics')
    assert.equal(JSON.parse(text).operation,operation)
    for(const name of [initial,'NAME hold','NAME question'])assert.ok(!text.includes(name))
    assert.doesNotMatch(text,/SECRET|private-folder|mirai-desktop-test|portal-clientes|customer-portal/)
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
  const initial=pt?'Portal de clientes':'Customer portal'
  const call=(action,payload={},target=app.scope)=>app.eval(request=>window.mirai.command(request),command(action,target,payload))
  await visible(link)
  const first=(await call('tabs.read')).tabs[0].target
  await call('session.rename',{title:initial},first)
  const {target}=await call('session.create',{provider:'claude',accessMode:'ask-for-approval'})
  await wait(()=>document.querySelectorAll('.nav-session-title').length===2)
  await t.test('Sessões · hover e cores forçadas distinguem renomear e encerrar',()=>{
    const row='.session-row:has(.nav-session:not([aria-current]))'
    return checkActionHovers(app,wait,[
      [row,row+' [data-rename-item]'],
      [row,row+' [data-end-session]'],
    ])
  })
  await enter('.nav-session:not([aria-current])')
  await wait((s,text)=>!!document.querySelector(s)?.textContent&&document.querySelector(s).textContent!==text,title,initial)
  const second=await app.eval(s=>document.querySelector(s).textContent,title)
  await snap('before',title)
  await app.eval(()=>{
    const api=window.mirai
    const test={mode:'normal',ends:[],resumes:[],reads:[],states:[]}
    window.lifeTest=test
    const fail=code=>{throw Object.assign(Error('SECRET /private-folder/'),{code,args:['SECRET']})}
    window.mirai={...api,command:async request=>{
      if(request.action==='session.lifecycle'){
        test.reads.push(request.payload)
        if(test.mode==='offline')fail('serviceDisconnected')
        const result=await api.command(request)
        test.states.push(result)
        return result
      }
      if(request.action==='session.end'||request.action==='session.resume'){
        const log=request.action==='session.end'?test.ends:test.resumes
        log.push(request.operationId)
        if(test.mode==='deny')fail('EACCES')
        const result=await api.command(request)
        if(test.mode==='lose'){
          test.mode='offline'
          fail('serviceDisconnected')
        }
        return result
      }
      return api.command(request)
    }}
  })
  const mode=value=>app.eval(value=>{window.lifeTest.mode=value},value)
  const snapshot=()=>app.eval(()=>window.lifeTest)
  const send=text=>call('chat.send',{text,displayLocale:locale},target)
  await send('NAME hold')
  await visible('.composer-stop')
  await send('NAME question')
  await visible('.queue-row')
  await enter(end)
  await snap('blocked',blocked)
  const blockers=(await snapshot()).states.at(-1).blockers
  assert.ok(blockers.includes('activeTurnBlocker'))
  assert.ok(blockers.includes('queuedMessage'))
  await diagnostics(blocked,'session.end')
  await app.resize([500,480])
  await delay(200)
  if(await app.eval(()=>document.querySelector('#navigation-panel').hidden))await enter('button[aria-controls=workspace-navigation]')
  await visible(blocked)
  await reachable(app,blocked+' button:enabled')
  await snap('compact',blocked)
  await app.resize([1100,720])
  await delay(200)
  await enter(blocked+' button:enabled')
  await gone(blocked)
  await visible('.queue-row')
  await writeFile(join(app.dir,'release-name-offer'),'')
  await gone('.queue-row')
  await visible(question)
  await enter(end)
  await snap('question',blocked)
  const pendingItems=(await snapshot()).states.at(-1).blockers
  assert.ok(pendingItems.includes('pendingQuestion'))
  assert.ok(pendingItems.includes('agentTaskRunning'))
  await enter(blocked+' button:enabled')
  await gone(blocked)
  await enter(question+' .request-options button:enabled')
  await gone(question)
  const probe=command('session.end',target)
  for(let i=0;i<100;i++){
    const status=await call('session.lifecycle',{action:probe.action,operationId:probe.operationId},target)
    if(!status.blockers.length)break
    await delay(60)
  }
  assert.deepEqual((await snapshot()).states.at(-1).blockers,[])
  await snap('resolved',title)
  await mode('lose')
  await enter(end)
  await wait(()=>window.lifeTest.mode==='offline')
  await enter(open)
  await snap('uncertain',pending)
  await visible(ended+':disabled')
  const endedState=await snapshot()
  assert.equal(endedState.ends.length,3)
  assert.equal(endedState.reads.at(-1).operationId,endedState.ends.at(-1))
  await enter(pending+' button:enabled')
  await wait(n=>window.lifeTest.reads.length>n,endedState.reads.length)
  await mode('normal')
  await enter(pending+' button:enabled')
  await gone(pending)
  await snap('ended',ended+':enabled')
  const verified=await snapshot()
  assert.deepEqual(verified.ends,endedState.ends)
  assert.equal(verified.states.at(-1).ended,true)
  assert.equal(verified.states.at(-1).applied,true)
  await mode('deny')
  await enter(ended+':enabled')
  await snap('refused',resume+'[data-outcome=unchanged]')
  await diagnostics(resume,'session.resume','resumeDetails')
  await enter(resume+' button:enabled')
  await gone(resume)
  assert.equal((await snapshot()).resumes.length,1)
  await mode('lose')
  await enter(ended+':enabled')
  const resuming=resume+'[data-outcome=unknown]'
  await visible(resuming)
  await gone(ended)
  await wait(()=>document.querySelectorAll('.session-row .nav-session-title').length===2)
  await snap('resuming',resuming)
  const uncertain=await snapshot()
  assert.equal(uncertain.resumes.length,2)
  assert.equal(uncertain.reads.at(-1).operationId,uncertain.resumes.at(-1))
  await mode('normal')
  await enter(resuming+' button:enabled')
  await gone(resume)
  await wait((s,text)=>document.querySelector(s)?.textContent===text,title,second)
  await snap('resumed',title)
  const final=await snapshot()
  assert.deepEqual(final.resumes,uncertain.resumes)
  assert.equal(final.states.at(-1).ended,false)
  assert.equal(final.states.at(-1).applied,true)
  const check=async()=>{
    const {tabs}=await call('tabs.read')
    assert.equal(tabs.filter(tab=>tab.target.sessionId===target.sessionId).length,1)
    assert.equal(tabs.find(tab=>tab.target.sessionId===target.sessionId).target.conversationId,target.conversationId)
    assert.equal((await call('session.name',{},first)).title,initial)
    await wait(()=>document.body.innerText.includes('NAME question'))
  }
  await check()
  await app.restart()
  await app.resize([1100,720])
  await wait((s,text)=>document.querySelector(s)?.textContent===text,title,second)
  await check()
  await gone('.session-end-issue,.session-resume-issue')
  await snap('reopened',title)
})

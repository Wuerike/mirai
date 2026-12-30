import {reachable} from '../review/recovery.mjs'
import assert from 'node:assert/strict'
import {writeFile,mkdir} from 'node:fs/promises'
import {join} from 'node:path'
import test from 'node:test'
import {setTimeout as delay} from 'node:timers/promises'
import {command} from '@mirai/contracts'
import {buildFixtures,desktop} from '../review/harness.mjs'

const output=process.env.MIRAI_TAB_CAPTURES
const field='.session-row .session-rename input'
const issue='.recovery-list .session-rename-issue'
const link='.nav-session[aria-current=page]'
const title=link+' .nav-session-title'
const pencil='.session-row:has('+link+') [data-rename-item]'
const order='.recovery-list .sidebar-order-issue[data-operation="sidebar.order.save"]'
const offer='.title-suggestion'
const decision='.recovery-list .title-decision-issue'
const panel='dialog:has(> .dialog-body > .tab-diagnostics)'
await buildFixtures()
for(const locale of ['pt-BR','en-US'])test(`Session sidebar recovery · ${locale}`,async t=>{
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
    for(const name of [initial,draft,other,chosen])assert.ok(!text.includes(name))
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
  const draft=pt?'Atualizar navegação':'Update navigation'
  const other=pt?'Revisão compartilhada':'Shared review'
  const call=(action,payload={},target=app.scope)=>app.eval(request=>window.mirai.command(request),command(action,target,payload))
  const chosen=pt?'Pesquisar conversas':'Search conversations'
  const name=async target=>(await call('session.name',{language:locale},target)).title
  const rows=()=>app.eval(()=>Array.from(document.querySelectorAll('.nav-session-title'),el=>el.textContent))
  await visible(link)
  const first=(await call('tabs.read')).tabs[0].target
  await call('session.rename',{title:initial},first)
  const second=(await call('session.create',{provider:'claude',accessMode:'full-access'})).target
  await wait(()=>document.querySelectorAll('.nav-session-title').length===2)
  await wait((s,text)=>document.querySelector(s)?.textContent===text,title,initial)
  await snap('before',title)
  await app.eval(other=>{
    const api=window.mirai
    const test={mode:'deny',writes:[],checks:0,decisions:[],blockOrder:true}
    window.sessionTest=test
    const fail=code=>{throw Object.assign(Error('SECRET /private-folder/'),{code,args:['SECRET']})}
    const save=Storage.prototype.setItem
    Storage.prototype.setItem=function(key,value){
      if(test.blockOrder&&key.startsWith('mirai.sessions.order.v1.'))fail('EACCES')
      return save.call(this,key,value)
    }
    window.mirai={...api,command:async request=>{
      if(request.action==='session.rename'){
        test.writes.push(request.payload)
        if(test.mode==='deny')fail('invalidTitle')
        if(test.mode==='race')await api.command({...request,operationId:crypto.randomUUID(),payload:{...request.payload,title:other}})
        const reply=await api.command(request)
        if(test.mode==='lose'){
          test.mode='offline'
          fail('serviceDisconnected')
        }
        return reply
      }
      if(request.action==='terminal.rename'&&test.mode==='deny')fail('invalidTerminalName')
      if(request.action==='session.name'){
        test.checks++
        if(test.mode==='offline')fail('serviceDisconnected')
      }
      if(request.action==='session.decideTitle'){
        test.decisions.push(request.payload)
        if(test.mode==='deny')fail('invalidTitleDecision')
        const reply=await api.command(request)
        if(test.mode==='lose')fail('serviceDisconnected')
        return reply
      }
      return api.command(request)
    }}
  },other)
  const mode=value=>app.eval(value=>{window.sessionTest.mode=value},value)
  const snapshot=()=>app.eval(()=>window.sessionTest)
  async function edit(selector=pencil,text=draft){
    await enter(selector)
    await visible(field+':focus')
    await app.selectAll()
    await app.type(text)
    await app.key('Enter')
  }
  const checkDraft=async()=>assert.equal(await app.eval(s=>document.querySelector(s).value,field),draft)
  await edit()
  await snap('refused',issue+'[data-outcome=unchanged]')
  await checkDraft()
  assert.equal(await name(first),initial)
  await diagnostics(issue,'session.rename')
  await app.resize([500,480])
  await delay(200)
  if(await app.eval(()=>document.querySelector('#navigation-panel').hidden))await enter('button[aria-controls=workspace-navigation]')
  await visible(issue)
  await reachable(app,issue+' button:enabled')
  await snap('compact',issue)
  await app.resize([1100,720])
  await delay(200)
  await enter('.session-row .nav-session')
  await visible(link)
  await checkDraft()
  await app.eval(s=>document.querySelector(s).focus(),field)
  await app.key('Escape')
  await visible('.session-row [data-rename-item]:focus')
  assert.equal(await name(first),initial)
  await enter('.nav-session[title="'+initial+'"]')
  await visible('.nav-session[aria-current=page][title="'+initial+'"]')
  await mode('race')
  await edit()
  await snap('changed',issue+'[data-outcome=changed]')
  await checkDraft()
  assert.equal(await name(first),other)
  await enter(issue+' button:enabled')
  await visible(field+':focus')
  await checkDraft()
  await mode('lose')
  await app.key('Enter')
  const pending=issue+'[data-outcome=unknown]'
  await snap('uncertain',pending)
  await checkDraft()
  const {writes,checks}=await snapshot()
  assert.equal(writes.length,3)
  assert.equal(writes.at(-1).previousTitle,other)
  await enter(pending+' button:enabled')
  await wait(n=>window.sessionTest.checks>n,checks)
  await mode('normal')
  await enter(pending+' button:enabled')
  await wait((s,text)=>document.querySelector(s)?.textContent===text,title,draft)
  await snap('recovered',title)
  assert.equal(await name(first),draft)
  assert.equal((await snapshot()).writes.length,3)
  await enter('.nav-session:not([aria-current])')
  await wait((s,text)=>document.querySelector(s)?.textContent!==text,title,draft)
  await call('chat.send',{text:'NAME three',displayLocale:locale},second)
  await snap('suggestion',offer)
  await mode('deny')
  await enter(offer+' .request-actions button:first-child')
  await visible('.title-name-form input:focus')
  await app.selectAll()
  await app.type(chosen)
  await app.key('Enter')
  await snap('decision',decision)
  await diagnostics(decision,'session.decideTitle','decisionDetails')
  await enter(decision+' button:enabled')
  await visible('.title-name-form input:focus')
  assert.equal(await app.eval(()=>document.querySelector('.title-name-form input').value),chosen)
  await mode('lose')
  const before=(await snapshot()).checks
  await app.key('Enter')
  await wait(n=>window.sessionTest.checks>n,before)
  await gone(offer)
  await wait((s,text)=>document.querySelector(s)?.textContent===text,title,chosen)
  await snap('decided',title)
  assert.equal((await snapshot()).decisions.length,2)
  assert.equal(await name(second),chosen)
  const [a,b]=await rows()
  await app.eval(()=>document.querySelector('.nav-session[draggable=true]').focus())
  await app.chord('Alt+ArrowDown')
  await snap('order',order)
  assert.deepEqual(await rows(),[b,a])
  await app.eval(()=>{window.sessionTest.blockOrder=false})
  await enter(order+' button:enabled')
  await gone(order)
  await snap('ordered','.nav-item-section')
  await mode('deny')
  const terminal=await call('terminal.create')
  const terminalRow='.session-row:has(.nav-session):not(:has(.nav-session-title))'
  const label=pt?'Conferir arquivos':'Check files'
  await edit(terminalRow+' [data-rename-item]',label)
  await snap('terminal',issue+'[data-outcome=unchanged]')
  await mode('normal')
  await enter(issue+' button:enabled')
  await visible(field+':focus')
  await app.key('Enter')
  await gone(field)
  await wait((s,text)=>document.querySelector(s)?.innerText.includes(text),terminalRow,label)
  await snap('terminalReady',terminalRow)
  assert.equal((await call('terminal.list')).terminals.find(t=>t.id===terminal.id).name,label)
  await app.restart()
  await app.resize([1100,720])
  await wait(()=>document.querySelectorAll('.nav-session-title').length===2)
  await snap('reopened',title)
  assert.deepEqual(await rows(),[b,a])
  assert.equal(await name(first),draft)
  assert.equal(await name(second),chosen)
  await gone(offer)
  await gone(issue)
})

import {reachable} from '../review/recovery.mjs'
import assert from 'node:assert/strict'
import {writeFile,mkdir} from 'node:fs/promises'
import {join} from 'node:path'
import test from 'node:test'
import {setTimeout as delay} from 'node:timers/promises'
import {command} from '@mirai/contracts'
import {buildFixtures,desktop} from '../review/harness.mjs'

const output=process.env.MIRAI_TAB_CAPTURES
const activity='.nav-activity-link'
const list='.terminal-list-issue'
const create='.recovery-list .tab-creation-error'
const field='.session-row .session-rename input'
const rename='.recovery-list .session-rename-issue'
const close='.terminal-close-issue'
const terminal='[data-tab-key*="terminal"]'
const panel='dialog:has(> .dialog-body > .tab-diagnostics)'
await buildFixtures()
for(const locale of ['pt-BR','en-US'])test(`Terminal list and lifecycle recovery · ${locale}`,async t=>{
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
    for(const name of [initial,label])assert.ok(!text.includes(name))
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
  const label=pt?'Conferir arquivos':'Check files'
  await visible(activity+'[aria-expanded=true]')
  await call('workspace.rename',{title:initial})
  await enter(activity)
  await gone('.nav-sessions')
  await app.eval(()=>{
    const api=window.mirai
    const state={mode:'list',creates:[],checks:[],closes:[],statuses:[],reads:0}
    window.terminalTest=state
    const fail=code=>{throw Object.assign(Error('SECRET /private-folder/'),{code})}
    window.mirai={...api,command:async request=>{
      const {action,payload}=request
      if(action==='terminal.list'){
        state.reads++
        if(state.mode==='list')fail('EACCES')
      }
      if(action==='terminal.create'){
        state.creates.push(request.operationId)
        if(state.mode==='invalid')fail('invalidTerminalAction')
        const result=await api.command(request)
        if(state.mode==='loseCreate'){
          state.mode='unknownCreate'
          fail('serviceDisconnected')
        }
        return result
      }
      if(action==='tabs.created'){
        state.checks.push(payload.operationId)
        if(state.mode==='unknownCreate')fail('serviceDisconnected')
      }
      if(action==='terminal.rename'&&state.mode==='rename')fail('invalidTerminalName')
      if(action==='terminal.close'){
        state.closes.push(payload.id)
        if(state.mode==='close')fail('theTerminalIsStillRunning')
        const result=await api.command(request)
        if(state.mode==='loseClose'){
          state.mode='unknownClose'
          fail('serviceDisconnected')
        }
        return result
      }
      if(action==='terminal.status'){
        state.statuses.push(payload.id)
        if(state.mode==='unknownClose')fail('serviceDisconnected')
      }
      return api.command(request)
    }}
  })
  const mode=value=>app.eval(value=>{window.terminalTest.mode=value},value)
  const snapshot=()=>app.eval(()=>window.terminalTest)
  async function open(){
    await app.eval(s=>document.querySelector(s).focus(),activity)
    await app.chord('Shift+F10')
    await visible('.context-menu:popover-open button:focus')
    await app.chord('ArrowDown')
    await app.key('Enter')
    await visible(create+' [role=alert]')
  }
  await enter(activity)
  await snap('list',list+'[data-stale=false]')
  await diagnostics(list,'terminal.list')
  await app.resize([500,480])
  await delay(200)
  if(await app.eval(()=>document.querySelector('#navigation-panel').hidden))await enter('button[aria-controls=workspace-navigation]')
  await visible(list)
  await reachable(app,list+' button:enabled')
  await snap('compact',list)
  await app.resize([1100,720])
  await delay(200)
  await mode('normal')
  if(await app.eval(s=>!!document.querySelector(s),list)){await enter(list+' button:enabled');await visible(activity+':focus')}
  await gone(list)
  assert.equal((await call('terminal.list')).terminals.length,0)
  await mode('invalid')
  await open()
  await snap('invalid',create)
  await enter(create+' button:first-child')
  await gone(create)
  assert.equal((await call('terminal.list')).terminals.length,0)
  await mode('loseCreate')
  await open()
  await snap('create',create)
  const {terminals}=await call('terminal.list')
  assert.equal(terminals.length,1)
  const id=terminals[0].id
  const row='[data-terminal-id="'+id+'"]'
  const end=row+' [data-end-session]:enabled'
  await visible(row+' .nav-session')
  const pending=await snapshot()
  assert.equal(pending.checks.at(-1),pending.creates.at(-1))
  await enter(create+' button:enabled')
  await wait(n=>window.terminalTest.checks.length>n,pending.checks.length)
  await mode('normal')
  await enter(create+' button:enabled')
  await gone(create)
  await visible(terminal+'[data-selected=true]')
  assert.deepEqual((await snapshot()).creates,pending.creates)
  assert.equal((await call('terminal.list')).terminals.length,1)
  await mode('list')
  await snap('stale',list+'[data-stale=true]')
  await visible(row+' .nav-session')
  await mode('normal')
  await enter(list+' button:enabled')
  await gone(list)
  await mode('rename')
  await enter(row+' [data-rename-item]:enabled')
  await visible(field+':focus')
  await app.selectAll()
  await app.type(label)
  await app.key('Enter')
  await snap('rename',rename+'[data-outcome=unchanged]')
  assert.equal(await app.eval(s=>document.querySelector(s).value,field),label)
  await mode('normal')
  await enter(rename+' button:enabled')
  await visible(field+':focus')
  await app.key('Enter')
  await gone(field)
  await wait((s,text)=>document.querySelector(s)?.innerText.includes(text),row,label)
  await snap('renamed',row)
  assert.equal((await call('terminal.list')).terminals.find(t=>t.id===id).name,label)
  await enter('[data-tab-key*="session"] [role=tab]')
  await mode('close')
  await enter(end)
  await snap('close',close+'[data-outcome=unchanged]')
  await diagnostics(close,'terminal.close','closeDetails')
  await enter(close+' button:enabled')
  await gone(close)
  assert.deepEqual((await snapshot()).closes,[id])
  assert.equal((await call('terminal.list')).terminals[0].id,id)
  await mode('loseClose')
  await enter(end)
  const unknown=close+'[data-outcome=unknown]'
  await visible(unknown)
  await delay(1000)
  await snap('uncertain',unknown)
  const prior=await snapshot()
  assert.deepEqual(prior.closes,[id,id])
  assert.equal(prior.statuses.at(-1),id)
  await enter(unknown+' button:enabled')
  await wait(n=>window.terminalTest.statuses.length>n,prior.statuses.length)
  await mode('normal')
  await enter(unknown+' button:enabled')
  await snap('closed','[data-terminal-ended]')
  await gone(row)
  await gone(terminal)
  assert.deepEqual((await snapshot()).closes,prior.closes)
  assert.equal((await call('terminal.list')).terminals.length,0)
  await app.restart()
  await app.resize([1100,720])
  await visible('.nav-session-title')
  assert.equal((await call('terminal.list')).terminals.length,0)
  assert.ok(!(await call('tabs.read')).tabs.some(t=>t.kind==='terminal'))
  await gone(row)
  await gone(close)
  await snap('reopened','.nav-activity')
})

import assert from 'node:assert/strict'
import {mkdir,readFile,writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import test from 'node:test'
import {setTimeout as delay} from 'node:timers/promises'
import {command} from '@mirai/contracts'
import {buildFixtures,desktop} from '../review/harness.mjs'

const output=process.env.MIRAI_TAB_CAPTURES
const dialog='dialog.agent-setup'
const detect=dialog+' > .dialog-body > .dialog-actions button:first-child:enabled'
const issue=operation=>'.agent-terminal-issue[data-operation="providers.'+operation+'"]'
const readIssue=issue('loginRead'),writeIssue=issue('loginWrite'),closeIssue=issue('loginClose')
const close=dialog+' > .dialog-body > .dialog-actions button'
const terminal='.agent-setup-terminal'
const client=(id,status)=>dialog+' [data-agent-provider='+id+'][data-agent-status='+status+']'
const login=client('codex','login')
const panel='dialog:has(> .dialog-body > .tab-diagnostics)'
await buildFixtures()
for(const locale of ['pt-BR','en-US'])test(`Interactive sign-in recovery · ${locale}`,async t=>{
  const app=await desktop(t,'setup',{locale,visible:true,startHome:true})
  const target={environmentId:app.scope.environmentId}
  const messages={}
  if(output)await mkdir(join(output,locale),{recursive:true})
  async function wait(predicate,...args){
    for(let i=0;i<150;i++){
      if(await app.eval(predicate,...args))return
      await delay(75)
    }
    assert.fail(predicate+' '+args.join(' ')+'\n'+await app.eval(()=>document.body.innerText.slice(-740)))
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
    assert.doesNotMatch(await app.eval(()=>document.body.innerText),/SECRET|private-folder|Falha de detecção no ensaio|fixture-only-auth-secret/)
    messages[code]=result.text
    if(output){
      await app.capture(join(output,locale,code+'.png'))
      await writeFile(join(output,locale,'messages.json'),JSON.stringify(messages,null,2))
    }
    return result.text
  }
  const path=file=>join(app.dir,file)
  await app.resize([1100,720])
  await visible(client('codex','missing'))
  await writeFile(path('agent-status-codex'),'login')
  await writeFile(path('interactive-login-codex'),locale)
  await enter(detect)
  await visible(login)
  await app.eval(()=>{
    const api=window.mirai
    const state={fault:null,starts:0,reads:[],writes:0,closes:0,ready:false,confirmed:false}
    window.testLogin=state
    const fail=code=>{throw Object.assign(Error('SECRET /private-folder/'),{code})}
    window.mirai={...api,command:async request=>{
      switch(request.action){
        case 'providers.login':{
          state.starts++
          state.ready=false
          const result=await api.command(request)
          state.id=result.operationId
          return result
        }
        case 'providers.loginRead':{
          state.reads.push(request.payload.after)
          if(['serviceDisconnected','invalidCursor','invalidAccess'].includes(state.fault))fail(state.fault)
          const result=await api.command(request)
          state.cursor=result.cursor
          state.ready=result.inputReady&&result.cursor>0
          if(state.lostId&&result.lastInputId===state.lostId)state.confirmed=true
          return result
        }
        case 'providers.loginWrite':{
          state.writes++
          if(state.fault==='reject')fail('invalidAccess')
          const result=await api.command(request)
          if(state.fault==='lost'){
            state.lostId=request.operationId
            fail('serviceDisconnected')
          }
          return result
        }
        case 'providers.loginClose':{
          state.closes++
          if(state.fault==='close')fail('serviceDisconnected')
          const result=await api.command(request)
          if(state.fault==='closeLost')fail('serviceDisconnected')
          return result
        }
        case 'providers.loginStatus':
          if(state.fault==='close')fail('serviceDisconnected')
          break
      }
      return api.command(request)
    }}
  })
  const fault=value=>app.eval(value=>{window.testLogin.fault=value},value)
  const snapshot=()=>app.eval(()=>window.testLogin)
  async function start(){
    await enter(login+' button:enabled')
    await visible(terminal)
    await wait(()=>window.testLogin.ready)
    await delay(200)
  }
  async function key(value){
    await app.eval(()=>document.querySelector('.agent-setup-terminal textarea').focus())
    await app.key(value)
  }
  async function resume(selector){
    await fault(null)
    const offset=(await snapshot()).reads.length
    await enter(selector+' button')
    await wait(offset=>window.testLogin.reads.length>offset,offset)
    await gone(selector)
    await wait(()=>window.testLogin.ready)
    return (await snapshot()).reads[offset]
  }
  await start()
  await snap('running',dialog+' h2')
  for(const code of ['serviceDisconnected','invalidCursor','invalidAccess']){
    await fault(code)
    await snap(code==='serviceDisconnected'?'read':code,readIssue)
    const paused=await snapshot()
    await delay(420)
    assert.equal((await snapshot()).reads.length,paused.reads.length)
    assert.equal(await resume(readIssue),code==='invalidCursor'?0:paused.cursor)
  }
  await fault('reject')
  await key('h')
  await snap('write',writeIssue)
  await key('Tab')
  await wait(()=>document.activeElement===document.querySelector('.agent-terminal-issue button'))
  await app.resize([500,480])
  await snap('compact',writeIssue)
  await app.resize([1100,720])
  const details=writeIssue+' button:nth-of-type(2)'
  const previous=await app.clipboardText()
  await enter(details)
  const preview=await snap('details','.tab-diagnostics')
  assert.equal(JSON.parse(preview).operation,'providers.loginWrite')
  assert.ok(!preview.includes((await snapshot()).id))
  assert.doesNotMatch(preview,/Test sign-in|Autenticação de teste|Input received|Entrada recebida/)
  await app.key('Escape')
  await gone('.tab-diagnostics')
  assert.equal(await app.clipboardText(),previous)
  await enter(details)
  await enter(panel+' .primary')
  await visible(panel+' [role=status]')
  assert.equal(await app.clipboardText(),preview)
  await app.key('Escape')
  await gone('.tab-diagnostics')
  await resume(writeIssue)
  assert.equal((await snapshot()).writes,1)
  await fault('lost')
  await key('h')
  await snap('lost',writeIssue)
  await resume(writeIssue)
  await wait(()=>window.testLogin.confirmed)
  assert.equal((await snapshot()).writes,2)
  assert.equal((await readFile(path('login-trace'),'utf8')).trim(),'started\ninput')

  await fault('close')
  await enter(close)
  await snap('closeUnknown',closeIssue+'[data-outcome=unknown]')
  await fault(null)
  await enter(closeIssue+' button')
  await snap('close',closeIssue+'[data-outcome=unchanged]')
  assert.equal((await snapshot()).closes,1)
  await fault('closeLost')
  await enter(closeIssue+' button')
  await gone(terminal)
  await visible(login)
  assert.equal((await snapshot()).closes,2)
  await fault(null)
  await start()
  await key('f')
  await snap('failed',readIssue+'[data-outcome=unavailable]')
  await enter(readIssue+' button')
  await gone(terminal)
  await start()
  await key('y')
  await snap('complete',terminal+' ~ [role=status]')
  await key('Escape')
  await gone(terminal)
  await visible(client('codex','ready'))
  assert.equal((await snapshot()).starts,3)
  assert.equal((await readFile(path('login-trace'),'utf8')).trim(),'started\ninput\nstarted\nstarted')
  await enter(dialog+' .dialog-actions .primary')
  await gone(dialog)
  await app.restart()
  await app.resize([1100,720])
  await visible('.home')
  await wait(async request=>{
    const {inventory}=await window.mirai.command(request)
    return inventory?.clients.some(client=>client.id==='codex'&&client.status==='ready')
  },command('providers.status',target))
  await gone(dialog)
  await snap('reopened','.home')
})

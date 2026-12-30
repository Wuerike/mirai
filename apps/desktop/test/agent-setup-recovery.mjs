import assert from 'node:assert/strict'
import {mkdir,readFile,rm,unlink,writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import test from 'node:test'
import {setTimeout as delay} from 'node:timers/promises'
import {command} from '@mirai/contracts'
import {buildFixtures,desktop} from '../review/harness.mjs'

const output=process.env.MIRAI_TAB_CAPTURES
const dialog='dialog.agent-setup'
const detect=dialog+' > .dialog-body > .dialog-actions button:first-child:enabled'
const issue=dialog+' .agent-login-issue[data-provider=codex]'
const busy=issue+'[data-outcome=unavailable]'
const unknown=issue+'[data-outcome=unknown]'
const retry=issue+'[data-outcome=unchanged]'
const terminal='.agent-setup-terminal'
const client=(id,status)=>dialog+' [data-agent-provider='+id+'][data-agent-status='+status+']'
const login=client('codex','login')
const panel='dialog:has(> .dialog-body > .tab-diagnostics)'
await buildFixtures()
for(const locale of ['pt-BR','en-US'])test(`Agent setup and concurrent sign-in · ${locale}`,async t=>{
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
  await snap('empty',dialog)
  const blocked=path('agent-detection-failure')
  await writeFile(blocked,'')
  await enter(detect)
  await snap('detection','.agent-detection-issue')
  await unlink(blocked)
  for(const [provider,status] of [['claude','failed'],['opencode','incompatible'],['codex','login']])
    await writeFile(path('agent-status-'+provider),status)
  await enter(detect)
  await visible(client('opencode','incompatible'))
  await visible(client('claude','failed'))
  await visible(login)
  await snap('partial','.agent-detection-issue')
  await unlink(path('agent-status-claude'))
  await enter(detect)
  await gone('.agent-detection-issue')
  await snap('login',login)
  await app.eval(()=>{
    const api=window.mirai
    const test={starts:0,mode:'normal',reads:[]}
    window.loginTest=test
    window.mirai={...api,command:async request=>{
      if(request.action==='providers.login'){
        test.starts++
        const result=await api.command(request)
        if(test.mode==='lost'){
          test.id=result.operationId
          throw Object.assign(Error('SECRET /private-folder/'),{code:'serviceDisconnected'})
        }
        return result
      }
      if(request.action==='providers.loginStatus'){
        if(test.mode==='offline')throw Object.assign(Error('SECRET /private-folder/'),{code:'serviceDisconnected'})
        const result=await api.command(request)
        if(result.state==='owned')test.owned=result.operationId
        return result
      }
      if(request.action==='providers.loginRead')test.reads.push(request.payload.operationId)
      return api.command(request)
    }}
  })
  const mode=value=>app.eval(value=>{window.loginTest.mode=value},value)
  const starts=()=>app.eval(()=>window.loginTest.starts)
  const hold=path('hold-login-codex')
  await writeFile(hold,'')
  try{
    const {operationId}=await app.otherConnection(command('providers.login',target,{provider:'codex'}))
    assert.ok(operationId)
    await enter(login+' button:enabled')
    await snap('busy',busy)
    await gone(terminal)
    const details=busy+' button:nth-of-type(2)'
    const previous=await app.clipboardText()
    await enter(details)
    const preview=await snap('details','.tab-diagnostics')
    assert.equal(JSON.parse(preview).operation,'providers.login')
    assert.ok(!preview.includes(operationId))
    await app.key('Escape')
    await gone('.tab-diagnostics')
    assert.equal(await app.clipboardText(),previous)
    await enter(details)
    await enter(panel+' .primary')
    await visible(panel+' [role=status]')
    assert.equal(await app.clipboardText(),preview)
    await app.key('Escape')
    await gone('.tab-diagnostics')
    await app.resize([500,480])
    await snap('compact',busy)
    await app.resize([1100,720])
    await mode('offline')
    await enter(busy+' button')
    await snap('unknown',unknown)
    await mode('normal')
    await enter(unknown+' button')
    await visible(busy)
    assert.equal(await starts(),1)
    assert.equal((await app.otherConnection(command('providers.loginRead',target,{operationId,after:0}))).status,'running')
    await app.otherConnection(command('providers.loginClose',target,{operationId}))
    await enter(busy+' button')
    await snap('retry',retry)
    assert.equal(await starts(),1)
    await mode('lost')
    await enter(retry+' button')
    await visible(terminal)
    await wait(()=>window.loginTest.reads.length>0)
    const state=await app.eval(()=>window.loginTest)
    assert.equal(state.starts,2)
    assert.ok(state.id&&state.id!==operationId)
    assert.equal(state.owned,state.id)
    assert.ok(state.reads.every(id=>id===state.id))
  }finally{await rm(hold,{force:true})}
  await visible(terminal+' ~ [role=status]')
  await enter(dialog+' .dialog-actions button')
  await gone(terminal)
  await snap('recovered',client('codex','ready'))
  assert.equal((await readFile(path('agent-login.log'),'utf8')).trim(),'codex login')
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

import assert from 'node:assert/strict'
import {writeFile,mkdir} from 'node:fs/promises'
import {join} from 'node:path'
import test from 'node:test'
import {setTimeout as delay} from 'node:timers/promises'
import {command} from '@mirai/contracts'
import {buildFixtures,desktop} from '../review/harness.mjs'

const output=process.env.MIRAI_TAB_CAPTURES
const issue=action=>'.terminal-view-issue[data-operation="'+action+'"]'
const read=issue('terminal.read'),write=issue('terminal.write'),resize=issue('terminal.resize')
const clipboard=issue('clipboard.writeText'),review=issue('terminal.submitReview')
const input='.terminal-host .xterm-helper-textarea'
const firstLine='.terminal-host .xterm-rows > div:first-child'
const reviewField='.terminal-review textarea'
const session='[data-tab-key*="session"] [role=tab]'
const panel='dialog:has(> .dialog-body > .tab-diagnostics)'
await buildFixtures()
for(const locale of ['pt-BR','en-US'])test(`Terminal view recovery · ${locale}`,async t=>{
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
    for(const name of [initial,id])assert.ok(!text.includes(name))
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
  await visible(session)
  await call('workspace.rename',{title:initial})
  const {id,pid}=await call('terminal.create')
  const row=key=>'[data-terminal-id="'+key+'"] .nav-session'
  await visible(row(id))
  await app.eval(()=>{
    const api=window.mirai
    const state={mode:'read',reads:[],writes:[],reviews:[],checks:[],sizes:[],copies:[],cancels:0}
    window.viewTest=state
    const fail=code=>{throw Object.assign(Error('SECRET /private-folder/'),{code})}
    const writeText=navigator.clipboard.writeText.bind(navigator.clipboard)
    navigator.clipboard.writeText=async text=>{
      if(state.mode==='clipboard'){
        state.copies.push(text)
        fail('EACCES')
      }
      return writeText(text)
    }
    window.mirai={...api,command:async request=>{
      const {action,payload,operationId}=request
      if(action==='terminal.read'){
        state.reads.push({after:payload.after,id:payload.id})
        if(state.mode==='read')fail('serviceDisconnected')
        if(state.mode==='cursor'&&payload.after>0)fail('invalidCursor')
        if(state.mode==='ended')fail('terminalUnavailableForThisTarget')
      }
      if(action==='terminal.status'){
        state.checks.push(payload)
        if(state.mode==='offline')fail('serviceDisconnected')
        if(state.mode==='ended')return {status:'ended'}
      }
      if(action==='terminal.resize'){
        state.sizes.push(payload)
        if(state.mode==='resize')fail('invalidDimension')
      }
      if(action==='terminal.cancelRead'){
        state.cancels++
        if(state.mode==='cancel')fail('invalidTerminalReader')
      }
      if(action==='terminal.write'){
        if(payload.input!=='q')fail('invalidTerminalInput')
        state.writes.push(operationId)
        const result=await api.command(request)
        if(state.mode==='lose'){
          state.mode='offline'
          fail('serviceDisconnected')
        }
        return result
      }
      if(action==='terminal.submitReview'){
        state.reviews.push(operationId)
        if(state.mode==='review'||payload.input.trim()!==':')fail('invalidTerminalInput')
      }
      return api.command(request)
    }}
  })
  const mode=value=>app.eval(value=>{window.viewTest.mode=value},value)
  const snapshot=()=>app.eval(()=>window.viewTest)
  const live=async()=>{
    assert.equal((await call('terminal.status',{id})).status,'running')
    const item=(await call('terminal.list')).terminals.find(t=>t.id===id)
    assert.equal(item.pid,pid)
  }
  const prompt=()=>wait(s=>document.querySelector(s)?.textContent.includes('MIRAI'),firstLine)
  await enter(row(id))
  await snap('read',read+'[data-state=running]')
  await live()
  await diagnostics(read,'terminal.read')
  await app.resize([500,480])
  await snap('compact',read)
  await app.resize([1100,720])
  await delay(300)
  await mode('cursor')
  await enter(read+' button:enabled')
  await wait(()=>window.viewTest.reads.some(r=>r.after>0))
  await snap('cursor',read)
  const cursor=await snapshot()
  assert.ok(cursor.reads.at(-1).after>0)
  await mode('normal')
  await enter(read+' button:enabled')
  await gone(read)
  await prompt()
  assert.equal((await snapshot()).reads[cursor.reads.length].after,0)
  await live()
  await mode('resize')
  await app.resize([930,610])
  await snap('resize',resize)
  const before=(await snapshot()).sizes.length
  await mode('normal')
  await enter(resize+' button:enabled')
  await gone(resize)
  assert.ok((await snapshot()).sizes.length>before)
  await app.resize([1100,720])
  await delay(400)
  await mode('lose')
  await app.eval(s=>document.querySelector(s).focus(),input)
  await app.key('q')
  await snap('write',write+'[data-state=unknown]')
  const pending=await snapshot()
  assert.equal(pending.writes.length,1)
  assert.equal(pending.checks.at(-1).operationId,pending.writes[0])
  await enter(write+' button:enabled')
  await wait(n=>window.viewTest.checks.length>n,pending.checks.length)
  await mode('normal')
  await enter(write+' button:enabled')
  await gone(write)
  await wait(s=>document.querySelector(s)?.textContent.includes('q'),firstLine)
  await snap('recovered',firstLine)
  assert.deepEqual((await snapshot()).writes,pending.writes)
  await live()
  const prior=await app.clipboardText()
  await mode('clipboard')
  const start=await app.eval(s=>{
    const r=document.querySelector(s).getBoundingClientRect()
    return {x:r.left+1,y:r.top+r.height/2}
  },firstLine)
  await app.drag(start,{...start,x:start.x+37})
  await snap('clipboard',clipboard)
  assert.equal(await app.clipboardText(),prior)
  const copied=(await snapshot()).copies.at(-1)
  assert.ok(copied)
  await mode('normal')
  await enter(clipboard+' button:enabled')
  await gone(clipboard)
  assert.equal(await app.clipboardText(),copied)
  await mode('cancel')
  await enter(session)
  await gone(input)
  await wait(()=>window.viewTest.cancels>0)
  await mode('normal')
  const second=await call('terminal.create',{command:':',intent:'review'})
  await enter(row(second.id))
  await visible(reviewField)
  await app.eval(s=>document.querySelector(s).focus(),reviewField)
  await app.selectAll()
  await app.type(': ')
  await mode('review')
  await app.key('Enter')
  await snap('review',review+'[data-state=review]')
  assert.equal(await app.eval(s=>document.querySelector(s).value,reviewField),': ')
  await mode('normal')
  await enter(review+' button:enabled')
  await visible(reviewField+':focus')
  assert.equal((await snapshot()).reviews.length,1)
  await app.key('Enter')
  await gone(reviewField)
  assert.equal((await snapshot()).reviews.length,2)
  await enter(session)
  await gone(input)
  await mode('ended')
  await enter(row(second.id))
  await snap('ended',read+'[data-state=ended]')
  await mode('normal')
  await enter(row(id))
  await prompt()
  await live()
  await app.restart()
  await app.resize([1100,720])
  await visible(row(id))
  await enter(row(id))
  await prompt()
  await gone('.terminal-view-issue')
  await snap('reopened',firstLine)
  await live()
  assert.equal((await call('terminal.list')).terminals.length,2)
})

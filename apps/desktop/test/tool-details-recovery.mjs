import {bounds,unobstructed} from '../review/recovery.mjs'
import assert from 'node:assert/strict'
import {writeFile,mkdir,realpath} from 'node:fs/promises'
import {join} from 'node:path'
import test from 'node:test'
import {setTimeout as delay} from 'node:timers/promises'
import {command} from '@mirai/contracts'
import {buildFixtures,desktop} from '../review/harness.mjs'

const captures=process.env.MIRAI_TAB_CAPTURES
const row=state=>'.tool-row[data-state='+state+']'
const failed=row('failed')
const read=failed+' [data-full-output]:enabled'
const output='.tool-issue[data-operation="chat.output"]'
const compare='.tool-issue[data-operation="tool.diff"]'
const full='.tool-output[data-full=true]'
const toggle=state=>row(state)+' .tool-toggle'
const panel='dialog:has(> .dialog-body > .tab-diagnostics)'
await buildFixtures()
for(const locale of ['pt-BR','en-US'])test(`Tool details recovery · ${locale}`,async t=>{
  const app=await desktop(t,'picker-tools',{locale,visible:true})
  await app.resize([1100,720])
  const messages={}
  if(captures)await mkdir(join(captures,locale),{recursive:true})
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
    await unobstructed(app,code)
    if(captures){
      await app.capture(join(captures,locale,code+'.png'))
      await writeFile(join(captures,locale,'messages.json'),JSON.stringify(messages,null,2))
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
  const {path}=await call('workspace.verifyAccess')
  assert.ok((await realpath(path)).startsWith(join(await realpath(app.dir),'activities')+'/'))
  await writeFile(join(path,'report.txt'),'Milestone 407',{flag:'wx'})
  async function expand(){
    await visible('.timeline-row.fold .fold-toggle')
    if(await app.eval(()=>!!document.querySelector('.timeline-row.fold .fold-toggle[aria-expanded=false]')))
      await enter('.timeline-row.fold .fold-toggle')
    await visible('.work-group .fold-toggle')
    if(await app.eval(()=>!!document.querySelector('.work-group .fold-toggle[aria-expanded=false]')))
      await enter('.work-group .fold-toggle')
    await visible(failed)
  }
  await expand()
  await app.eval(()=>{
    const api=window.mirai
    const state={mode:'missing',workers:0,reads:[],links:0}
    window.toolTest=state
    const fail=code=>{throw Object.assign(Error('SECRET /private-folder/'),{code})}
    const Worker=window.Worker
    window.Worker=class extends Worker{
      constructor(...args){
        if(state.mode==='worker'){
          state.workers++
          fail('EACCES')
        }
        super(...args)
      }
    }
    window.mirai={...api,command:async request=>{
      const {action,payload,target}=request
      if(action==='chat.output'){
        state.reads.push({id:payload.itemId,conversation:target.conversationId,inspect:payload.inspectOutput})
        if(state.mode==='missing')fail('outputNotFound')
        const result=await api.command(request)
        if(state.mode==='invalid')return {...result,itemId:crypto.randomUUID(),output:'SECRET'}
        if(state.mode==='cut')return {...result,cut:true,output:'report.txt · EACCES\n407'}
        return result
      }
      if(action==='files.resolveLink'){
        state.links++
        if(state.mode==='link')fail('EACCES')
      }
      if(action==='chat.send'||action==='terminal.create')fail('invalidOperation')
      return api.command(request)
    }}
  })
  const mode=value=>app.eval(value=>{window.toolTest.mode=value},value)
  const snapshot=()=>app.eval(()=>window.toolTest)
  for(const state of ['interrupted','unfinished','denied']){
    await enter(toggle(state))
    await snap(state,row(state))
    await enter(toggle(state))
  }
  await enter(toggle('failed'))
  await snap('failed',failed)
  const height=(await bounds(app,row('failed'))).height
  const preview=()=>wait(s=>document.querySelector(s)?.innerText.includes('report.txt · EACCES'),failed)
  await preview()
  await enter(read)
  await snap('output',output+'[data-cause=outputNotFound]')
  await preview()
  assert.equal((await bounds(app,row('failed'))).height,height)
  await diagnostics(output,'chat.output')
  const {reads}=await snapshot()
  assert.equal(reads.length,1)
  for(const secret of [reads[0].id,reads[0].conversation,path,'report.txt','END-407'])assert.ok(!messages.details.includes(secret))
  await app.resize([500,480])
  await snap('compact',output)
  await app.resize([1100,720])
  await mode('invalid')
  await enter(output+' button:enabled')
  await snap('invalid',output+'[data-cause=invalidResponse]')
  await preview()
  assert.equal((await bounds(app,row('failed'))).height,height)
  await gone(full)
  await mode('normal')
  await enter(output+' button:enabled')
  await gone(output)
  await wait(s=>document.querySelector(s)?.textContent.includes('END-407'),full)
  await snap('recovered',full)
  await enter(toggle('failed'))
  await enter(toggle('failed'))
  await mode('cut')
  await enter(read)
  await snap('cut',full+'[data-cut=true]')
  const all=await snapshot()
  assert.equal(all.reads.length,4)
  assert.ok(all.reads.every(item=>item.inspect===true&&item.id===reads[0].id&&item.conversation===reads[0].conversation))
  await enter(toggle('failed'))
  await mode('worker')
  await enter(toggle('completed'))
  await snap('diff',compare)
  assert.equal((await snapshot()).workers,1)
  await mode('normal')
  await enter(compare+' button:enabled')
  await gone(compare)
  await visible('.diff-card .patch-line.added')
  await snap('position','.diff-card')
  assert.ok(messages.position.includes('total'))
  await gone('.diff-card [data-number]')
  await enter(toggle('completed'))
  await mode('link')
  await enter(failed+' .tool-path')
  await snap('link','.recovery-list .chat-link-issue')
  await mode('normal')
  await enter('.recovery-list .chat-link-issue [data-link-retry]')
  await wait(()=>document.querySelector('.code-editor .view-line')?.innerText.replaceAll('\u00a0',' ')==='Milestone 407')
  await snap('opened','.file-bar')
  assert.equal((await snapshot()).links,2)
  await enter('[data-tab-key*="session"] [role=tab]')
  await visible(failed)
  await app.restart()
  await app.resize([1100,720])
  await expand()
  await enter(toggle('failed'))
  await enter(read)
  await wait(s=>document.querySelector(s)?.textContent.includes('END-407'),full)
  await snap('reopened',full)
  assert.equal(messages.reopened,messages.recovered)
})

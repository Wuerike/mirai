import {unobstructed} from '../review/recovery.mjs'
import assert from 'node:assert/strict'
import {writeFile,mkdir,realpath,unlink} from 'node:fs/promises'
import {join} from 'node:path'
import test from 'node:test'
import {setTimeout as delay} from 'node:timers/promises'
import {command} from '@mirai/contracts'
import {buildFixtures,desktop} from '../review/harness.mjs'

const output=process.env.MIRAI_TAB_CAPTURES
const issue=operation=>'.block-issue[data-operation="'+operation+'"]'
const languages=issue('terminal.languages'),diagram=issue('markdown.diagram')
const create=issue('terminal.create'),copy=issue('clipboard.writeText')
const block='.code-block:has([data-review-command])'
const execute=block+' [data-execute-command]:enabled'
const review=block+' [data-review-command]:enabled'
const session='[data-tab-key*="session"] [role=tab]'
const unknown=create+'[data-outcome=unknown]'
const program="printf 'Mirai-61\\n'"
const panel='dialog:has(> .dialog-body > .tab-diagnostics)'
await buildFixtures()
for(const locale of ['pt-BR','en-US'])test(`Rich content recovery · ${locale}`,async t=>{
  const app=await desktop(t,'picker-rich',{locale,visible:true})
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
    assert.ok(result.fits,code+JSON.stringify(await app.eval(s=>{const el=document.querySelector(s);return [el.getBoundingClientRect().toJSON(),el.clientWidth,el.scrollWidth]},selector)))
    assert.doesNotMatch(await app.eval(()=>document.body.innerText),/SECRET|private-folder|Falha de detecção no ensaio/)
    messages[code]=result.text
    await unobstructed(app,code)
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
  const {path}=await call('workspace.verifyAccess')
  assert.ok((await realpath(path)).startsWith(join(await realpath(app.dir),'activities')+'/'))
  await writeFile(join(path,'report.txt'),'Milestone 407',{flag:'wx'})
  const marker=join(app.dir,'fail-terminal-languages')
  await writeFile(marker,'')
  await app.reload()
  await visible(languages)
  await visible(diagram)
  await visible('.mermaid-diagram svg')
  await gone('.turn-end')
  await snap('diagram',diagram)
  await enter(diagram+' button:enabled')
  await delay(400)
  await visible(diagram)
  await enter('.mermaid-block > button')
  const source=await snap('source','.mermaid-block pre')
  assert.ok(source.includes('A --> B'))
  await enter('.mermaid-block > button')
  await visible('.mermaid-diagram svg')
  await snap('languages',languages)
  await gone(execute)
  await unlink(marker)
  await enter(languages+' button:enabled')
  await gone(languages)
  await visible(review)
  await app.eval(program=>{
    const api=window.mirai
    const state={mode:'copy',calls:[],checks:[],receipts:[],ids:[],links:0,writes:0}
    window.richTest=state
    const fail=code=>{throw Object.assign(Error('SECRET /private-folder/'),{code})}
    const writeText=navigator.clipboard.writeText.bind(navigator.clipboard)
    navigator.clipboard.writeText=async text=>{
      if(state.mode==='copy')throw new DOMException('SECRET','NotAllowedError')
      return writeText(text)
    }
    window.mirai={...api,command:async request=>{
      const {action,payload,operationId}=request
      if(action==='files.resolveLink'){
        state.links++
        if(state.mode==='link')fail('EACCES')
      }
      if(action==='terminal.create'){
        state.calls.push({operationId,intent:payload.intent})
        if(payload.command!==program||state.mode!==payload.intent||state.calls.length>3)fail('invalidIntent')
        const result=await api.command(request)
        state.ids.push(result.id)
        state.mode='offline'
        fail('serviceDisconnected')
      }
      if(action==='tabs.created'){
        state.checks.push(payload.operationId)
        if(state.mode==='offline')fail('serviceDisconnected')
      }
      if(action==='terminal.status'&&payload.operationId){
        const result=await api.command(request)
        state.receipts.push({id:payload.id,operationId:payload.operationId,...result})
        return result
      }
      if(action==='terminal.submitReview'||action==='terminal.write'){
        state.writes++
        fail('invalidIntent')
      }
      return api.command(request)
    }}
  },program)
  const mode=value=>app.eval(value=>{window.richTest.mode=value},value)
  const snapshot=()=>app.eval(()=>window.richTest)
  const clipboard=await app.clipboardText()
  await enter(block+' [data-copy-code]')
  await snap('copy',copy)
  assert.equal(await app.clipboardText(),clipboard)
  await mode('normal')
  await enter(copy+' button:enabled')
  await gone(copy)
  await snap('copied',block)
  assert.equal(await app.clipboardText(),program)
  await enter(execute)
  await snap('denied',create+'[data-outcome=unchanged]')
  await diagnostics(create,'terminal.create')
  assert.doesNotMatch(messages.details,/Mirai-61|printf|report\.txt/)
  await app.resize([500,480])
  await snap('compact',create)
  await app.resize([1100,720])
  await enter(create+' button:enabled')
  await gone(create)
  assert.equal((await snapshot()).calls.length,1)
  assert.equal((await call('terminal.list')).terminals.length,0)
  for(const intent of ['review','execute']){
    await mode(intent)
    await enter(intent==='review'?review:execute)
    await snap(intent==='review'?'unknown':'execute',unknown)
    const before=await snapshot()
    const {operationId}=before.calls.at(-1)
    assert.equal(before.checks.at(-1),operationId)
    await mode('normal')
    await enter(unknown+' button:enabled')
    if(intent==='review'){
      await wait(value=>document.querySelector('.terminal-review textarea')?.value===value,program)
      await snap('review','.terminal-review')
    }else{
      const rows='.terminal-host .xterm-rows > div'
      await wait(s=>Array.from(document.querySelectorAll(s)).some(row=>row.textContent.trim()==='Mirai-61'),rows)
      await snap('executed','.terminal-host')
    }
    const after=await snapshot()
    assert.deepEqual(after.calls,before.calls)
    assert.equal(after.checks.at(-1),operationId)
    const receipt=after.receipts.find(r=>r.operationId===operationId)
    assert.equal(receipt.id,after.ids.at(-1))
    assert.equal(intent==='review'?receipt.reviewPending:receipt.accepted,true)
    await enter(session)
    await visible(review)
    await gone(create)
  }
  const done=await snapshot()
  assert.equal(done.writes,0)
  assert.deepEqual(done.calls.map(c=>c.intent),['execute','review','execute'])
  assert.equal(new Set(done.ids).size,2)
  assert.equal((await call('terminal.list')).terminals.length,2)
  await mode('link')
  await enter('.chat-markdown a')
  await snap('link','.chat-link-issue')
  await mode('normal')
  await enter('.chat-link-issue [data-link-retry]')
  await wait(()=>document.querySelector('.code-editor .view-line')?.innerText.replaceAll('\u00a0',' ')==='Milestone 407')
  await snap('opened','.file-bar')
  assert.equal((await snapshot()).links,2)
  await enter(session)
  await visible(diagram)
  await app.restart()
  await app.resize([1100,720])
  await visible(diagram)
  await visible(review)
  await gone('.turn-end')
  await snap('reopened',block)
  assert.deepEqual((await call("terminal.list")).terminals.map(t=>t.id).sort(),[...done.ids].sort())
})

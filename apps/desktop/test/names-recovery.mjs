import assert from 'node:assert/strict'
import {writeFile,mkdir,readFile,stat,realpath} from 'node:fs/promises'
import {join} from 'node:path'
import test from 'node:test'
import {setTimeout as delay} from 'node:timers/promises'
import {command} from '@mirai/contracts'
import {buildFixtures,desktop} from '../review/harness.mjs'

const output=process.env.MIRAI_TAB_CAPTURES
const area='[data-root=""] '
const issue=action=>'.recovery-list .tree-name-issue[data-operation="files.'+action+'"]'
const create=issue('create'),folder=issue('mkdir'),rename=issue('rename')
const field=area+'.tree-input input'
const fileButton=area+'.tree-head-tools button:first-of-type'
const folderButton=area+'.tree-head-tools button:nth-of-type(2)'
const tree=area+'[role=tree]'
const panel='dialog:has(> .dialog-body > .tab-diagnostics)'
await buildFixtures()
for(const locale of ['pt-BR','en-US'])test(`Recover file and folder names · ${locale}`,async t=>{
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
    assert.doesNotMatch(await app.eval(()=>document.body.innerText),/SECRET|private-folder/)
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
  const call=(action,payload={},target=app.scope)=>app.eval(request=>window.mirai.command(request),command(action,target,payload))
  await visible('.workspace-tab')
  await call('workspace.rename',{title:pt?'Portal de clientes':'Customer portal'})
  async function showPanel(){
    await visible('#workspace-explorer')
    if(await app.eval(()=>document.querySelector('#workspace-explorer').hidden))await enter('[data-explorer-toggle]')
    await visible('#workspace-explorer:not([hidden]) .right-sidebar')
  }
  const {path}=await call('workspace.verifyAccess')
  assert.ok((await realpath(path)).startsWith(join(await realpath(app.dir),'activities')+'/'))
  const dir=pt?'Notas':'Notes'
  const row=name=>wait((s,n)=>Array.from(document.querySelectorAll(s+' .tree-name')).some(el=>el.textContent===n),tree,name)
  const occupied='guide.txt',created='draft.txt',changed='report.txt'
  const draft=pt?'Texto revisado':'Revised text'
  await writeFile(join(path,occupied),'SECRET',{flag:'wx'})
  await showPanel()
  await row(occupied)
  await app.eval(()=>{
    const api=window.mirai
    const state={mode:'normal',writes:[],checks:[]}
    window.namesTest=state
    const fail=code=>{throw Object.assign(Error('SECRET /private-folder/'),{code})}
    window.mirai={...api,command:async request=>{
      if(['files.create','files.mkdir','files.rename'].includes(request.action)){
        state.writes.push({action:request.action,payload:request.payload,operationId:request.operationId})
        const result=await api.command(request)
        if(request.action==='files.rename'&&state.mode==='lose'){
          state.mode='offline'
          fail('serviceDisconnected')
        }
        return result
      }
      if(request.action==='files.nameStatus'){
        state.checks.push(request.payload)
        if(state.mode==='offline')fail('serviceDisconnected')
      }
      return api.command(request)
    }}
  })
  const mode=value=>app.eval(value=>{window.namesTest.mode=value},value)
  const snapshot=()=>app.eval(()=>window.namesTest)
  const value=()=>app.eval(s=>document.querySelector(s).value,field)
  const original=async()=>assert.equal(await readFile(join(path,occupied),'utf8'),'SECRET')
  async function submit(name){
    await visible(field)
    await app.eval(s=>document.querySelector(s).focus(),field)
    await app.selectAll()
    await app.type(name)
    assert.equal(await value(),name)
    await app.key('Enter')
  }
  async function edit(){
    await showPanel()
    await row(created)
    await app.eval(s=>document.querySelector(s).focus(),tree)
    await app.chord('Home')
    await app.chord('ArrowDown')
    await app.chord('F2')
    await visible(field+':focus')
    assert.equal(await value(),created)
  }
  await enter(folderButton)
  await visible(field+':focus')
  await submit('worktrees')
  await snap('reserved',folder)
  assert.equal(await value(),'worktrees')
  assert.equal((await snapshot()).writes.length,0)
  await submit(occupied)
  await snap('folder',folder+'[data-outcome=unchanged]')
  assert.equal(await value(),occupied)
  await original()
  await submit(dir)
  await gone(field)
  await row(dir)
  assert.ok((await stat(join(path,dir))).isDirectory())
  await enter(fileButton)
  await visible(field+':focus')
  await submit('a/b')
  await snap('invalid',create)
  assert.equal((await snapshot()).writes.filter(w=>w.action==='files.create').length,0)
  await submit(occupied)
  await snap('taken',create+'[data-outcome=unchanged]')
  assert.equal(await value(),occupied)
  await original()
  await diagnostics(create,'files.create')
  await app.resize([500,480])
  await showPanel()
  await snap('compact',create)
  await app.resize([1100,720])
  await showPanel()
  await enter(create+' button:enabled')
  await visible(field+':focus')
  assert.equal(await value(),occupied)
  assert.equal((await snapshot()).writes.filter(w=>w.action==='files.create').length,1)
  await submit(created)
  await gone(field)
  await visible('[data-tab-key*="draft.txt"][data-selected=true]')
  await visible('.code-editor .view-line')
  await showPanel()
  await row(created)
  await snap('created',tree)
  async function focusEditor(){
    if(await app.eval(()=>document.querySelector('.shell[data-explorer-collapsed=true].with-explorer')!==null))
      await enter('[data-explorer-toggle]')
    for(let attempt=0;attempt<5;attempt++){
      const point=await app.eval(()=>{
        const r=document.querySelector('.code-editor .view-line').getBoundingClientRect()
        return [r.left+10,r.top+8]
      })
      await app.clickAt(...point)
      await delay(100)
      if(await app.eval(()=>!!document.activeElement.closest('.code-editor')))return
    }
    assert.fail('Editor did not receive focus')
  }
  await focusEditor()
  await app.type(draft)
  await visible('[data-tab-key*="draft.txt"][data-dirty=true]')
  for(let i=0;i<100&&(await call('draft.read',{path:created})).content!==draft;i++)await delay(75)
  assert.equal((await call('draft.read',{path:created})).content,draft)
  await edit()
  await submit(changed)
  await snap('dirty',rename)
  assert.equal((await call('draft.read',{path:created})).content,draft)
  await assert.rejects(stat(join(path,changed)),{code:'ENOENT'})
  await app.eval(s=>document.querySelector(s).focus(),field)
  await app.key('Escape')
  await gone(field)
  await focusEditor()
  await app.chord('Mod+S')
  await gone('[data-tab-key*="draft.txt"][data-dirty=true]')
  assert.equal(await readFile(join(path,created),'utf8'),draft)
  await showPanel()
  await delay(1500)
  await edit()
  await submit(occupied)
  await snap('rename',rename+'[data-outcome=unchanged]')
  assert.ok((await app.eval(s=>document.querySelector(s).ariaLabel,field)).includes(created))
  assert.equal(await value(),occupied)
  await original()
  assert.equal(await readFile(join(path,created),'utf8'),draft)
  await mode('lose')
  await submit(changed)
  const pending=rename+'[data-outcome=unknown]'
  await visible(pending)
  await delay(1250)
  await snap('uncertain',pending)
  await visible(field+':read-only')
  assert.equal(await value(),changed)
  const prior=await snapshot()
  assert.equal(prior.mode,'offline')
  assert.equal(prior.checks.at(-1).operationId,prior.writes.at(-1).operationId)
  await enter(pending+' button:enabled')
  await wait(n=>window.namesTest.checks.length>n,prior.checks.length)
  await visible(pending)
  await mode('normal')
  await enter(pending+' button:enabled')
  await gone(field)
  await visible('[data-tab-key*="report.txt"][data-selected=true]')
  await gone('[data-tab-key*="draft.txt"]')
  await showPanel()
  await row(changed)
  await snap('renamed',tree)
  assert.deepEqual((await snapshot()).writes,prior.writes)
  assert.equal(await readFile(join(path,changed),'utf8'),draft)
  await original()
  await app.restart()
  await app.resize([1100,720])
  await visible('[data-tab-key*="report.txt"]')
  await showPanel()
  await row(changed)
  await row(dir)
  await snap('reopened',tree)
  await gone('.tree-name-issue')
  await original()
  await assert.rejects(stat(join(path,created)),{code:'ENOENT'})
  assert.equal(await readFile(join(path,changed),'utf8'),draft)
})

import assert from 'node:assert/strict'
import {writeFile,mkdir,readFile,stat,realpath} from 'node:fs/promises'
import {join} from 'node:path'
import test from 'node:test'
import {setTimeout as delay} from 'node:timers/promises'
import {command} from '@mirai/contracts'
import {buildFixtures,desktop} from '../review/harness.mjs'

const output=process.env.MIRAI_TAB_CAPTURES
const area='[data-root=""] '
const undo='.transfer-issue[data-operation="tree.undo"]'
const preview='.trash-issue[data-operation="files.trashPreview"]'
const issue='.trash-issue[data-operation="files.trash"]'
const dialog='dialog:has(.trash-confirm)'
const confirm=dialog+' .dialog-actions button.danger:enabled'
const fileButton=area+'.tree-head-tools button:first-of-type'
const field=area+'.tree-input input'
const folderButton=area+'.tree-head-tools button:nth-of-type(2)'
const tree=area+'[role=tree]'
const panel='dialog:has(> .dialog-body > .tab-diagnostics)'
await buildFixtures()
for(const locale of ['pt-BR','en-US'])test(`Recover trash and tree history · ${locale}`,async t=>{
  const app=await desktop(t,'trash-fixture',{locale,visible:true})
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
  const source='draft.txt',copy='draft copy.txt'
  const bin=join(app.dir,'simulated-trash')
  assert.equal(await realpath(bin),bin)
  const phase=state=>writeFile(join(app.dir,'trash-mode'),state)
  await phase('refuse')
  const pair=['alpha.txt','beta.txt']
  for(const name of pair)await writeFile(join(path,name),name,{flag:'wx'})
  await showPanel()
  for(const name of pair)await row(name)
  await app.eval(()=>{
    const api=window.mirai
    const state={mode:'preview',writes:[],checks:[]}
    window.trashTest=state
    const fail=code=>{throw Object.assign(Error('SECRET /private-folder/'),{code})}
    window.mirai={...api,command:async request=>{
      const {action,payload,operationId}=request
      if(action==='files.trashPreview'&&state.mode==='preview')fail('EACCES')
      if(action==='files.trash'){
        state.writes.push({operationId,paths:payload.paths})
        const result=await api.command(request)
        if(state.mode==='lose'){
          state.mode='offline'
          fail('serviceDisconnected')
        }
        return result
      }
      if(action==='files.trashStatus'){
        state.checks.push(payload)
        if(state.mode==='offline')fail('serviceDisconnected')
      }
      return api.command(request)
    }}
  })
  const mode=value=>app.eval(value=>{window.trashTest.mode=value},value)
  const snapshot=()=>app.eval(()=>window.trashTest)
  const absent=file=>assert.rejects(stat(file),{code:'ENOENT'})
  const focus=()=>app.eval(s=>document.querySelector(s).focus(),tree)
  async function select(name){
    await showPanel()
    await row(name)
    await focus()
    const index=await app.eval((s,name)=>Array.from(document.querySelectorAll(s+' [role=treeitem]'))
      .findIndex(el=>el.ariaLevel==='1'&&el.querySelector('.tree-name')?.textContent===name),tree,name)
    assert.ok(index>=0,name)
    await app.chord('Home')
    for(let i=0;i<index;i++)await app.chord('ArrowDown')
    await wait((s,name)=>document.querySelector(s+' [aria-level="1"][aria-selected=true] .tree-name')?.textContent===name,tree,name)
  }
  async function review(selector){
    const {writes}=await snapshot()
    await enter(selector+' button:enabled')
    await gone(selector)
    await visible(tree+":focus")
    assert.deepEqual((await snapshot()).writes,writes)
  }
  async function duplicateFile(){
    await select(source)
    await app.chord('Shift+F10')
    await visible('.context-menu:popover-open button:focus')
    await enter('.context-menu:popover-open .menu-group:nth-of-type(3) button:nth-of-type(2)')
  }
  async function ask(){
    await select(pair[0])
    await app.chord('Mod+A')
    await wait(s=>document.querySelectorAll(s+' [aria-selected=true]').length===2,tree)
    await app.chord('Delete')
  }
  async function checkFiles(count){
    for(const [index,name] of pair.entries()){
      const sent=index<count
      assert.equal(await readFile(join(sent?bin:path,name),'utf8'),name)
      await absent(join(sent?path:bin,name))
    }
  }
  await ask()
  await snap('preview',preview)
  await gone(confirm)
  await mode('normal')
  await enter(preview+' button:enabled')
  await visible(confirm)
  await snap('confirm',dialog)
  await app.key('Escape')
  await gone(dialog)
  await checkFiles(0)
  assert.equal((await snapshot()).writes.length,0)
  await ask()
  await enter(confirm)
  await snap('refused',issue+'[data-outcome=unchanged]')
  await gone(confirm)
  await checkFiles(0)
  await diagnostics(issue,'files.trash')
  await app.resize([500,480])
  await snap('compact',issue)
  await app.resize([1100,720])
  await phase('partial')
  await enter(issue+' button:enabled')
  await visible(confirm)
  assert.equal((await snapshot()).writes.length,1)
  await enter(confirm)
  await snap('partial',issue+'[data-outcome=changed]')
  await gone(confirm)
  await checkFiles(1)
  await phase('finish')
  await enter(issue+' button:enabled')
  await visible(confirm)
  assert.equal((await snapshot()).writes.length,2)
  await mode('lose')
  await enter(confirm)
  const unknown=issue+'[data-outcome=unknown]'
  await snap('uncertain',unknown)
  await checkFiles(2)
  const prior=await snapshot()
  assert.deepEqual(prior.writes.map(w=>w.paths),[pair,pair,[pair[1]]])
  assert.equal(prior.checks.at(-1).operationId,prior.writes.at(-1).operationId)
  await app.key('Escape')
  await gone(dialog)
  await showPanel()
  await snap('hidden','.right-sidebar .recovery-list '+unknown)
  await enter(unknown+' button:enabled')
  await wait(n=>window.trashTest.checks.length>n,prior.checks.length)
  await mode('normal')
  await enter(unknown+' button:enabled')
  await gone(unknown)
  await snap('trashed',area+'.tree-empty')
  assert.deepEqual((await snapshot()).writes,prior.writes)
  await checkFiles(2)
  await phase('refuse')
  async function preserve(code,name,file,content){
    await writeFile(file,content)
    await select(name)
    await app.chord('Mod+Z')
    await snap(code,undo+'[data-outcome=changed]')
    await review(undo)
    assert.equal(await readFile(file,'utf8'),content)
    assert.deepEqual((await snapshot()).writes,prior.writes)
  }
  await enter(folderButton)
  await visible(field+':focus')
  await app.type(dir)
  await app.key('Enter')
  await gone(field)
  await row(dir)
  const note=join(path,dir,'note.txt')
  await preserve('folder',dir,note,'preserved')
  await enter(fileButton)
  await visible(field+':focus')
  await app.type(source)
  await app.key('Enter')
  await gone(field)
  await visible('[data-tab-key*="draft.txt"][data-selected=true]')
  await visible('.code-editor .monaco-editor')
  await showPanel()
  await row(source)
  await preserve('file',source,join(path,source),'edited')
  await duplicateFile()
  await row(copy)
  await preserve('copy',copy,join(path,copy),'updated')
  await app.restart()
  await app.resize([1100,720])
  await showPanel()
  for(const name of [dir,source,copy])await row(name)
  await snap('reopened',tree)
  await gone('.trash-issue')
  await checkFiles(2)
  assert.equal(await readFile(note,'utf8'),'preserved')
  assert.equal(await readFile(join(path,source),'utf8'),'edited')
  assert.equal(await readFile(join(path,copy),'utf8'),'updated')
})

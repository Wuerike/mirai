import assert from 'node:assert/strict'
import {writeFile,mkdir,readFile,stat,realpath} from 'node:fs/promises'
import {join} from 'node:path'
import test from 'node:test'
import {setTimeout as delay} from 'node:timers/promises'
import {command} from '@mirai/contracts'
import {buildFixtures,desktop} from '../review/harness.mjs'

const output=process.env.MIRAI_TAB_CAPTURES
const area='[data-root=""] '
const issue=action=>'.transfer-issue[data-operation="'+action+'"]'
const clipboard=issue('mirai:clipboardFiles'),copy=issue('files.copy')
const duplicate=issue('files.duplicate'),move=issue('files.move'),undo=issue('tree.undo')
const field=area+'.tree-input input'
const folderButton=area+'.tree-head-tools button:nth-of-type(2)'
const tree=area+'[role=tree]'
const panel='dialog:has(> .dialog-body > .tab-diagnostics)'
await buildFixtures()
for(const locale of ['pt-BR','en-US'])test(`Recover file transfers · ${locale}`,async t=>{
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
  const archive=pt?'Arquivo':'Archive'
  const source='draft.txt',copyName='draft copy.txt'
  const kept=join(path,archive,source),from=join(path,source),to=join(path,dir,source)
  const external=[join(app.dir,'guide.txt'),join(app.dir,'report.txt')]
  await mkdir(join(path,archive))
  await writeFile(kept,'preserved')
  await writeFile(from,'original')
  await writeFile(external[0],'guide')
  await writeFile(external[1],'report')
  await showPanel()
  await row(source)
  await app.eval((own,external)=>{
    const api=window.mirai
    const state={mode:'normal',writes:[],checks:[],trash:0}
    window.transferTest=state
    const fail=code=>{throw Object.assign(Error('SECRET /private-folder/'),{code})}
    window.mirai={...api,clipboardFiles:async()=>{
      if(state.mode==='clipboard')fail('EACCES')
      if(state.mode==='own')return [own]
      if(state.mode==='partial')return external
      return []
    },command:async request=>{
      const {action,payload,operationId}=request
      if(action==='files.trash'){
        state.trash++
        fail('EACCES')
      }
      if(['files.copy','files.move','files.duplicate'].includes(action)){
        state.writes.push({action,payload,operationId})
        if(action==='files.duplicate'&&state.mode==='deny')fail('EACCES')
        if(action==='files.copy'&&state.mode==='partial'){
          const result=await api.command({...request,payload:{...payload,sources:payload.sources.slice(0,1)}})
          return {...result,error:'SECRET',issue:{code:'treeStorageFull',args:[]}}
        }
        const result=await api.command(request)
        if(action==='files.move'&&state.mode==='lose'){
          state.mode='offline'
          fail('serviceDisconnected')
        }
        return result
      }
      if(action==='files.transferStatus'){
        state.checks.push(payload)
        if(state.mode==='offline')fail('serviceDisconnected')
      }
      return api.command(request)
    }}
  },join(path,dir),external)
  const mode=value=>app.eval(value=>{window.transferTest.mode=value},value)
  const snapshot=()=>app.eval(()=>window.transferTest)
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
  async function cutTo(name){
    await select(source)
    await app.chord('Mod+X')
    await visible(tree+' .tree-row.cut')
    await select(name)
    await app.chord('Mod+V')
  }
  await enter(folderButton)
  await visible(field+':focus')
  await app.type(dir)
  await app.key('Enter')
  await gone(field)
  await row(dir)
  const note=join(path,dir,'note.txt')
  await writeFile(note,'preserved')
  await select(dir)
  await app.chord('Mod+Z')
  await snap('history',undo+'[data-outcome=changed]')
  assert.equal((await snapshot()).trash,0)
  await review(undo)
  assert.equal(await readFile(note,'utf8'),'preserved')
  await mode('clipboard')
  await select(dir)
  await app.chord('Mod+V')
  await snap('clipboard',clipboard)
  await mode('normal')
  await review(clipboard)
  assert.equal((await snapshot()).writes.length,0)
  await mode('own')
  await select(dir)
  await app.chord('Mod+V')
  await snap('copy',copy)
  await diagnostics(copy,'files.copy')
  await app.resize([500,480])
  await showPanel()
  await snap('compact',copy)
  await app.resize([1100,720])
  await showPanel()
  await review(copy)
  await absent(join(path,dir,dir))
  await mode('deny')
  await duplicateFile()
  await snap('duplicate',duplicate)
  await review(duplicate)
  await absent(join(path,copyName))
  await mode('normal')
  await duplicateFile()
  await row(copyName)
  assert.equal(await readFile(join(path,copyName),'utf8'),'original')
  await mode('partial')
  await select(dir)
  await app.chord('Mod+V')
  await snap('partial',copy)
  await review(copy)
  await row('guide.txt')
  assert.equal(await readFile(join(path,dir,'guide.txt'),'utf8'),'guide')
  await absent(join(path,dir,'report.txt'))
  await mode('normal')
  await cutTo(archive)
  await snap('move',move)
  await review(move)
  assert.equal(await readFile(kept,'utf8'),'preserved')
  assert.equal(await readFile(from,'utf8'),'original')
  await focus()
  await app.key('Escape')
  await mode('lose')
  await cutTo(dir)
  const pending=move+'[data-outcome=unknown]'
  await snap('uncertain',pending)
  const prior=await snapshot()
  assert.equal(prior.mode,'offline')
  assert.equal(prior.checks.at(-1).operationId,prior.writes.at(-1).operationId)
  await absent(from)
  assert.equal(await readFile(to,'utf8'),'original')
  await enter(pending+' button:enabled')
  await wait(n=>window.transferTest.checks.length>n,prior.checks.length)
  await mode('normal')
  await enter(pending+' button:enabled')
  await gone(move)
  await row(source)
  await snap('transferred',tree)
  assert.deepEqual((await snapshot()).writes,prior.writes)
  await focus()
  await app.chord('Mod+Z')
  await wait(s=>Array.from(document.querySelectorAll(s+' [aria-level="1"] .tree-name')).some(el=>el.textContent==='draft.txt'),tree)
  assert.equal(await readFile(from,'utf8'),'original')
  await absent(to)
  await focus()
  await app.chord('Mod+Shift+Z')
  await wait(s=>!Array.from(document.querySelectorAll(s+' [aria-level="1"] .tree-name')).some(el=>el.textContent==='draft.txt'),tree)
  await absent(from)
  assert.equal(await readFile(to,'utf8'),'original')
  assert.equal((await snapshot()).trash,0)
  await app.restart()
  await app.resize([1100,720])
  await showPanel()
  await row(source)
  await snap('reopened',tree)
  await gone('.transfer-issue')
  assert.equal(await readFile(kept,'utf8'),'preserved')
  assert.equal(await readFile(note,'utf8'),'preserved')
  assert.equal(await readFile(to,'utf8'),'original')
  assert.equal(await readFile(join(path,copyName),'utf8'),'original')
  assert.equal(await readFile(external[1],'utf8'),'report')
  await absent(from)
})

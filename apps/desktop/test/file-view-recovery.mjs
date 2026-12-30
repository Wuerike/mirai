import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {writeFile,mkdir,readFile,realpath,rename} from 'node:fs/promises'
import {join} from 'node:path'
import test from 'node:test'
import {setTimeout as delay} from 'node:timers/promises'
import {command} from '@mirai/contracts'
import {buildFixtures,desktop} from '../review/harness.mjs'

const output=process.env.MIRAI_TAB_CAPTURES
const area='[data-root=""] '
const issue=op=>'.file-issue[data-operation="'+op+'"]'
const hold=issue('files.hold'),read=issue('draft.read'),reveal=issue('files.reveal')
const missing='.file-issue[data-state=missing]'
const release=':is(.release-issue,.file-issue[data-operation="files.release"]):not(.release-issue:has(.file-issue))'
const editor='.code-editor .view-line'
const unsupported='.file-no-preview'
const tab=name=>'[data-tab-key*="'+name+'"]'
const panel='dialog:has(> .dialog-body > .tab-diagnostics)'
await buildFixtures()
for(const locale of ['pt-BR','en-US'])test(`File view recovery · ${locale}`,async t=>{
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
  const name=pt?'guia':'guide'
  const local=name+'.txt'
  const note=join(path,local)
  await writeFile(note,'fixture')
  await showPanel()
  const repo=join(app.dir,pt?'relatorios':'reports')
  const git=(...args)=>execFileSync('git',['-C',repo,...args])
  execFileSync('git',['init','-q','-b','main',repo])
  const tracked=name+'-api.txt'
  await writeFile(join(repo,tracked),'fixture')
  git('add',tracked)
  git('-c','user.name=Fixture','-c','user.email=fixture@example.invalid','-c','commit.gpgSign=false','commit','-q','-m','init')
  const {id}=await call('project.save',{path:repo,reference:'main'},{environmentId:app.scope.environmentId})
  await call('workspace.addProjects',{selection:[{projectId:id,reference:'main'}]})
  const project='[data-root="'+id+'"]'
  await visible(project+' .tree-head-tools')
  const [checkout]=(await call('workspace.projects')).projects
  assert.equal(checkout.state,'Pronta')
  assert.ok((await realpath(checkout.path)).startsWith(join(path,'worktrees')+'/'))
  await visible(project+' .tree-head-toggle[aria-expanded=false]')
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
  const binary='sample.bin'
  const bytes=Buffer.from([0,1,2,0,255])
  await writeFile(join(path,binary),bytes)
  const text=pt?'Versão revisada':'Revised text'
  await app.eval(()=>{
    const api=window.mirai
    const state={mode:'hold',leases:[],releases:[],checks:[],copies:[],reveals:[],saves:0}
    window.fileTest=state
    const fail=code=>{throw Object.assign(Error('SECRET /private-folder/'),{code})}
    window.mirai={...api,command:async request=>{
      const {action,payload}=request
      if(action==='github.pr')return {checks:[]}
      if(action==='files.hold'){
        state.leases.push(payload.editorId)
        if(state.mode==='hold')fail('checkoutUnavailableInThisActivity')
      }
      if(action==='files.release'){
        state.releases.push(payload.editorId)
        if(state.mode==='release')fail('serviceDisconnected')
      }
      if(action==='files.held'){
        const result=await api.command(request)
        state.checks.push({editorId:payload.editorId,held:result.held})
        return result
      }
      if(action==='draft.read'&&state.mode==='read')fail('EACCES')
      if(action==='files.create'&&state.mode==='copy'){
        state.copies.push(payload.path)
        await api.command(request)
        fail('serviceDisconnected')
      }
      if(action==='files.reveal'||action==='files.revealPath'){
        state.reveals.push(payload.path)
        if(state.mode==='reveal')fail('fileManagerUnavailableGio')
        return {}
      }
      if(action==='draft.save'){
        state.saves++
        if(state.mode==='lose'){
          await api.command(request)
          state.mode='read'
          fail('serviceDisconnected')
        }
      }
      return api.command(request)
    }}
  })
  const mode=value=>app.eval(value=>{window.fileTest.mode=value},value)
  const snapshot=()=>app.eval(()=>window.fileTest)
  async function open(root,name){
    await showPanel()
    const selector=root+' .tree-row .tree-name'
    await wait((s,n)=>Array.from(document.querySelectorAll(s)).some(el=>el.textContent===n),selector,name)
    await app.eval((s,n)=>Array.from(document.querySelectorAll(s)).find(el=>el.textContent===n).click(),selector,name)
    await visible(tab(name)+'[data-selected=true]')
    await delay(200)
    if(await app.eval(()=>!!document.querySelector('.shell[data-explorer-collapsed=true].with-explorer')))
      await enter('[data-explorer-toggle]')
  }
  await enter(project+' .tree-head-toggle')
  await open(project,tracked)
  await snap('hold',hold)
  await gone(editor)
  assert.ok((await snapshot()).checks.some(v=>v.held===false))
  await diagnostics(hold,'files.hold')
  await app.resize([500,480])
  await snap('compact',hold)
  await app.resize([1100,720])
  await mode('read')
  await enter(hold+' button:enabled')
  await snap('read',read)
  await gone(editor)
  await mode('normal')
  await enter(read+' button:enabled')
  await visible(editor)
  await snap('opened','.file-bar')
  const lease=(await snapshot()).leases.at(-1)
  await mode('release')
  await enter(tab(tracked)+' .tab-close')
  await gone(tab(tracked))
  await snap('release',release)
  assert.ok((await snapshot()).checks.some(v=>v.held===true&&v.editorId===lease))
  await mode('normal')
  await enter(release+' button:enabled')
  await gone(release)
  assert.equal((await snapshot()).releases.at(-1),lease)
  assert.equal(await readFile(join(checkout.path,tracked),'utf8'),'fixture')
  await open(area,local)
  await visible(editor)
  const moved=join(app.dir,'held-for-recovery.txt')
  await rename(note,moved)
  try{
    await snap('missing',missing)
    await gone(tab(local)+'[data-dirty=true]')
    assert.equal(await readFile(moved,'utf8'),'fixture')
  }finally{
    await rename(moved,note)
  }
  await gone(missing)
  await focusEditor()
  await app.selectAll()
  await app.type(text)
  await visible(tab(local)+'[data-dirty=true]')
  const draft=()=>call('draft.read',{path:local})
  for(let i=0;i<100&&(await draft()).content!==text;i++)await delay(75)
  assert.equal((await draft()).content,text)
  await rename(note,moved)
  try{
    await snap('dirty',missing)
    await visible(tab(local)+'[data-dirty=true]')
    await mode('copy')
    await enter('.draft-recovery button:enabled')
    const message=await snap('copy','.draft-recovery [role=status]')
    const {copies}=await snapshot()
    assert.equal(copies.length,1)
    assert.ok(message.includes(copies[0]))
    assert.equal(await readFile(join(path,copies[0]),'utf8'),text)
    assert.equal(await readFile(moved,'utf8'),'fixture')
  }finally{
    await rename(moved,note)
  }
  await mode('normal')
  await gone(missing)
  await visible(tab(local)+'[data-dirty=true]')
  await snap('restored','.file-status')
  assert.equal((await draft()).content,text)
  assert.equal(await readFile(note,'utf8'),'fixture')
  await mode('lose')
  await focusEditor()
  await app.chord('Mod+S')
  const pending=issue('draft.save')
  await snap('save',pending)
  assert.equal(await readFile(note,'utf8'),text)
  await mode('normal')
  await enter(pending+' button:enabled')
  await gone(pending)
  await gone(tab(local)+'[data-dirty=true]')
  assert.equal((await snapshot()).saves,1)
  assert.equal((await draft()).saved,text)
  await open(area,binary)
  await snap('binary',unsupported)
  await mode('reveal')
  await enter(unsupported+' button:enabled')
  await snap('reveal',reveal)
  await mode('normal')
  await enter(reveal+' button:enabled')
  await gone(reveal)
  assert.deepEqual((await snapshot()).reveals,[binary,binary])
  assert.deepEqual(await readFile(join(path,binary)),bytes)
  await enter(tab(local)+' [role=tab]')
  await visible(editor)
  await app.restart()
  await app.resize([1100,720])
  await visible(tab(local)+'[data-selected=true]')
  await visible(editor)
  await snap('reopened','.file-bar')
  await gone('.file-issue')
  assert.equal((await draft()).content,text)
  assert.equal(await readFile(note,'utf8'),text)
  assert.equal(await readFile(join(repo,tracked),'utf8'),'fixture')
})

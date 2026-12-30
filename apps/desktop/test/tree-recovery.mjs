import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {writeFile,mkdir,readFile,unlink,realpath} from 'node:fs/promises'
import {join} from 'node:path'
import test from 'node:test'
import {setTimeout as delay} from 'node:timers/promises'
import {command} from '@mirai/contracts'
import {buildFixtures,desktop} from '../review/harness.mjs'

const output=process.env.MIRAI_TAB_CAPTURES
const area='[data-root=""] '
const issue=operation=>'.tree-issue[data-operation="'+operation+'"]'
const root='.right-sidebar '+issue('files.list')+'[data-scope=root]'
const folder='.right-sidebar '+issue('files.list')+'[data-scope=folder]'
const watch='.right-sidebar '+issue('files.watch')
const draft='.right-sidebar '+issue('draft.read')
const deleted=issue('git.status')
const empty=area+'.tree-empty'
const tree=area+'[role=tree]'
const head=area+'.tree-head-toggle'
const panel='dialog:has(> .dialog-body > .tab-diagnostics)'
await buildFixtures()
for(const locale of ['pt-BR','en-US'])test(`Recover the file tree · ${locale}`,async t=>{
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
  await enter('[data-activity-manage]:enabled')
  await gone('#workspace-explorer')
  await app.eval(()=>{
    const api=window.mirai
    const state={mode:'root',trash:0,watchFailures:0,reads:[]}
    window.treeTest=state
    const fail=code=>{throw Object.assign(Error('SECRET /private-folder/'),{code})}
    window.mirai={...api,command:async request=>{
      const {action,target,payload}=request
      if(action==='files.trash'){
        state.trash++
        fail('EACCES')
      }
      if(action==='github.pr')return {checks:[]}
      if(action==='git.status'&&state.mode==='deleted'){
        state.mode='normal'
        fail('checkoutUnavailableInThisActivity')
      }
      if(!target.worktreeId){
        if(action==='files.list'&&!payload.recursive){
          state.reads.push(payload.path)
          if(!payload.path&&state.mode==='root')fail('EACCES')
          if(payload.path&&state.mode==='folder')fail('linkOutsideTheFileTree')
        }
        if(action==='files.watch'&&payload.dirs?.length&&state.mode==='watch'){
          state.watchFailures++
          fail('invalidWatcher')
        }
        if(action==='draft.read'&&state.mode==='trash')fail('EACCES')
      }
      return api.command(request)
    }}
  })
  const mode=value=>app.eval(value=>{window.treeTest.mode=value},value)
  await enter('.session-row .nav-session')
  await showPanel()
  await snap('root',root+'[data-stale=false]')
  await gone(empty)
  await diagnostics(root,'files.list')
  await app.resize([500,480])
  await showPanel()
  await snap('compact',root)
  await app.resize([1100,720])
  await showPanel()
  await mode('normal')
  await enter(root+' button:enabled')
  await snap('empty',empty)
  await visible(head+':focus')
  await gone(root)
  await mode('folder')
  await mkdir(join(path,dir))
  const note=join(path,dir,'draft.txt')
  await writeFile(note,'fixture')
  await row(dir)
  await app.eval(s=>document.querySelector(s).focus(),head)
  await app.chord('ArrowDown')
  await visible(tree+':focus')
  await app.chord('ArrowRight')
  const message=await snap('folder',folder)
  assert.ok(message.includes(dir))
  await mode('normal')
  await enter(folder+' button:enabled')
  await row('draft.txt')
  await visible(tree+':focus')
  await gone(folder)
  await mode('root')
  await writeFile(join(path,'guide.md'),'fixture')
  await snap('stale',root+'[data-stale=true]')
  await row('draft.txt')
  await gone(empty)
  await mode('normal')
  await enter(root+' button:enabled')
  await row('guide.md')
  await gone(root)
  await mode('watch')
  await snap('watch',watch)
  assert.ok(await app.eval(()=>window.treeTest.watchFailures>=2))
  await writeFile(join(path,'report.txt'),'fixture')
  await row('draft.txt')
  await mode('normal')
  await enter(watch+' button:enabled')
  await gone(watch)
  await row('report.txt')
  await snap('recovered',tree)
  await app.eval(s=>Array.from(document.querySelectorAll(s+' .tree-name')).find(el=>el.textContent==='draft.txt').click(),tree)
  await visible('[data-tab-key*="draft.txt"][data-selected=true]')
  await visible('.code-editor .monaco-editor')
  await showPanel()
  await row('draft.txt')
  await mode('trash')
  await app.eval(s=>document.querySelector(s).focus(),tree)
  await app.chord('Delete')
  await snap('trash',draft)
  await gone('dialog .danger')
  await mode('normal')
  await enter(draft+' button:enabled')
  await visible('dialog .danger:enabled')
  await app.key('Escape')
  await gone('dialog .danger')
  assert.equal(await app.eval(()=>window.treeTest.trash),0)
  assert.equal(await readFile(note,'utf8'),'fixture')
  const repo=join(app.dir,pt?'relatorios':'reports')
  const git=(...args)=>execFileSync('git',['-C',repo,...args])
  execFileSync('git',['init','-q','-b','main',repo])
  const tracked='old.md'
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
  await enter(project+' .tree-head-toggle')
  await visible(project+' .tree-name')
  await unlink(join(checkout.path,tracked))
  await wait(s=>document.querySelector(s+' .tree-git')?.textContent==='D',project)
  await app.eval(s=>{
    window.treeTest.mode='deleted'
    document.querySelector(s+' .tree-git').closest('[role=treeitem]').click()
  },project)
  await snap('deleted',deleted)
  await enter(deleted+' button:enabled')
  await gone(deleted)
  await showPanel()
  await visible('[data-tab-key*="old.md"][data-selected=true]')
  assert.equal(await readFile(join(repo,tracked),'utf8'),'fixture')
  await app.restart()
  await app.resize([1100,720])
  await showPanel()
  await row('draft.txt')
  await row('report.txt')
  await snap('reopened',tree)
  await gone('.tree-issue')
  assert.equal(await readFile(note,'utf8'),'fixture')
})

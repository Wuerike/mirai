import assert from 'node:assert/strict'
import {writeFile,mkdir,readFile,rename,stat,realpath,rmdir} from 'node:fs/promises'
import {join,dirname} from 'node:path'
import test from 'node:test'
import {setTimeout as delay} from 'node:timers/promises'
import {command} from '@mirai/contracts'
import {buildFixtures,desktop} from '../review/harness.mjs'

const output=process.env.MIRAI_TAB_CAPTURES
const start='.archive-panel [data-delete]:enabled'
const confirm='dialog .dialog-actions button.danger:enabled'
const issue='.deletion-issue'
const archived='.activity-rail button:nth-of-type(3):enabled'
const panel='dialog:has(> .dialog-body > .tab-diagnostics)'
await buildFixtures()
for(const locale of ['pt-BR','en-US'])test(`Verify permanent activity deletion · ${locale}`,async t=>{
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
  async function manage(){
    await visible('.nav-activity-link')
    await app.eval(()=>document.querySelector('.nav-activity-link').focus())
    await app.chord('Shift+F10')
    await visible('.context-menu:popover-open button:focus')
    await app.key('End')
    await app.key('Enter')
    await visible('.activity-management')
  }
  await visible('.workspace-tab')
  const {path:protectedPath}=await call('workspace.verifyAccess')
  const title=pt?'Ensaio de exclusão':'Deletion test'
  const {target,path}=await call('workspace.create',{title,selection:[],accessMode:'full-access'},{environmentId:app.scope.environmentId})
  assert.ok(target.workspaceId&&target.workspaceId!==app.scope.workspaceId)
  assert.equal(target.environmentId,app.scope.environmentId)
  const base=join(await realpath(app.dir),'activities')
  for(const dir of [path,protectedPath]){
    assert.equal(dirname(dir),base)
    assert.equal(await realpath(dir),dir)
  }
  assert.notEqual(path,protectedPath)
  const kept=join(protectedPath,'keep.txt'),note=join(path,'note.txt')
  await writeFile(kept,'SECRET',{flag:'wx'})
  await writeFile(note,'fixture',{flag:'wx'})
  const {token}=await call('archive.preview',{},target)
  await call('memory.dismiss',{days:30,token,expectedState:'none',expectedMemoryId:null},target)
  const {generation}=await call('archive.state',{},target)
  assert.ok(generation)
  await app.eval((target,generation)=>{
    const api=window.mirai
    const state={mode:'identity',sent:0,checks:0,invalid:false,cleanup:0,deleted:false}
    window.deletionTest=state
    const fail=code=>{throw Object.assign(Error('SECRET /private-folder/'),{code})}
    window.mirai={...api,command:async request=>{
      if(request.action==='cleanup.confirm'){
        state.cleanup++
        fail('EACCES')
      }
      if(request.action==='workspace.delete'||request.action==='workspace.deletionStatus'){
        if(request.target.workspaceId!==target.workspaceId||request.target.environmentId!==target.environmentId||
          request.payload.generation!==generation){
          state.invalid=true
          fail('archiveStateChanged')
        }
        if(request.action==='workspace.deletionStatus'){
          state.checks++
          if(state.mode==='changed')return {status:'changed'}
          if(state.mode==='offline')fail('EACCES')
          return api.command(request)
        }
        state.sent++
        if(state.mode==='changed')fail('archiveStateChanged')
        if(state.mode==='identity'&&state.sent===1)return api.command(request)
        if(state.mode!=='lose'||state.sent!==3)fail('EACCES')
        const result=await api.command(request)
        state.deleted=result.deleted
        state.mode='offline'
        fail('EACCES')
      }
      return api.command(request)
    }}
  },target,generation)
  const mode=value=>app.eval(value=>{window.deletionTest.mode=value},value)
  const snapshot=()=>app.eval(()=>window.deletionTest)
  async function preserved(count){
    const state=await snapshot()
    assert.equal(state.sent,count)
    assert.equal(state.cleanup,0)
    assert.equal(state.invalid,false)
    assert.equal(await readFile(kept,'utf8'),'SECRET')
    assert.equal(await readFile(note,'utf8'),'fixture')
  }
  await enter(archived)
  await manage()
  await visible(start)
  await enter('.worktree-cleanup [data-preview]:enabled')
  await visible('.worktree-cleanup h3')
  await snap('before','.worktree-cleanup')
  await gone('.worktree-cleanup [data-confirm]')
  await enter(start)
  await visible('dialog .dialog-actions button:first-child:focus')
  const question=await snap('confirm','dialog:has(.dialog-actions button.danger)')
  assert.ok(question.includes(title)&&question.includes(path))
  await app.key('Escape')
  await gone(confirm)
  await snap('cancelled',start+':focus')
  await preserved(0)
  // An empty replacement inside the disposable profile must fail the ownership check.
  const original=join(base,'held-for-identity-check')
  await assert.rejects(stat(original),{code:'ENOENT'})
  await enter(start)
  await rename(path,original)
  try{
    await mkdir(path)
    await enter(confirm)
    await snap('refused',issue+'[data-outcome=unchanged]')
    await diagnostics(issue,'workspace.delete')
    assert.equal(JSON.parse(messages.details).cause,'theActivityFolderIdentityChanged')
    await app.resize([500,480])
    await snap('compact',issue)
    await app.resize([1100,720])
  }finally{
    await rmdir(path)
    await rename(original,path)
  }
  await enter(issue+' button:enabled')
  await gone(issue)
  await gone(confirm)
  await preserved(1)
  await mode('changed')
  await enter(start)
  await enter(confirm)
  await snap('changed',issue+'[data-outcome=changed]')
  await enter(issue+' button:enabled')
  await gone(issue)
  await gone(confirm)
  await preserved(2)
  await mode('lose')
  await enter(start)
  await enter(confirm)
  await wait(()=>window.deletionTest.deleted)
  await gone('.activity-management')
  const unknown='.recovery-list .deletion-issue[data-outcome=unknown]'
  await snap('uncertain',unknown)
  const prior=await snapshot()
  await enter(unknown+' button:enabled')
  await wait(n=>window.deletionTest.checks>n,prior.checks)
  await mode('online')
  await enter(unknown+' button:enabled')
  await gone(issue)
  await snap('deleted','.nav-empty')
  const final=await snapshot()
  assert.equal(final.sent,3)
  assert.equal(final.invalid,false)
  assert.equal(final.cleanup,0)
  await assert.rejects(stat(path),{code:'ENOENT'})
  assert.equal(await readFile(kept,'utf8'),'SECRET')
  await app.restart()
  await app.resize([1100,720])
  await enter(archived)
  await snap('reopened','.nav-empty')
  assert.equal((await call('workspace.deletionStatus',{generation},target)).status,'deleted')
  await assert.rejects(stat(path),{code:'ENOENT'})
  assert.equal(await readFile(kept,'utf8'),'SECRET')
})

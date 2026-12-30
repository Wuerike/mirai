import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {writeFile,mkdir,readFile,realpath} from 'node:fs/promises'
import {join} from 'node:path'
import test from 'node:test'
import {setTimeout as delay} from 'node:timers/promises'
import {command} from '@mirai/contracts'
import {buildFixtures,desktop} from '../review/harness.mjs'

const output=process.env.MIRAI_TAB_CAPTURES
const issue=op=>'.conflict-issue[data-operation="'+op+'"]'
const pending='.shell > .recovery-layer '+issue('base.pending'),resume=issue('base.resume'),preserve='dialog '+issue('base.preserve')
const trigger='.base-editor [data-resume]:enabled'
const recovery='.stash-recovery[data-available=true]'
const keep=recovery+' [data-preserve]:enabled'
const confirm='dialog .dialog-actions button.primary:enabled'
const panel='dialog:has(> .dialog-body > .tab-diagnostics)'
await buildFixtures()
for(const locale of ['pt-BR','en-US'])test(`Integration recovery · ${locale}`,async t=>{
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
  await showPanel()
  const repo=join(app.dir,pt?'relatorios':'reports')
  const git=(...args)=>execFileSync('git',['-C',repo,...args])
  execFileSync('git',['init','-q','-b','main',repo])
  const hooks=join(app.dir,'empty-hooks'),remote=join(app.dir,'origin.git')
  execFileSync('git',['init','--bare','-q','-b','main',remote])
  await mkdir(hooks)
  git('config','--local','protocol.allow','never')
  git('config','--local','protocol.file.allow','always')
  git('config','--local','core.hooksPath',hooks)
  git('config','--local','user.name','Fixture')
  git('config','--local','user.email','fixture@example.invalid')
  git('config','--local','commit.gpgSign','false')
  const name='route.ts',original='const total = 1\n',edited='const total = 2\n'
  await writeFile(join(repo,name),original)
  git('add',name)
  git('commit','-q','-m','init')
  git('remote','add','origin',remote)
  git('push','-q','-u','origin','main')
  const {id}=await call('project.save',{path:repo,reference:'main'},{environmentId:app.scope.environmentId})
  await call('workspace.addProjects',{selection:[{projectId:id,reference:'main'}]})
  await visible('[data-root="'+id+'"] .tree-head-tools')
  const [checkout]=(await call('workspace.projects')).projects
  assert.equal(checkout.state,'Pronta')
  assert.ok((await realpath(checkout.path)).startsWith(join(path,'worktrees')+'/'))
  const work=(...args)=>execFileSync('git',['-C',checkout.path,...args],{encoding:'utf8'}).trim()
  const initial=work('rev-parse','HEAD'),branch=work('branch','--show-current')
  const local='notes.txt',incoming='Shared notes',mine='Local notes'
  const file=join(checkout.path,local)
  await writeFile(file,mine,{flag:'wx'})
  await writeFile(join(repo,local),incoming,{flag:'wx'})
  await writeFile(join(repo,name),edited)
  git('add',local,name)
  git('commit','-q','-m','upstream')
  git('push','-q','origin','main')
  const next=git('rev-parse','HEAD').toString().trim()
  assert.notEqual(next,initial)
  const target={...app.scope,projectId:id,worktreeId:checkout.worktreeId}
  const preview=await call('base.preview',{},target)
  assert.equal(preview.dirty,true)
  const {op}=await call('base.start',{preview,operationId:crypto.randomUUID()},target)
  assert.equal(op.stage,'recovery')
  assert.ok(op.collisions.includes(local))
  const stash=work('rev-parse','stash@{0}')
  assert.equal(stash,op.stash)
  async function intact(){
    assert.equal(work('rev-parse','HEAD'),next)
    assert.equal(work('branch','--show-current'),branch)
    assert.equal(work('stash','list','--format=%H'),stash)
    assert.equal(work('show',stash+'^3:'+local),mine)
    assert.equal(await readFile(file,'utf8'),incoming)
    assert.equal(await readFile(join(checkout.path,name),'utf8'),edited)
  }
  await intact()
  // Reproduce an interruption immediately before inspecting the untracked-file collision.
  const journal=await realpath(join(work('rev-parse','--absolute-git-dir'),'mirai-integration.json'))
  assert.ok(journal.startsWith(join(await realpath(repo),'.git','worktrees')+'/'))
  const recorded=JSON.parse(await readFile(journal,'utf8'))
  assert.equal(recorded.id,op.id)
  assert.equal(recorded.stage,'recovery')
  await writeFile(journal,JSON.stringify({...recorded,stage:'restore',collisions:undefined}))
  await app.eval(()=>{
    const api=window.mirai
    const state={mode:'normal',actions:[],checks:[]}
    window.integrationTest=state
    const fail=code=>{throw Object.assign(Error('SECRET /private-folder/'),{code})}
    window.mirai={...api,command:async request=>{
      const {action,payload}=request
      if(action==='github.pr')return {checks:[]}
      if(action==='git.status'&&state.mode==='status')fail('gitStatus')
      if(action==='base.pending'){
        if(state.mode==='pending')fail('serviceDisconnected')
        if(payload.operationId){
          state.checks.push(payload.operationId)
          if(state.mode==='offline')fail('serviceDisconnected')
        }
      }
      if(action==='base.resume'||action==='base.preserve'){
        state.actions.push({action,id:payload.operationId,version:payload.version})
        if(state.mode==='deny')fail('EACCES')
      }
      const result=await api.command(request)
      if(action==='base.preserve'&&state.mode==='lose'){
        state.mode='offline'
        fail('serviceDisconnected')
      }
      if((action==='base.pending'||action==='base.resume')&&state.mode==='missing'&&result.op?.stage==='recovery')
        return {...result,stashStatus:'missing',op:{...result.op,stashAvailable:false}}
      return result
    }}
  })
  const mode=value=>app.eval(value=>{window.integrationTest.mode=value},value)
  const snapshot=()=>app.eval(()=>window.integrationTest)
  const toggle='[data-root="changes:'+id+'"] .tree-head-toggle'
  await enter('.explorer-tab:nth-of-type(2)')
  await visible(toggle)
  if(await app.eval(s=>document.querySelector(s).ariaExpanded==='false',toggle))await enter(toggle)
  await mode('status')
  await visible('.changes-issue[data-operation="git.status"]')
  await snap('shortcut','[data-base-resume]')
  await mode('pending')
  await enter('[data-base-resume]')
  await visible(pending)
  if(await app.eval(()=>!!document.querySelector('.shell[data-explorer-collapsed=true].with-explorer')))
    await enter('[data-explorer-toggle]')
  await snap('pending',pending)
  await mode('normal')
  await enter(pending+' button:enabled')
  await visible(trigger)
  await snap('resume','.base-editor')
  await mode('deny')
  await enter(trigger)
  await snap('resume-denied',resume)
  await intact()
  await mode('normal')
  await enter(resume+' button:enabled')
  await visible(trigger)
  assert.equal((await snapshot()).actions.length,1)
  await mode('missing')
  await enter(trigger)
  await snap('missing','.stash-recovery[data-available=false]')
  await gone('[data-preserve]:enabled')
  await intact()
  await mode('normal')
  await enter('.stash-recovery [data-recheck]:enabled')
  await visible(keep)
  await snap('recovery',recovery)
  assert.ok(messages.recovery.includes(local))
  await enter(keep)
  await visible(confirm)
  await snap('confirm','dialog')
  await app.key('Escape')
  await gone('dialog')
  await snap('cancelled',recovery)
  assert.equal((await snapshot()).actions.length,2)
  await mode('deny')
  await enter(keep)
  await enter(confirm)
  await visible(preserve)
  await snap('denied','dialog')
  await diagnostics(preserve,'base.preserve')
  for(const secret of [stash,op.id,mine,local])assert.ok(!messages.details.includes(secret))
  await app.resize([500,480])
  await snap('compact',preserve)
  await app.resize([1100,720])
  await mode('normal')
  await enter(preserve+' button:enabled')
  await gone('dialog')
  await intact()
  assert.equal((await snapshot()).actions.length,3)
  await mode('lose')
  await enter(keep)
  await enter(confirm)
  await visible(preserve+'[data-outcome=unknown]')
  await snap('unknown','dialog')
  const before=await snapshot()
  assert.deepEqual(before.actions.map(a=>a.action),['base.resume','base.resume','base.preserve','base.preserve'])
  assert.ok(before.actions.every(a=>a.version&&a.id))
  await mode('normal')
  await enter(preserve+' button:enabled')
  await gone('.base-editor')
  await visible('.diff-view .diff-body')
  await snap('preserved','.diff-bar')
  const after=await snapshot()
  assert.deepEqual(after.actions,before.actions)
  assert.ok(after.checks.includes(before.actions.at(-1).id))
  await intact()
  await app.restart()
  await app.resize([1100,720])
  await visible('.diff-view .diff-body')
  await gone('.base-editor')
  await snap('reopened','.diff-bar')
  await intact()
  assert.equal((await call('base.pending',{inspectRecovery:true},target)).op,null)
})

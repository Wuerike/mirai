import {keyboardRecovery,reachable,unobstructed} from '../review/recovery.mjs'
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {writeFile,mkdir,readFile,realpath} from 'node:fs/promises'
import {join} from 'node:path'
import test from 'node:test'
import {setTimeout as delay} from 'node:timers/promises'
import {command} from '@mirai/contracts'
import {buildFixtures,desktop} from '../review/harness.mjs'

const output=process.env.MIRAI_TAB_CAPTURES
const issue=op=>'.changes-issue[data-operation="'+op+'"]'
const status=issue('git.status'),commit=issue('git.commit')
const field='.changes-commit textarea'
const submit='.changes-commit button[type=submit]'
const confirm='dialog .dialog-actions button.primary:enabled'
const row=name=>'.change-row:has(.change-file[title="'+name+'"])'
const action=(name,alias)=>row(name)+' [data-search-alias="'+alias+'"]'
const panel='dialog:has(> .dialog-body > .tab-diagnostics)'
await buildFixtures()
for(const locale of ['pt-BR','en-US'])test(`Commit recovery · ${locale}`,async t=>{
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
  const hooks=join(app.dir,'empty-hooks'),blocked=join(app.dir,'blocked-hooks')
  await mkdir(hooks)
  await mkdir(blocked)
  await writeFile(join(blocked,'pre-commit'),'#!/bin/sh\nexit 1\n',{mode:0o755})
  git('config','--local','core.hooksPath',hooks)
  git('config','--local','user.name','Fixture')
  git('config','--local','user.email','fixture@example.invalid')
  git('config','--local','commit.gpgSign','false')
  const name='route.ts',kept='summary.txt'
  const original='const total = 1\n',edited='const total = 2\n',concurrent='const total = 3\n'
  await writeFile(join(repo,name),original)
  await writeFile(join(repo,kept),'draft')
  git('add',name,kept)
  git('-c','user.name=Fixture','-c','user.email=fixture@example.invalid','-c','commit.gpgSign=false','commit','-q','-m','init')
  const {id}=await call('project.save',{path:repo,reference:'main'},{environmentId:app.scope.environmentId})
  await app.eval(()=>{
    const api=window.mirai
    const state={mode:'status',actions:[],checks:[]}
    window.changesTest=state
    const fail=code=>{throw Object.assign(Error('SECRET /private-folder/'),{code})}
    window.mirai={...api,command:async request=>{
      const {action,payload,operationId}=request
      if(action==='github.pr')return {checks:[]}
      if(action==='git.status'){
        if(payload.operationId)state.checks.push(payload.operationId)
        if(state.mode==='status'||state.mode==='offline'&&payload.operationId)fail('gitStatus')
      }
      if(action==='git.commit'){
        state.actions.push({id:payload.operationId??operationId,version:payload.expectedVersion,message:payload.message,all:payload.all})
        if(state.mode==='deny')fail('gitCommitIdentity')
        const result=await api.command(request)
        if(state.mode==='lose'){
          state.mode='offline'
          fail('serviceDisconnected')
        }
        return result
      }
      return api.command(request)
    }}
  })
  const mode=value=>app.eval(value=>{window.changesTest.mode=value},value)
  const snapshot=()=>app.eval(()=>window.changesTest)
  await call('workspace.addProjects',{selection:[{projectId:id,reference:'main'}]})
  await visible('[data-root="'+id+'"] .tree-head-tools')
  const [checkout]=(await call('workspace.projects')).projects
  assert.equal(checkout.state,'Pronta')
  assert.ok((await realpath(checkout.path)).startsWith(join(path,'worktrees')+'/'))
  const file=join(checkout.path,name)
  const staged=()=>execFileSync('git',['-C',checkout.path,'diff','--cached','--name-only'],{encoding:'utf8'}).trim()
  await writeFile(file,edited)
  await writeFile(join(checkout.path,kept),'review')
  const history=(...args)=>execFileSync('git',['-C',checkout.path,...args],{encoding:'utf8'}).trim()
  async function changes(){
    await showPanel()
    const toggle='[data-root="changes:'+id+'"] .tree-head-toggle'
    await enter('.explorer-tab:nth-of-type(2)')
    await visible(toggle)
    if(await app.eval(s=>document.querySelector(s).ariaExpanded==='false',toggle))await enter(toggle)
  }
  const prepare=action(name,'Stage'),remove=action(name,'Unstage')
  const review=async()=>{
    const before=(await snapshot()).actions
    await enter(commit+' button:enabled')
    await gone(commit)
    assert.deepEqual((await snapshot()).actions,before)
  }
  const message=pt?'Atualizar o total':'Update the total'
  const next=pt?'Revisar o resumo':'Review summary'
  const text=()=>app.eval(s=>document.querySelector(s).value,field)
  const focus=async()=>{
    await visible(field+':enabled')
    await app.eval(s=>document.querySelector(s).focus(),field)
  }
  const type=async value=>{
    await focus()
    await app.selectAll()
    await app.type(value)
    await wait((s,v)=>document.querySelector(s).value===v,field,value)
  }
  const log=()=>history('log','--format=%s').split('\n')
  await changes()
  await snap('status',status)
  await keyboardRecovery(app,status)
  await mode('normal')
  await app.key('Enter')
  await visible(prepare+':enabled')
  await focus()
  const bounds=()=>app.eval(s=>document.querySelector(s).getBoundingClientRect().toJSON(),field)
  const beforeValidation=await bounds()
  await app.chord('Mod+Enter')
  await visible('.right-sidebar .recovery-list [role=alert][id^="commit-required-"]')
  assert.deepEqual(await bounds(),beforeValidation)
  assert.ok(await app.eval(s=>document.querySelector(s).ariaDescribedByElements.some(el=>el.role==='alert'),field))
  await reachable(app,field+':focus')
  await snap('empty','.changes-commit')
  await visible(field+':focus')
  assert.deepEqual((await snapshot()).actions,[])
  await type(message)
  await app.chord('Mod+Enter')
  await snap('confirm','dialog')
  await app.key('Escape')
  await gone('dialog')
  assert.deepEqual((await snapshot()).actions,[])
  assert.equal(await text(),message)
  await enter(submit+':enabled')
  await visible(confirm)
  await writeFile(file,concurrent)
  await enter(confirm)
  await snap('changed',commit+'[data-outcome=changed]')
  assert.equal(await text(),message)
  assert.equal(staged(),'')
  assert.deepEqual(log(),['init'])
  await review()
  await enter(prepare+':enabled')
  await visible(remove+':enabled')
  assert.equal(staged(),name)
  await mode('deny')
  await enter(submit+':enabled')
  assert.doesNotMatch(await snap('denied',commit+'[data-outcome=unchanged]'),/sem confirmação|not confirmed/i)
  assert.equal(await text(),message)
  await diagnostics(commit,'git.commit')
  assert.ok(!messages.details.includes(message)&&!messages.details.includes(name))
  await app.resize([500,480])
  await changes()
  await snap('compact',commit)
  assert.ok(await app.eval(()=>{
    const toggle=document.querySelector('.right-sidebar > .recovery-layer > button')
    const {x,y,width,height}=toggle.getBoundingClientRect()
    return toggle.contains(document.elementFromPoint(x+width/2,y+height/2))
  }),'The sticky project header must not cover the recovery toggle')
  await app.resize([1100,720])
  await changes()
  await review()
  await mode('lose')
  await focus()
  await app.chord('Mod+Enter')
  assert.match(await snap('unknown',commit+'[data-outcome=unknown]'),/sem confirmação|not confirmed/i)
  assert.equal(await text(),message)
  assert.deepEqual(log(),[message,'init'])
  assert.equal(history('show','HEAD:'+name),concurrent.trim())
  assert.equal(history('show','HEAD:'+kept),'draft')
  const pending=(await snapshot()).actions.at(-1)
  assert.ok(pending.id&&pending.version&&!pending.all)
  await type(next)
  await mode('normal')
  await review()
  await visible(row(kept))
  await gone(row(name))
  await snap('verified','.changes-commit')
  assert.equal(await text(),next)
  assert.ok((await snapshot()).checks.includes(pending.id))
  assert.deepEqual(log(),[message,'init'])
  git('config','--local','core.hooksPath',blocked)
  await enter(submit+':enabled')
  await enter(confirm)
  await snap('hook',commit+'[data-outcome=changed]')
  assert.deepEqual(log(),[message,'init'])
  assert.equal(staged(),kept)
  assert.equal(await text(),next)
  git('config','--local','core.hooksPath',hooks)
  await review()
  await enter(action(kept,'Unstage')+':enabled')
  await visible(action(kept,'Stage')+':enabled')
  await enter(submit+':enabled')
  await snap('all','dialog')
  await enter(confirm)
  await snap('committed','.changes .explorer-empty')
  assert.deepEqual(log(),[next,message,'init'])
  assert.equal(staged(),'')
  assert.equal(history('show','HEAD:'+kept),'review')
  assert.equal(await readFile(file,'utf8'),concurrent)
  await app.restart()
  await app.resize([1100,720])
  await changes()
  await snap('reopened','.changes .explorer-empty')
  assert.deepEqual(log(),[next,message,'init'])
  assert.equal(history('status','--porcelain'),'')
  assert.equal(git('log','--format=%s').toString().trim(),'init')
})

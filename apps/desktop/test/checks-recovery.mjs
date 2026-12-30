import {unobstructed} from '../review/recovery.mjs'
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {writeFile,mkdir,realpath} from 'node:fs/promises'
import {join} from 'node:path'
import test from 'node:test'
import {setTimeout as delay} from 'node:timers/promises'
import {command} from '@mirai/contracts'
import {buildFixtures,desktop} from '../review/harness.mjs'

const output=process.env.MIRAI_TAB_CAPTURES
const issue='.checks-issue[data-operation="github.pr"]'
const retry=issue+' button:enabled'
const refresh='[data-refresh-checks]:enabled'
const checksTab='.explorer-tab:nth-of-type(3)'
const empty='.checks-empty'
const bots='.pr-comments .segmented button:nth-of-type(3)'
const repository='sample/reports'
const url='https://github.com/'+repository+'/pull/7'
const panel='dialog:has(> .dialog-body > .tab-diagnostics)'
await buildFixtures()
for(const locale of ['pt-BR','en-US'])test(`GitHub checks recovery · ${locale}`,async t=>{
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
  // No remote or GitHub account. Install the command stub before attaching the checkout.
  const repo=join(app.dir,pt?'relatorios':'reports')
  execFileSync('git',['init','-q','-b','main',repo])
  execFileSync('git',['-C',repo,'-c','user.name=Fixture','-c','user.email=fixture@example.invalid',
    '-c','commit.gpgSign=false','commit','-q','--allow-empty','-m','init'])
  const {id}=await call('project.save',{path:repo,reference:'main'},{environmentId:app.scope.environmentId})
  const cli='installTheGithubCliGhToSeePull'
  await app.eval((pt,mode,repository,url)=>{
    const api=window.mirai
    const state={mode,branch:'',calls:[]}
    window.checksTest=state
    window.mirai={...api,command:async request=>{
      if(request.action!=='github.pr')return api.command(request)
      const {mode,branch}=state
      state.calls.push({mode,project:request.target.projectId,worktree:request.target.worktreeId,inspect:request.payload.inspectChecks})
      if(mode==='empty'||mode==='detached')
        return {repository,branch:mode==='empty'?branch:null,pr:null,checks:[],comments:[]}
      if(!['failed','partial','invalid','success'].includes(mode))
        throw Object.assign(Error('SECRET /private-folder/'),{code:mode,args:['SECRET']})
      const pr={number:7,title:pt?'Atualizar relatórios':'Update reports',state:'OPEN',draft:false,
        url:mode==='invalid'?'https://example.invalid/SECRET':url,updatedAt:Date.now()}
      const checks=['Tests','Build'].map((name,i)=>({
        name,status:'COMPLETED',conclusion:mode==='success'||i===1?'SUCCESS':'FAILURE',
        url:'https://github.com/'+repository+'/actions/runs/'+(123+i)
      }))
      const comments=[{kind:'comment',author:'alex',body:'[README](./README.md)',bot:false,url:url+'#issuecomment-1',at:Date.now()}]
      if(mode!=='partial')comments.push({kind:'review',author:'ci-bot',bot:true,state:'COMMENTED',
        body:pt?'Relatório disponível.':'Report available.',url:url+'#pullrequestreview-2',at:Date.now()})
      return {repository,branch,pr,checks,comments,
        ...mode==='partial'?{missing:['reviews'],issue:{code:'pullsUnavailable',args:[]}}:{}}
    }}
  },pt,cli,repository,url)
  await call('workspace.addProjects',{selection:[{projectId:id,reference:'main'}]})
  await visible('[data-root="'+id+'"] .tree-head-tools')
  const [checkout]=(await call('workspace.projects')).projects
  assert.ok((await realpath(checkout.path)).startsWith(join(path,'worktrees')+'/'))
  const branch=execFileSync('git',['-C',checkout.path,'branch','--show-current'],{encoding:'utf8'}).trim()
  assert.ok(branch)
  await app.eval(branch=>{window.checksTest.branch=branch},branch)
  const toggle='[data-root="checks:'+id+'"] .tree-head-toggle'
  async function open(){
    await enter(checksTab)
    await visible(toggle)
    if(await app.eval(s=>document.querySelector(s).ariaExpanded==='false',toggle))await enter(toggle)
  }
  async function request(mode,button=retry){
    await app.eval(mode=>{window.checksTest.mode=mode},mode)
    await enter(button)
    await wait(mode=>window.checksTest.calls.at(-1)?.mode===mode,mode)
  }
  const cause=code=>issue+'[data-cause="'+code+'"][data-stale=false]'
  await open()
  await snap('cli',cause(cli))
  for(const [key,code] of [['login','githubSignIn'],['origin','githubOriginMissing'],['remote','theOriginRemoteIsNotOnGithub']]){
    await request(code)
    await snap(key,cause(code))
    await gone('.checks,.checks-empty,.explorer-dot')
  }
  await request('invalid')
  await snap('invalid',cause('invalidResponse'))
  await gone('.checks a[href*="SECRET"]')
  await request('detached')
  await gone(issue)
  await snap('detached',empty)
  await request('empty',refresh)
  await wait((s,b)=>document.querySelector(s)?.innerText.includes(b),empty,branch)
  await snap('empty',empty)
  assert.notEqual(messages.empty,messages.detached)
  await request('partial',refresh)
  await snap('partial',issue+'[data-partial=true]')
  await visible('.checks-list .state-failed')
  assert.equal(await app.eval(()=>document.querySelectorAll('.pr-comment').length),1)
  await request('failed')
  await gone(issue)
  await visible('.explorer-dot.failed')
  await snap('failed','.checks-list')
  await enter('.pr-comment a')
  await snap('link','.checks-link-issue')
  await visible('.checks-link-issue a[href="'+url+'"]')
  assert.equal(await app.eval(()=>document.querySelector('.checks-link-issue [role=status] a')),null)
  await enter('.checks-link-issue button')
  await gone('.checks-link-issue')
  await enter(bots)
  await visible(bots+'[aria-pressed=true]')
  await snap('bots','.pr-comments')
  assert.ok(messages.bots.includes('ci-bot')&&!messages.bots.includes('alex'))
  await request('serviceDisconnected',refresh)
  await snap('stale',issue+'[data-stale=true]')
  await visible(bots+'[aria-pressed=true]')
  await visible('.checks-list .state-failed')
  await diagnostics(issue,'github.pr')
  for(const value of [repository,branch,url,'ci-bot','alex',checkout.path])assert.ok(!messages.details.includes(value))
  await app.resize([500,480])
  await showPanel()
  await snap('compact',issue)
  await app.resize([1100,720])
  await showPanel()
  await request('success')
  await gone(issue)
  await gone('.checks-list .state-failed,.explorer-dot')
  await visible(bots+'[aria-pressed=true]')
  await request('projectPullsDenied',refresh)
  await snap('denied',cause('projectPullsDenied'))
  await gone('.checks,.pr-comment,.explorer-dot,.root-dot')
  await request('success')
  await gone(issue)
  await visible('.pr-number[href="'+url+'"]')
  await snap('recovered','.checks-list')
  await enter('.explorer-tab:nth-of-type(1)')
  await gone('.checks-list')
  await open()
  await snap('reopened','.checks-list')
  assert.equal(messages.reopened,messages.recovered)
  assert.equal(await app.eval(()=>document.querySelectorAll('.checks-list .state-success').length),2)
  const calls=await app.eval(()=>window.checksTest.calls)
  assert.ok(calls.every(c=>c.inspect===true&&c.project===id&&c.worktree===checkout.worktreeId))
})

import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {writeFile,mkdir} from 'node:fs/promises'
import {join} from 'node:path'
import test from 'node:test'
import {setTimeout as delay} from 'node:timers/promises'
import {command} from '@mirai/contracts'
import {buildFixtures,desktop} from '../review/harness.mjs'

const output=process.env.MIRAI_TAB_CAPTURES
const form='.form:has(#activity-title)'
const preview='.workspace-creation-issue[data-operation="workspace.preview"]'
const issue='.workspace-creation-issue[data-operation="workspace.create"]'
const create=form+' button[type=submit]'
const picker='.guide-folders-issue[data-operation="mirai:pickFolders"]'
const folder='.guide-folder-issue[data-operation="project.branches"]'
const branch='.recovery-list .project-branch-issue'
const selected='.nav-activity[data-current=true] .nav-activity-title'
const panel='dialog:has(> .dialog-body > .tab-diagnostics)'
await buildFixtures()
for(const locale of ['pt-BR','en-US'])test(`Activity creation recovery · ${locale}`,async t=>{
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
  const repo=join(app.dir,pt?'portal-clientes':'customer-portal')
  const draft=pt?'Revisar pedidos':'Review orders'
  await mkdir(repo)
  await visible('.nav-activity-link')
  await app.eval(()=>{
    const api=window.mirai
    const state={mode:'preview',requests:[],checks:[],created:[]}
    window.creationTest=state
    const fail=code=>{throw Object.assign(Error('SECRET /private-folder/'),{code})}
    window.mirai={...api,command:async request=>{
      if(request.action==='workspace.preview'&&state.mode==='preview')fail('EACCES')
      if(request.action==='project.branches'&&state.mode==='branch')fail('EACCES')
      if(request.action==='workspace.created'){
        state.checks.push(request.payload.operationId)
        if(state.mode==='offline')fail('serviceDisconnected')
      }
      if(request.action==='workspace.create'){
        state.requests.push(request)
        if(state.mode==='deny')fail('EACCES')
        const result=await api.command(request)
        state.created.push(result.target)
        if(state.mode==='lose'){
          state.mode='offline'
          fail('serviceDisconnected')
        }
        return result
      }
      return api.command(request)
    }}
  })
  const mode=value=>app.eval(value=>{window.creationTest.mode=value},value)
  const snapshot=()=>app.eval(()=>window.creationTest)
  const checkDraft=async()=>{
    assert.equal(await app.eval(()=>document.querySelector('#activity-title').value),draft)
    await visible('.picked-project .choice-trigger[value=main]')
  }
  await enter('[data-nav-add]:enabled')
  await visible('#activity-title')
  await app.eval(()=>document.querySelector('#activity-title').focus())
  await app.type(draft)
  await snap('preview',preview)
  await gone('.path-preview output')
  await visible(create+':disabled')
  await mode('normal')
  await enter(preview+' button:enabled')
  await gone(preview)
  await visible('.path-preview output')
  await snap('ready','.path-preview')
  await enter(form+' > button[type=button]:enabled')
  await app.folders([repo,null])
  await enter('.clone-form [data-folder-trigger]:enabled')
  await snap('picker',picker)
  await app.folders([repo])
  await enter(picker+' button:enabled')
  await snap('folder',folder)
  execFileSync('git',['init','-q','-b','main',repo])
  execFileSync('git',['-C',repo,'-c','user.name=Fixture','-c','user.email=fixture@example.invalid',
    '-c','commit.gpgSign=false','commit','-q','--allow-empty','-m','init'])
  await enter(folder+' button:enabled')
  await visible('.clone-form button[type=submit]:enabled')
  await mode('branch')
  await enter('.clone-form button[type=submit]:enabled')
  await snap('branch',branch)
  await visible(create+':disabled')
  await mode('deny')
  await enter(branch+' button:enabled')
  await checkDraft()
  await enter(create+':enabled')
  async function leaveAndReturn(){
    await enter('.rail-settings')
    await gone(issue)
    await enter('.activity-rail button:first-child')
    await visible(issue)
    await checkDraft()
  }
  await snap('refused',issue+'[data-outcome=missing]')
  await leaveAndReturn()
  await checkDraft()
  await diagnostics(issue,'workspace.create')
  await enter(issue+' button:enabled')
  await gone(issue)
  await checkDraft()
  assert.equal((await snapshot()).requests.length,1)
  await mode('lose')
  await enter(create+':enabled')
  const unknown=issue+'[data-outcome=unknown]'
  await snap('uncertain',unknown)
  await leaveAndReturn()
  await visible(create+':disabled')
  await checkDraft()
  await app.resize([500,480])
  await snap('compact',unknown)
  await app.resize([1100,720])
  const {requests,checks,created}=await snapshot()
  assert.equal(requests.length,2)
  assert.equal(requests[0].operationId,requests[1].operationId)
  assert.deepEqual(requests[0].payload,requests[1].payload)
  assert.equal(created.length,1)
  assert.equal(checks.at(-1),requests[1].operationId)
  await enter(unknown+' button:enabled')
  await wait(n=>window.creationTest.checks.length>n,checks.length)
  await visible(unknown)
  await mode('normal')
  await enter(unknown+' button:enabled')
  await wait((s,title)=>document.querySelector(s)?.textContent===title,selected,draft)
  await snap('created',selected)
  assert.equal((await snapshot()).requests.length,2)
  const verify=async()=>{
    assert.equal(await app.eval(title=>Array.from(document.querySelectorAll('.nav-activity-title'))
      .filter(el=>el.textContent===title).length,draft),1)
    const {projects}=await app.eval(req=>window.mirai.command(req),command('catalog.list',{environmentId:app.scope.environmentId}))
    assert.equal(projects.length,1)
    assert.equal(projects[0].path,repo)
    assert.deepEqual(projects[0].workspaces,[created[0].workspaceId])
    const attached=await app.eval(req=>window.mirai.command(req),command('workspace.projects',created[0]))
    assert.equal(attached.projects.length,1)
    assert.equal(attached.projects[0].reference,'main')
  }
  await verify()
  await app.restartService()
  await app.resize([1100,720])
  await wait((s,title)=>document.querySelector(s)?.textContent===title,selected,draft)
  await verify()
  await snap('reopened',selected)
})

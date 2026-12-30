import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {writeFile,mkdir,rename} from 'node:fs/promises'
import {join} from 'node:path'
import test from 'node:test'
import {setTimeout as delay} from 'node:timers/promises'
import {command} from '@mirai/contracts'
import {buildFixtures,desktop} from '../review/harness.mjs'

const output=process.env.MIRAI_TAB_CAPTURES
const trigger='.clone-form [data-folder-trigger]:enabled'
const submit='.clone-form button[type=submit]:enabled'
const branches='.guide-folder-issue[data-operation="project.branches"]'
const save='.guide-folder-issue[data-operation="project.save"]'
const problem='.recovery-list .project-branch-issue'
const branch='.picked-project .choice-trigger'
const create='.form:has(#activity-title) button[type=submit]'
const projects='.activity-rail button:nth-of-type(2):enabled'
const title='.project-detail h1'
const panel='dialog:has(> .dialog-body > .tab-diagnostics)'
await buildFixtures()
for(const locale of ['pt-BR','en-US'])test(`Local clone and project branches · ${locale}`,async t=>{
  const app=await desktop(t,'picker',{locale,visible:true})
  await app.resize([1100,720])
  function initialize(repo){
    execFileSync('git',['init','-q','-b','main',repo])
  }
  function commit(repo){
    execFileSync('git',['-C',repo,'-c','user.name=Fixture','-c','user.email=fixture@example.invalid',
      '-c','commit.gpgSign=false','commit','-q','--allow-empty','-m','init'])
  }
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
  const list=()=>app.eval(async request=>(await window.mirai.command(request)).projects,
    command('catalog.list',{environmentId:app.scope.environmentId}))
  async function diagnostics(selector,operation,capture){
    const button=selector+' button:nth-of-type(2)'
    const before=await app.clipboardText()
    await enter(button)
    await visible('.tab-diagnostics')
    const text=capture?await snap('details','.tab-diagnostics'):await app.eval(()=>document.querySelector('.tab-diagnostics').textContent)
    assert.equal(JSON.parse(text).operation,operation)
    assert.doesNotMatch(text,/SECRET|private-folder|mirai-desktop-test|portal-clientes|customer-portal/)
    await app.key('Escape')
    await gone('.tab-diagnostics')
    assert.equal(await app.clipboardText(),before)
    if(capture){
      await enter(button)
      await enter(panel+' .primary')
      await visible(panel+' [role=status]')
      assert.equal(await app.clipboardText(),text)
      await app.key('Escape')
      await gone('.tab-diagnostics')
    }
    return JSON.parse(text)
  }
  const pt=locale==='pt-BR'
  const repo=join(app.dir,pt?'portal-clientes':'customer-portal')
  const git=(...args)=>execFileSync('git',['-C',repo,...args])
  const cloneBranch='.clone-entry .choice-trigger'
  async function choose(selector,value){
    await enter(selector+':enabled')
    await visible('.choice-popup:popover-open input:focus')
    await app.type(value)
    await app.key('Enter')
    await visible(selector+'[value="'+value+'"]')
  }
  async function pickProject(){
    await enter('.project-search input')
    await visible('.picked-project')
  }
  initialize(repo)
  commit(repo)
  for(const name of ['release','review','patch'])git('branch',name)
  await mkdir(join(repo,'src'))
  await enter(projects)
  await app.folders([join(repo,'src')])
  await enter(trigger)
  await snap('root',branches)
  assert.equal((await diagnostics(branches,'project.branches',false)).cause,'enterTheGitCloneRoot')
  await enter('.clone-entry > button:enabled')
  await gone('.clone-entry')
  await app.folders([repo])
  await enter(trigger)
  await choose(cloneBranch,'release')
  await snap('chosen','.clone-entry')
  git('branch','-d','release')
  await enter(submit)
  await snap('removed',save)
  assert.equal(await app.eval(()=>document.querySelector('.clone-entry code').textContent),repo)
  assert.equal((await list()).length,0)
  await enter(save+' button:enabled')
  await visible(cloneBranch+'[value=""]')
  await gone(submit)
  await choose(cloneBranch,'review')
  await snap('corrected','.clone-entry')
  await enter(submit)
  await visible(title)
  const [project]=await list()
  assert.equal(project.path,repo)
  assert.equal(project.reference,'review')
  await app.restart()
  await app.resize([1100,720])
  await wait(()=>document.querySelector('.nav-activity-link')?.getBoundingClientRect().width>0)
  assert.deepEqual(await list(),[project])
  await app.eval(()=>{
    const api=window.mirai
    window.cloneTest={blocked:true,attempts:[],created:[]}
    window.mirai={...api,command:async request=>{
      const test=window.cloneTest
      if(request.action==='project.branches'&&test.blocked)throw Object.assign(Error('SECRET /private-folder/'),{code:'EACCES'})
      if(request.action==='workspace.create'){
        test.attempts.push(request.payload.selection)
        const result=await api.command(request)
        test.created.push(result.target)
        return result
      }
      return api.command(request)
    }}
  })
  await app.eval(()=>document.querySelector('.nav-activity-link').focus())
  await app.chord('Shift+F10')
  await visible('.context-menu:popover-open button:focus')
  await app.key('End')
  await app.key('Enter')
  await visible('.activity-management #manage-projects')
  await pickProject()
  await snap('manage',problem)
  await app.eval(()=>{window.cloneTest.blocked=false})
  await enter(problem+' button:enabled')
  await visible(branch+'[value=review]')
  await enter('[data-nav-add]:enabled')
  await visible('#activity-title')
  const draft=pt?'Revisar navegação':'Review navigation'
  await app.eval(()=>document.querySelector('#activity-title').focus())
  await app.type(draft)
  const draftValue=()=>app.eval(()=>document.querySelector('#activity-title').value)
  git('branch','-d','review')
  // Only the disposable repository's metadata moves. The chosen path is unchanged.
  const metadata=join(repo,'.git'),aside=join(app.dir,'offline.git')
  await rename(metadata,aside)
  try{
    await pickProject()
    await snap('read',problem)
    await visible(create+':disabled')
    await app.resize([500,480])
    await snap('compact',problem)
    await app.resize([1100,720])
    assert.equal((await diagnostics(problem,'project.branches',true)).cause,'notAGitRepository')
  }finally{await rename(aside,metadata)}
  await enter(problem+' button:enabled')
  const absent=problem+'[data-cause=projectBranchUnavailable]'
  await snap('missing',absent)
  await visible(create+':disabled')
  assert.equal(await draftValue(),draft)
  await choose(branch,'patch')
  await gone(problem)
  await visible(create+':enabled')
  git('branch','-d','patch')
  await enter(create)
  await snap('submit',absent)
  await visible(create+':disabled')
  assert.equal(await draftValue(),draft)
  assert.deepEqual(await app.eval(()=>window.cloneTest.attempts),[[{projectId:project.id,reference:'patch'}]])
  assert.equal((await list())[0].workspaces.length,0)
  await choose(branch,'main')
  await gone(problem)
  await snap('recovered','.picked-project')
  await enter(create+':enabled')
  await wait(()=>window.cloneTest.created.length===1)
  const state=await app.eval(()=>window.cloneTest)
  assert.equal(state.attempts.length,2)
  assert.equal(state.attempts[1][0].reference,'main')
  const selected='.nav-activity[data-current=true] .nav-activity-title'
  await wait((s,text)=>document.querySelector(s)?.textContent===text,selected,draft)
  const rows=await list()
  assert.equal(rows.length,1)
  assert.equal(rows[0].path,repo)
  assert.deepEqual(rows[0].workspaces,[state.created[0].workspaceId])
  const attached=await app.eval(async request=>(await window.mirai.command(request)).projects,
    command('workspace.projects',state.created[0]))
  assert.equal(attached.length,1)
  assert.equal(attached[0].reference,'main')
  await snap('created',selected)
})

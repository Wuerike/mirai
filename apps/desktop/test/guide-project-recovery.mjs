import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {mkdir,writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import test from 'node:test'
import {setTimeout as delay} from 'node:timers/promises'
import {command} from '@mirai/contracts'
import {buildFixtures,desktop} from '../review/harness.mjs'

const output=process.env.MIRAI_TAB_CAPTURES
const guide='.first-use-guide'
const next='[data-guide-next]:enabled'
const folder=guide+' [data-folder-trigger]'
const catalogIssue='.guide-catalog-error'
const pickerIssue='.guide-folders-issue[data-operation="mirai:pickFolders"]'
const branchesIssue='.guide-folder-issue[data-operation="project.branches"]'
const saveIssue='.guide-folder-issue[data-operation="project.save"][data-outcome=unknown]'
const refreshIssue='.guide-folders-issue[data-operation="catalog.list"]'
const finishIssue='.window-issues [data-operation="preferences:finishFirstUse"]'
const panel='dialog:has(> .dialog-body > .tab-diagnostics)'
await buildFixtures()
for(const locale of ['pt-BR','en-US'])test(`Projects in the first-use guide · ${locale}`,async t=>{
  let app
  async function start(t){
    app=await desktop(t,'picker',{locale,freshProfile:true,startHome:true,visible:true})
    await app.resize([1100,720])
    await visible(next)
    await intercept()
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
  const status=()=>app.eval(async()=>(await window.mirai.firstUse()).status)
  const fault=value=>app.eval(value=>{window.projectTest.mode=value},value)
  async function advance(){
    await enter(next)
    await visible('[data-guide-step="2"]')
    await enter(next)
    await visible('[data-guide-step="3"]')
  }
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
  }
  async function reopen(expected){
    await gone(guide)
    await snap(expected==='completed'?'finish':'skip',finishIssue)
    assert.equal(await status(),'pending')
    await app.eval(()=>{window.projectTest.rejectFinish=false})
    await enter(finishIssue+' button')
    await gone(finishIssue)
    assert.equal(await status(),expected)
    assert.deepEqual(await app.eval(()=>window.projectTest.finishes),[expected,expected])
    assert.equal(await app.eval(()=>window.projectTest.saves),expected==='completed'?1:0)
    await app.restart()
    await app.resize([1100,720])
    await visible('.home')
    await gone(guide)
    assert.equal(await status(),expected)
    await enter('.rail-settings')
    await enter('[data-open-first-use]')
    await visible(guide)
    await advance()
  }
  async function intercept(){
    await app.eval(()=>{
      const api=window.mirai
      const state={mode:'normal',rejectFinish:true,saves:0,finishes:[]}
      window.projectTest=state
      const failure=()=>Object.assign(Error('SECRET /private-folder/'),{code:'EACCES'})
      window.mirai={...api,
        finishFirstUse:async value=>{
          state.finishes.push(value)
          if(state.rejectFinish)throw failure()
          return api.finishFirstUse(value)
        },
        pickFolders:async()=>{
          if(state.mode==='picker')throw failure()
          return api.pickFolders()
        },
        command:async request=>{
          if(request.action==='project.branches'&&state.mode==='branches')throw failure()
          if(request.action==='project.save'){
            state.saves++
            const reply=await api.command(request)
            if(state.mode==='lose'){
              state.mode='catalog'
              throw failure()
            }
            return reply
          }
          if(request.action==='catalog.list'&&document.querySelector('.first-use-guide')){
            if(state.mode==='catalog')throw failure()
            if(state.mode==='verifyOnce')state.mode='catalog'
          }
          return api.command(request)
        }}
    })
  }

  await t.test('Retrying project registration and finishing the guide',async t=>{
    await start(t)
    const repo=join(app.dir,locale==='pt-BR'?'portal-clientes':'customer-portal')
    execFileSync('git',['init','-q','-b','main',repo])
    execFileSync('git',['-C',repo,'-c','user.name=Fixture','-c','user.email=fixture@example.invalid',
      '-c','commit.gpgSign=false','commit','-q','--allow-empty','-m','init'])
    await fault('catalog')
    await advance()
    await snap('catalog',catalogIssue)
    await diagnostics(catalogIssue,'catalog.list',true)
    await app.resize([500,480])
    await snap('compact',catalogIssue)
    await app.resize([1100,720])
    await fault('normal')
    await enter(catalogIssue+' button')
    await gone(catalogIssue)
    await snap('ready',folder)
    await app.folders([repo])
    await fault('picker')
    await enter(folder)
    await snap('picker',pickerIssue)
    await fault('branches')
    await enter(pickerIssue+' button')
    await snap('branches',branchesIssue)
    await visible('[data-guide-next]:disabled')
    await fault('normal')
    await enter(branchesIssue+' button')
    await gone(branchesIssue)
    await visible(next)
    await snap('prepared',guide+' .clone-entry')
    await fault('lose')
    await enter(next)
    await snap('uncertain',saveIssue)
    await diagnostics(saveIssue,'project.save',false)
    await fault('verifyOnce')
    await enter(saveIssue+' button')
    await snap('refresh',refreshIssue)
    assert.equal(await app.eval(()=>window.projectTest.saves),1)
    await fault('normal')
    assert.equal((await list()).length,1)
    await enter(refreshIssue+' button')
    await reopen('completed')
    await snap('reopened','.first-use-projects li')
    const projects=await list()
    assert.equal(projects.length,1)
    assert.equal(projects[0].path,repo)
    assert.equal(projects[0].reference,'main')
  })

  await t.test('Skipping the guide after a refused write',async t=>{
    await start(t)
    await advance()
    await visible(folder)
    await app.key('Escape')
    await reopen('skipped')
    await snap('skipped',folder)
    assert.equal((await list()).length,0)
  })
})

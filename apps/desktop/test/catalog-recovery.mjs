import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {mkdir,readFile,unlink,writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import test from 'node:test'
import {setTimeout as delay} from 'node:timers/promises'
import {command} from '@mirai/contracts'
import {buildFixtures,desktop} from '../review/harness.mjs'

const output=process.env.MIRAI_TAB_CAPTURES
const guide='.first-use-guide'
const next='[data-guide-next]:enabled'
const folder=guide+' [data-folder-trigger]'
const issue='.project-catalog-issue'
const initial=issue+'[data-stage=initial]',stale=issue+'[data-stage=stale]',registered=issue+'[data-stage=registered]'
const projects='.activity-rail button:nth-of-type(2):enabled'
const title='.project-detail h1'
const panel='dialog:has(> .dialog-body > .tab-diagnostics)'
await buildFixtures()
for(const locale of ['pt-BR','en-US'])test(`Project catalog recovery · ${locale}`,async t=>{
  let app
  async function start(t,options={}){
    app=await desktop(t,'picker',{locale,startHome:true,visible:true,...options})
    await app.resize([1100,720])
  }
  function repository(){
    const repo=join(app.dir,locale==='pt-BR'?'portal-clientes':'customer-portal')
    execFileSync('git',['init','-q','-b','main',repo])
    execFileSync('git',['-C',repo,'-c','user.name=Fixture','-c','user.email=fixture@example.invalid',
      '-c','commit.gpgSign=false','commit','-q','--allow-empty','-m','init'])
    return repo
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
  const marker=()=>join(app.dir,'catalog-read-failure')
  const refusals=async()=>(await readFile(join(app.dir,'catalog-read-refusals'),'utf8').catch(()=>'' )).split('\n').filter(Boolean).length
  await t.test('A rejected preload stays quiet until an explicit read. Failed refresh keeps the previous project.',async t=>{
    await start(t)
    const repo=repository()
    await visible('.home')
    await app.eval(request=>window.mirai.command(request),command('project.save',{environmentId:app.scope.environmentId},{path:repo,reference:'main'}))
    await writeFile(marker(),'')
    await app.reload()
    await visible('.home')
    for(let i=0;i<80&&await refusals()===0;i++)await delay(50)
    const count=await refusals()
    assert.ok(count>0)
    await snap('preload','.home')
    await gone(issue)
    await enter(projects)
    await snap('initial',initial)
    assert.ok(await refusals()>count)
    await gone(title)
    await diagnostics(initial,'catalog.list',true)
    await app.resize([500,480])
    await snap('compact',initial)
    await app.resize([1100,720])
    await unlink(marker())
    await enter(initial+' button:enabled')
    await gone(issue)
    const original=await snap('ready',title)
    assert.ok(repo.endsWith(original))
    await enter('.activity-rail button:first-child')
    await visible('.home')
    await writeFile(marker(),'')
    await enter(projects)
    await snap('stale',stale)
    assert.equal(await app.eval(s=>document.querySelector(s).innerText,title),original)
    await unlink(marker())
    await enter(stale+' button:enabled')
    await gone(issue)
    assert.equal((await list()).length,1)
  })

  await t.test('Registration succeeds before the application refresh fails',async t=>{
    await start(t,{freshProfile:true})
    const repo=repository()
    await advance()
    await app.folders([repo])
    await enter(folder)
    await visible(guide+' .clone-entry')
    await visible(next)
    await app.eval(()=>{
      const api=window.mirai
      const state={saves:0,reads:0,blocked:true}
      window.catalogTest=state
      window.mirai={...api,command:async request=>{
        if(request.action==='project.save')state.saves++
        if(request.action==='catalog.list'&&state.saves){
          state.reads++
          // Let the guide confirm the registration, then interrupt the application's refresh.
          if(state.blocked&&state.reads>1)throw Object.assign(Error('SECRET /private-folder/'),{code:'EACCES'})
        }
        return api.command(request)
      }}
    })
    await enter(next)
    await gone(guide)
    await snap('guide',registered)
    assert.equal(await app.eval(async()=>(await window.mirai.firstUse()).status),'completed')
    const reads=await app.eval(()=>window.catalogTest.reads)
    await enter(registered+' button:enabled')
    await wait(count=>window.catalogTest.reads>count,reads)
    await visible(registered)
    await app.eval(()=>{window.catalogTest.blocked=false})
    await enter(registered+' button:enabled')
    await gone(issue)
    assert.equal(await app.eval(()=>window.catalogTest.saves),1)
    if(!await app.eval(s=>!!document.querySelector(s),title))await enter(projects)
    const name=await snap('recovered',title)
    assert.ok(repo.endsWith(name))
    const [saved]=await list()
    assert.equal(saved.path,repo)
    await app.restart()
    await app.resize([1100,720])
    await visible('.home')
    await enter(projects)
    await gone(issue)
    assert.equal(await snap('reopened',title),name)
    const rows=await list()
    assert.equal(rows.length,1)
    assert.equal(rows[0].id,saved.id)
    assert.equal(rows[0].reference,'main')
  })

  await t.test('Activity management and new activity preserve form state',async t=>{
    await start(t,{startHome:false})
    await wait(()=>document.querySelector('.nav-activity-link')?.getBoundingClientRect().width>0)
    await writeFile(marker(),'')
    await app.eval(()=>document.querySelector('.nav-activity-link').focus())
    await app.chord('Shift+F10')
    await visible('.context-menu:popover-open button:focus')
    await app.key('End')
    await app.key('Enter')
    const manage='.activity-management '+issue
    await snap('manage',manage)
    await unlink(marker())
    await enter(manage+' button')
    await gone(manage)
    await visible('.activity-management #manage-projects')
    await writeFile(marker(),'')
    await enter('[data-nav-add]:enabled')
    const activity='.page:has(#activity-title) '+issue
    await visible(activity)
    const draft=locale==='pt-BR'?'Organizar relatórios':'Organize reports'
    await app.eval(()=>document.querySelector('#activity-title').focus())
    await app.type(draft)
    await snap('activity',activity)
    await unlink(marker())
    await enter(activity+' button')
    await gone(activity)
    assert.equal(await app.eval(()=>document.querySelector('#activity-title').value),draft)
    await snap('activityReady','label[for=activity-title]')
  })
})

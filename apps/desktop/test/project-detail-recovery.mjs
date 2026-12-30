import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {writeFile,mkdir,rename} from 'node:fs/promises'
import {join} from 'node:path'
import test from 'node:test'
import {setTimeout as delay} from 'node:timers/promises'
import {command} from '@mirai/contracts'
import {buildFixtures,desktop} from '../review/harness.mjs'

const output=process.env.MIRAI_TAB_CAPTURES
const detail='.project-detail'
const issue='.project-detail-issue[data-operation="project.details"]'
const unavailable=issue+'[data-outcome=unavailable]',changed=issue+'[data-outcome=changed]'
const branch=detail+' .choice-trigger'
const save='.project-detail-issue[data-operation="project.save"]'
const editorIssue='.project-detail-issue[data-operation="project.editor"]'
const editor=detail+' .page-header > .actions button:nth-last-of-type(3)'
const projects='.activity-rail button:nth-of-type(2):enabled'
const panel='dialog:has(> .dialog-body > .tab-diagnostics)'
await buildFixtures()
for(const locale of ['pt-BR','en-US'])test(`Project detail recovery · ${locale}`,async t=>{
  const app=await desktop(t,'picker',{locale,visible:true,startHome:true})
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
  const git=(...args)=>execFileSync('git',['-C',repo,...args])
  async function choose(value){
    await enter(branch+':enabled')
    await visible('.choice-popup:popover-open input:focus')
    await app.type(value)
    await app.key('Enter')
  }
  initialize(repo)
  commit(repo)
  for(const name of ['review','shared','release'])git('branch',name)
  const target={environmentId:app.scope.environmentId}
  const preference=reference=>command('project.save',target,{path:repo,reference})
  await visible('.home')
  const {id}=await app.eval(request=>window.mirai.command(request),preference('review'))
  await app.eval(()=>{
    const api=window.mirai
    const test={mode:'normal',editors:0,writes:[],checks:0}
    window.detailTest=test
    const fail=code=>{throw Object.assign(Error('SECRET /private-folder/'),{code})}
    window.mirai={...api,command:async request=>{
      if(request.action==='project.editor'){
        test.editors++
        if(test.mode==='editorMissing')fail('vsCodeWasNotFoundInTheActivity')
        if(test.mode==='editorLost')fail('serviceDisconnected')
        return {path:request.payload.path}
      }
      if(request.action==='project.details'&&test.mode==='partial'){
        const value=await api.command(request)
        return {...value,changes:0,upstream:'',tag:'',unavailable:['changes','upstream','remote','fetchedAt','tag']}
      }
      if(request.action==='catalog.list'){
        test.checks++
        if(test.mode==='offline')fail('serviceDisconnected')
      }
      if(request.action==='project.save'){
        test.writes.push(request.payload.reference)
        const result=await api.command(request)
        if(test.mode==='lose'){
          test.mode='offline'
          fail('serviceDisconnected')
        }
        return result
      }
      return api.command(request)
    }}
  })
  const mode=value=>app.eval(value=>{window.detailTest.mode=value},value)
  const snapshot=()=>app.eval(()=>window.detailTest)
  const offline=join(app.dir,'unavailable')
  await rename(repo,offline)
  try{
    await enter(projects)
    await snap('unavailable',unavailable)
    await visible(editor+':disabled')
    await visible('.project-remove button:enabled')
    await visible('.project-side section')
    await gone(branch+':enabled')
    assert.ok(await app.eval(()=>Array.from(document.querySelectorAll('.project-detail .page-header .actions button'))
      .filter(el=>/Git fetch|Git pull/.test(el.innerText)).every(el=>el.disabled)))
    await diagnostics(unavailable,'project.details')
    await app.resize([500,480])
    await snap('compact',unavailable)
    await app.resize([1100,720])
  }finally{await rename(offline,repo)}
  await mode('partial')
  await enter(unavailable+' button:enabled')
  await snap('partial',changed)
  const unknown=await app.eval(()=>Array.from(document.querySelectorAll('.project-facts dd[data-unavailable=true]'),el=>el.innerText))
  assert.equal(unknown.length,3)
  for(const value of unknown)assert.ok(value.trim()&&!/\b0\b/.test(value),value)
  await mode('normal')
  await enter(changed+' button:enabled')
  await gone(issue)
  await visible(branch+'[value=review]')
  await snap('ready','.project-facts')

  await mode('editorMissing')
  await enter(editor+':enabled')
  await snap('editor',editorIssue+'[data-outcome=unchanged]')
  await mode('normal')
  await enter(editorIssue+' button:enabled')
  await gone(editorIssue)
  assert.equal((await snapshot()).editors,2)
  await mode('editorLost')
  await enter(editor+':enabled')
  await snap('editorUnknown',editorIssue+'[data-outcome=unknown]')
  await enter(editorIssue+' button:enabled')
  await gone(editorIssue)
  assert.equal((await snapshot()).editors,3)
  await mode('normal')

  await app.otherConnection(command('project.save',target,{projectId:id,path:repo,reference:'shared',previousReference:'review'}))
  await choose('release')
  await snap('changed',save+'[data-outcome=changed]')
  await enter(save+' button:enabled')
  await gone(save)
  await visible(branch+'[value=shared]')
  assert.equal((await list())[0].reference,'shared')
  const prior=(await snapshot()).writes.length
  await enter('.activity-rail button:first-child')
  await visible('.home')
  git('branch','-d','shared')
  await enter(projects)
  await snap('missing',changed)
  await visible(branch+'[value=""]')
  await mode('lose')
  await choose('main')
  const pending=save+'[data-outcome=unknown]'
  await snap('uncertain',pending)
  const checks=(await snapshot()).checks
  await enter(pending+' button:enabled')
  await wait(count=>window.detailTest.checks>count,checks)
  await visible(pending)
  await mode('normal')
  await enter(pending+' button:enabled')
  await gone(save)
  await visible(branch+'[value=main]')
  assert.equal((await snapshot()).writes.length,prior+1)
  await snap('recovered',branch)
  await app.restart()
  await app.resize([1100,720])
  await visible('.home')
  await enter(projects)
  await visible(branch+'[value=main]')
  await gone(issue)
  const catalog=await list()
  assert.equal(catalog.length,1)
  assert.equal(catalog[0].id,id)
  assert.equal(catalog[0].reference,'main')
  assert.equal(catalog[0].path,repo)
  await snap('reopened',branch)
})

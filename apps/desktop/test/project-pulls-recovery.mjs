import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {writeFile,mkdir} from 'node:fs/promises'
import {join} from 'node:path'
import test from 'node:test'
import {setTimeout as delay} from 'node:timers/promises'
import {command} from '@mirai/contracts'
import {buildFixtures,desktop} from '../review/harness.mjs'

const output=process.env.MIRAI_TAB_CAPTURES
const section='.project-pulls-section'
const issue='.project-pulls-issue'
const list='.project-pulls'
const empty='.project-pulls-empty'
const refresh='.project-pulls-refresh button:enabled'
const retry=issue+' button:enabled'
const origin='https://github.com/mirai-fixture/portal'
const projects='.activity-rail button:nth-of-type(2):enabled'
const panel='dialog:has(> .dialog-body > .tab-diagnostics)'
await buildFixtures()
for(const locale of ['pt-BR','en-US'])test(`Project pull request recovery · ${locale}`,async t=>{
  const app=await desktop(t,'picker',{locale,visible:true,startHome:true})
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
  execFileSync('git',['init','-q','-b','main',repo])
  execFileSync('git',['-C',repo,'-c','user.name=Fixture','-c','user.email=fixture@example.invalid',
    '-c','commit.gpgSign=false','commit','-q','--allow-empty','-m','init'])
  await visible('.home')
  await app.eval(request=>window.mirai.command(request),command('project.save',
    {environmentId:app.scope.environmentId},{path:repo,reference:'main'}))
  // This repository has no actual remote. Neither GitHub CLI nor a browser is launched.
  async function intercept(){
    await app.eval((url,title)=>{
      const api=window.mirai
      const state={mode:'list',calls:[],details:0}
      window.pullTest=state
      window.mirai={...api,command:async request=>{
        if(request.action==='project.details'){
          state.details++
          return {...await api.command(request),remote:{host:'github.com',url}}
        }
        if(request.action!=='project.pulls')return api.command(request)
        const {mode}=state
        state.calls.push(request.payload.expectedOrigin)
        if(mode==='empty')return {pulls:[]}
        if(mode==='hold')await new Promise(resolve=>{state.release=resolve})
        else if(!['list','invalid'].includes(mode)){
          throw Object.assign(Error('SECRET /private-folder/'),{code:mode,args:['SECRET']})
        }
        const number=mode==='hold'?77:42
        return {pulls:[{number,title,author:'fixture',branch:'review',draft:true,updatedAt:Date.now()-120000,
          url:mode==='invalid'?'https://example.invalid/private-folder':url+'/pull/'+number}]}
      }}
    },origin,pt?'Revisar o formulário de contato':'Review the contact form')
  }
  const mode=value=>app.eval(value=>{window.pullTest.mode=value},value)
  const counts=()=>app.eval(()=>({details:window.pullTest.details,calls:window.pullTest.calls}))
  const entry=list+' a[href="'+origin+'/pull/42"]'
  async function checkFailure(key,cause,stale=false){
    const selector=issue+'[data-cause="'+cause+'"][data-stale="'+stale+'"]'
    await snap(key,selector)
    await gone(empty)
    if(stale)await visible(entry)
    else await gone(list)
    assert.equal(await app.eval(()=>!!document.querySelector('a[href*="private-folder"]')),false)
  }
  await intercept()
  await enter(projects)
  await visible(entry)
  await snap('before',list)
  await mode('pullsUnavailable')
  await enter(refresh)
  await checkFailure('stale','pullsUnavailable',true)
  await mode('projectPullsDenied')
  await enter(retry)
  await checkFailure('denied','projectPullsDenied')
  await mode('pullsUnavailable')
  await enter(retry)
  await checkFailure('unavailable','pullsUnavailable')
  await diagnostics(issue,'project.pulls')
  await app.resize([500,480])
  await snap('compact',issue)
  await app.resize([1100,720])
  for(const [key,cause,recheck] of [
    ['cli','installTheGithubCliGhToSeePull'],['login','githubSignIn'],
    ['invalid','invalidResponse'],['missing','githubOriginMissing'],
    ['origin','theOriginRemoteIsNotOnGithub',true],['unknown','unknownProject',true]
  ]){
    const prior=await counts()
    await mode(key==='invalid'?'invalid':cause)
    await enter(retry)
    await checkFailure(key,cause)
    const result=await counts()
    assert.equal(result.calls.length,prior.calls.length+1)
    if(recheck)assert.ok(result.details>prior.details)
  }
  const prior=await counts()
  await mode('empty')
  await enter(retry)
  await snap('empty',empty)
  await gone(issue)
  await gone(list)
  assert.ok((await counts()).details>prior.details)
  await mode('hold')
  await enter(refresh)
  await wait(()=>typeof window.pullTest.release==='function')
  await enter('.activity-rail button:first-child')
  await visible('.home')
  await mode('list')
  await enter(projects)
  await visible(entry)
  await app.eval(()=>{window.pullTest.release()})
  await snap('recovered',list)
  await gone(issue)
  await gone(empty)
  await visible(entry)
  await gone(section+' a[href$="/pull/77"]')
  assert.ok((await counts()).calls.every(url=>url===origin))
  await app.restart()
  await app.resize([1100,720])
  await visible('.home')
  await intercept()
  await enter(projects)
  await visible(entry)
  await gone(issue)
  await snap('reopened',list)
  assert.deepEqual((await counts()).calls,[origin])
})

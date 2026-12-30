import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {writeFile,mkdir,rename,readFile} from 'node:fs/promises'
import {join} from 'node:path'
import test from 'node:test'
import {setTimeout as delay} from 'node:timers/promises'
import {command} from '@mirai/contracts'
import {buildFixtures,desktop} from '../review/harness.mjs'

const output=process.env.MIRAI_TAB_CAPTURES
const fetchButton='.project-detail .page-header > .actions button:nth-last-of-type(2)'
const pullButton='.project-detail .page-header > .actions button:last-of-type'
const facts='.project-facts'
const fetchIssue='.project-sync-issue[data-operation="project.fetch"]'
const pullIssue='.project-sync-issue[data-operation="project.pull"]'
const projects='.activity-rail button:nth-of-type(2):enabled'
const panel='dialog:has(> .dialog-body > .tab-diagnostics)'
await buildFixtures()
for(const locale of ['pt-BR','en-US'])test(`Local project synchronization · ${locale}`,async t=>{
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
  const remote=join(app.dir,'origin.git'),offline=join(app.dir,'offline.git')
  const publisher=join(app.dir,'publisher')
  function git(where,...args){
    return execFileSync('git',['-C',where,'-c','user.name=Fixture','-c','user.email=fixture@example.invalid',
      '-c','commit.gpgSign=false',...args],{encoding:'utf8',env:{...process.env,GIT_ALLOW_PROTOCOL:'file'}}).trim()
  }
  const at=(name='HEAD')=>git(repo,'rev-parse',name)
  function publish(message){
    git(publisher,'commit','-q','--allow-empty','-m',message)
    git(publisher,'push','-q','-u','origin','main')
    return git(publisher,'rev-parse','HEAD')
  }
  git(app.dir,'init','--bare','-q','-b','main',remote)
  git(app.dir,'init','-q','-b','main',publisher)
  git(publisher,'remote','add','origin',remote)
  const initial=publish('Initial')
  git(app.dir,'clone','-q',remote,repo)
  const draft=join(repo,'draft.txt')
  await writeFile(draft,'SECRET')
  await visible('.home')
  await app.eval(request=>window.mirai.command(request),command('project.save',
    {environmentId:app.scope.environmentId},{path:repo,reference:'main'}))
  await app.eval(()=>{
    const api=window.mirai
    const test={mode:'normal',fetches:[],pulls:[],checks:[]}
    window.syncTest=test
    const fail=()=>{throw Object.assign(Error('SECRET /private-folder/'),{code:'serviceDisconnected'})}
    window.mirai={...api,command:async request=>{
      if(request.action==='project.fetch')test.fetches.push(request.operationId)
      if(request.action==='project.details'&&request.payload.syncOperationId){
        test.checks.push(request.payload.syncOperationId)
        if(test.mode==='offline')fail()
      }
      if(request.action==='project.pull'){
        test.pulls.push(request.operationId)
        const value=await api.command(request)
        if(test.mode==='lose'){
          test.mode='offline'
          fail()
        }
        return value
      }
      return api.command(request)
    }}
  })
  const mode=value=>app.eval(value=>{window.syncTest.mode=value},value)
  const snapshot=()=>app.eval(()=>window.syncTest)
  await enter(projects)
  await visible(pullButton+':enabled')
  await snap('before',facts)
  const next=publish('Update')
  await rename(remote,offline)
  await enter(fetchButton+':enabled')
  await snap('fetch',fetchIssue+'[data-outcome=unchanged]')
  await visible('.project-facts > div:nth-child(2) dd[data-unavailable=true]')
  await diagnostics(fetchIssue,'project.fetch')
  await app.resize([500,480])
  await snap('compact',fetchIssue)
  await app.resize([1100,720])
  assert.equal((await snapshot()).fetches.length,1)
  assert.equal(at('origin/main'),initial)
  await rename(offline,remote)
  await enter(fetchIssue+' button:enabled')
  await gone(fetchIssue)
  await visible('.project-facts > div:nth-child(2) dd[data-unavailable=false]')
  await visible(pullButton+':enabled')
  assert.equal(at('origin/main'),next)
  assert.equal(at(),initial)
  assert.equal(new Set((await snapshot()).fetches).size,2)
  await snap('fetched',facts)
  await rename(remote,offline)
  await enter(pullButton+':enabled')
  await snap('pull',pullIssue+'[data-outcome=unchanged]')
  assert.equal(at(),initial)
  assert.equal((await snapshot()).pulls.length,1)
  await rename(offline,remote)
  await mode('lose')
  await enter(pullIssue+' button:enabled')
  const uncertain=pullIssue+'[data-outcome=unknown]'
  await wait(()=>window.syncTest.mode==='offline')
  await snap('uncertain',uncertain)
  assert.equal(at(),next)
  const {pulls,checks}=await snapshot()
  assert.equal(pulls.length,2)
  assert.notEqual(pulls[0],pulls[1])
  assert.equal(checks.at(-1),pulls[1])
  await enter(uncertain+' button:enabled')
  await wait(n=>window.syncTest.checks.length>n,checks.length)
  await visible(uncertain+' button:enabled')
  await mode('normal')
  await enter(uncertain+' button:enabled')
  await gone(pullIssue)
  await visible(pullButton+':enabled')
  assert.deepEqual((await snapshot()).pulls,pulls)
  assert.equal((await snapshot()).checks.at(-1),pulls[1])
  assert.equal(await readFile(draft,'utf8'),'SECRET')
  await snap('recovered',facts)
  await app.restart()
  await app.resize([1100,720])
  await visible('.home')
  await enter(projects)
  await visible(pullButton+':enabled')
  await gone(pullIssue)
  assert.equal(at(),next)
  await snap('reopened',facts)
  git(repo,'commit','-q','--allow-empty','-m','Local')
  const local=at()
  const latest=publish('Remote')
  const changed=pullIssue+'[data-outcome=changed]'
  await enter(pullButton+':enabled')
  await snap('changed',changed)
  assert.equal(at('origin/main'),next)
  await enter(changed+' button:enabled')
  await gone(pullIssue)
  await enter(pullButton+':enabled')
  await snap('diverged',changed)
  assert.equal(at('origin/main'),latest)
  assert.equal(at(),local)
  await enter(changed+' button:enabled')
  await gone(pullIssue)
  assert.equal(at(),local)
  assert.equal(await readFile(draft,'utf8'),'SECRET')
})

import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {writeFile,mkdir,readFile,realpath,rename} from 'node:fs/promises'
import {join} from 'node:path'
import test from 'node:test'
import {setTimeout as delay} from 'node:timers/promises'
import {command} from '@mirai/contracts'
import {buildFixtures,desktop} from '../review/harness.mjs'

const output=process.env.MIRAI_TAB_CAPTURES
const issue=op=>'.changes-issue[data-operation="'+op+'"]'
const status=issue('git.status'),push=issue('git.push'),pull=issue('git.pull')
const send='.changes-sync-actions [aria-label=Push]',receive='.changes-sync-actions [aria-label=Pull]'
const sync='.changes-sync'
const panel='dialog:has(> .dialog-body > .tab-diagnostics)'
await buildFixtures()
for(const locale of ['pt-BR','en-US'])test(`Activity remote recovery · ${locale}`,async t=>{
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
  const remote=join(app.dir,'origin.git'),offline=join(app.dir,'offline.git'),alternate=join(app.dir,'alternate.git')
  const run=(dir,...args)=>execFileSync('git',['-C',dir,...args],{encoding:'utf8',env:{...process.env,GIT_ALLOW_PROTOCOL:'file'}}).trim()
  for(const dir of [remote,alternate])run(app.dir,'init','--bare','-q','-b','main',dir)
  const hooks=join(app.dir,'empty-hooks')
  await mkdir(hooks)
  function configure(dir){
    run(dir,'config','--local','core.hooksPath',hooks)
    run(dir,'config','--local','user.name','Fixture')
    run(dir,'config','--local','user.email','fixture@example.invalid')
    run(dir,'config','--local','commit.gpgSign','false')
    run(dir,'config','--local','protocol.allow','never')
    run(dir,'config','--local','protocol.file.allow','always')
  }
  configure(repo)
  const name='route.ts',edited='const total = 2\n'
  await writeFile(join(repo,name),'const total = 1\n')
  git('add',name)
  git('commit','-q','-m','init')
  const {id}=await call('project.save',{path:repo,reference:'main'},{environmentId:app.scope.environmentId})
  await app.eval(()=>{
    const api=window.mirai
    const state={mode:'status',actions:[],checks:[]}
    window.remoteTest=state
    const fail=code=>{throw Object.assign(Error('SECRET /private-folder/'),{code})}
    window.mirai={...api,command:async request=>{
      const {action,payload}=request
      if(action==='github.pr')return {checks:[]}
      if(action==='git.status'){
        if(payload.operationId)state.checks.push(payload.operationId)
        if(state.mode==='status'||state.mode==='offline'&&payload.operationId)fail('gitStatus')
      }
      if(action==='git.push'||action==='git.pull'){
        state.actions.push({action,id:payload.operationId,version:payload.expectedVersion})
        if(state.mode==='deny')fail('gitPush')
        if(state.mode==='access')fail('gitRemoteAccess')
        if(state.mode==='diverged')fail('gitRemoteDiverged')
        if(state.mode==='gate')await new Promise(resolve=>{window.releaseRemote=resolve})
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
  const mode=value=>app.eval(value=>{window.remoteTest.mode=value},value)
  const snapshot=()=>app.eval(()=>window.remoteTest)
  await call('workspace.addProjects',{selection:[{projectId:id,reference:'main'}]})
  await visible('[data-root="'+id+'"] .tree-head-tools')
  const [checkout]=(await call('workspace.projects')).projects
  assert.equal(checkout.state,'Pronta')
  assert.ok((await realpath(checkout.path)).startsWith(join(path,'worktrees')+'/'))
  const work=(...args)=>run(checkout.path,...args)
  const branch=work('branch','--show-current'),initial=work('rev-parse','HEAD')
  assert.ok(branch&&branch!=='main')
  git('remote','add','origin',remote)
  assert.equal(work('remote','get-url','--push','origin'),remote)
  const local=join(checkout.path,'notes.txt')
  await writeFile(local,'draft',{flag:'wx'})
  async function changes(){
    await showPanel()
    const toggle='[data-root="changes:'+id+'"] .tree-head-toggle'
    await enter('.explorer-tab:nth-of-type(2)')
    await visible(toggle)
    if(await app.eval(s=>document.querySelector(s).ariaExpanded==='false',toggle))await enter(toggle)
  }
  const review=async(selector,button=1)=>{
    const before=(await snapshot()).actions
    await enter(selector+' button:nth-of-type('+button+'):enabled')
    await gone(selector)
    assert.deepEqual((await snapshot()).actions,before)
  }
  await changes()
  await snap('status',status)
  await mode('normal')
  await enter(status+' button:enabled')
  await visible(send+':enabled')
  await visible(receive+':disabled')
  await snap('publish',sync)
  await mode('deny')
  await enter(send)
  assert.match(await snap('push',push+'[data-outcome=unknown]'),/sem confirmação|not confirmed/i)
  await diagnostics(push,'git.push')
  assert.ok(!messages.details.includes(remote))
  await app.resize([500,480])
  await changes()
  await snap('compact',push)
  await app.resize([1100,720])
  await changes()
  await review(push,3)
  assert.equal(run(remote,'branch','--list'),'')
  await mode('lose')
  await enter(send+':enabled')
  await snap('unknown',push+'[data-outcome=unknown]')
  await gone('.changes-counts')
  const published=(await snapshot()).actions.at(-1)
  assert.ok(published.id&&published.version)
  assert.equal(run(remote,'rev-parse','refs/heads/'+branch),initial)
  await mode('normal')
  await review(push)
  await visible(receive+':enabled')
  assert.ok((await snapshot()).checks.includes(published.id))
  assert.equal(work('rev-parse','--abbrev-ref','@{u}'),'origin/'+branch)
  await snap('verified',sync)
  for(const cause of ['access','diverged']){
    await mode(cause)
    await enter(receive+':enabled')
    await snap(cause,pull+'[data-outcome=unknown]')
    await gone('.changes-counts')
    await review(pull,3)
    assert.equal(work('rev-parse','HEAD'),initial)
  }
  await mode('normal')
  const publisher=join(app.dir,'publisher')
  run(app.dir,'clone','-q','-b',branch,remote,publisher)
  configure(publisher)
  await writeFile(join(publisher,name),edited)
  run(publisher,'commit','-q','-a','-m','update')
  run(publisher,'push','-q','origin',branch)
  const latest=run(publisher,'rev-parse','HEAD')
  assert.notEqual(latest,initial)
  await rename(remote,offline)
  try{
    await enter(receive+':enabled')
    assert.doesNotMatch(await snap('pull',pull+'[data-outcome=unchanged]'),/sem confirmação|not confirmed/i)
    assert.equal(work('rev-parse','HEAD'),initial)
  }finally{
    await rename(offline,remote)
  }
  await review(pull)
  await enter(receive+':enabled')
  await visible(receive+':enabled')
  assert.equal(work('rev-parse','HEAD'),latest)
  assert.equal(await readFile(join(checkout.path,name),'utf8'),edited)
  await snap('updated',sync)
  await mode('gate')
  await enter(send+':enabled')
  await wait(()=>!!window.releaseRemote)
  git('remote','set-url','origin',alternate)
  await app.eval(()=>{window.releaseRemote()})
  await snap('changed',push+'[data-outcome=changed]')
  assert.equal(run(alternate,'branch','--list'),'')
  assert.equal(work('rev-parse','HEAD'),latest)
  git('remote','set-url','origin',remote)
  await mode('normal')
  await review(push)
  assert.equal(await readFile(local,'utf8'),'draft')
  await app.restart()
  await app.resize([1100,720])
  await changes()
  await visible(receive+':enabled')
  await snap('reopened',sync)
  assert.equal(work('branch','--show-current'),branch)
  assert.equal(work('rev-parse','HEAD'),latest)
  assert.equal(run(remote,'rev-parse','refs/heads/'+branch),latest)
  work('switch','-q','--detach',latest)
  await visible(send+':disabled')
  await visible(receive+':disabled')
  await snap('detached',sync)
  assert.equal(await readFile(local,'utf8'),'draft')
})

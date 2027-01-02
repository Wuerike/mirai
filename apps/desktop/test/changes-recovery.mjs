import {checkActionHovers} from '../review/action-hover.mjs'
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
const status=issue('git.status'),stage=issue('git.stage'),unstage=issue('git.unstage'),discard=issue('git.discard')
const row=name=>'.change-row:has(.change-file[title="'+name+'"])'
const action=(name,alias)=>row(name)+' [data-search-alias="'+alias+'"]'
const drop=name=>row(name)+' .change-actions button:nth-of-type(2)'
const danger='dialog .dialog-actions button.danger:enabled'
const panel='dialog:has(> .dialog-body > .tab-diagnostics)'
await buildFixtures()
for(const locale of ['pt-BR','en-US'])test(`Changes recovery · ${locale}`,async t=>{
  const app=await desktop(t,'trash-fixture',{locale,visible:true})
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
  const name='route.ts',kept='summary.txt',other='notes.txt'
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
        if(state.mode==='partial')return {...await api.command(request),partial:true}
      }
      if(['git.stage','git.unstage','git.discard'].includes(action)){
        if(payload.paths.length!==1||payload.paths[0]!=='route.ts')fail('invalidPaths')
        state.actions.push({action,id:payload.operationId??operationId,version:payload.expectedVersion})
        if(state.mode==='deny')fail({'git.stage':'gitStage','git.unstage':'gitUnstage','git.discard':'gitDiscard'}[action])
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
  const file=join(checkout.path,name),otherFile=join(checkout.path,other)
  const staged=()=>execFileSync('git',['-C',checkout.path,'diff','--cached','--name-only'],{encoding:'utf8'}).trim()
  await writeFile(file,edited)
  await writeFile(join(checkout.path,kept),'review')
  await writeFile(otherFile,'new')
  async function changes(){
    await showPanel()
    const toggle='[data-root="changes:'+id+'"] .tree-head-toggle'
    await enter('.explorer-tab:nth-of-type(2)')
    await visible(toggle)
    if(await app.eval(s=>document.querySelector(s).ariaExpanded==='false',toggle))await enter(toggle)
  }
  const prepare=action(name,'Stage'),remove=action(name,'Unstage')
  const review=async selector=>{
    const before=(await snapshot()).actions
    await enter(selector+' button:enabled')
    await gone(selector)
    assert.deepEqual((await snapshot()).actions,before)
  }
  await changes()
  await snap('status',status+'[data-stale=false]')
  await diagnostics(status,'git.status')
  await app.resize([500,480])
  await changes()
  await snap('compact',status)
  await app.resize([1100,720])
  await changes()
  await mode('partial')
  await enter(status+' button:enabled')
  await snap('partial',status+'[data-partial=true]')
  await gone(prepare+':enabled')
  await mode('normal')
  await enter(status+' button:enabled')
  await visible(prepare+':enabled')
  await snap('pending','.change-group')
  await t.test('Git · hover e cores forçadas distinguem ações do grupo e do arquivo',()=>checkActionHovers(app,wait,[
    ['.change-group-head','.change-group-head .icon-button'],
    [row(name),prepare],
    [row(name),drop(name)],
  ]))
  const message=pt?'Atualizar o total':'Update the total'
  await app.eval(()=>document.querySelector('.changes-commit textarea').focus())
  await app.type(message)
  await mode('status')
  await snap('stale',status+'[data-stale=true]')
  await gone(prepare+':enabled')
  await mode('normal')
  await enter(status+' button:enabled')
  await visible(prepare+':enabled')
  await enter(drop(other))
  await snap('untracked','dialog')
  await app.key('Escape')
  await gone('dialog')
  assert.equal(await readFile(otherFile,'utf8'),'new')
  await mode('deny')
  await enter(prepare+':enabled')
  assert.doesNotMatch(await snap('stage',stage+'[data-outcome=unchanged]'),/sem confirmação|not confirmed/i)
  assert.equal(staged(),'')
  await review(stage)
  await mode('lose')
  await enter(prepare+':enabled')
  assert.match(await snap('unknown',stage+'[data-outcome=unknown]'),/sem confirmação|not confirmed/i)
  assert.equal(staged(),name)
  await mode('normal')
  await review(stage)
  await visible(remove+':enabled')
  await snap('staged',row(name))
  const {checks,actions}=await snapshot()
  assert.equal(actions.length,2)
  assert.ok(actions[1].version&&actions[1].id&&checks.includes(actions[1].id))
  await mode('deny')
  await enter(remove)
  await snap('unstage',unstage+'[data-outcome=unchanged]')
  assert.equal(staged(),name)
  await review(unstage)
  await mode('normal')
  await enter(remove+':enabled')
  await visible(prepare+':enabled')
  assert.equal(staged(),'')
  await enter(drop(name))
  await snap('confirm','dialog')
  await mode('deny')
  await enter(danger)
  // The injected failure returned no receipt. Even an identical file
  // cannot prove the discard never ran. Checking must never replay it.
  const uncertain=discard+'[data-outcome=unknown]'
  assert.match(await snap('discard',uncertain),/sem confirmação|not confirmed/i)
  const denied=await snapshot()
  await mode('normal')
  await enter(uncertain+' button:enabled')
  await wait(n=>window.changesTest.checks.length>n,denied.checks.length)
  await visible(uncertain+' .actions button:nth-child(3):enabled')
  assert.equal(await readFile(file,'utf8'),edited)
  await enter(uncertain+' .actions button:nth-child(3):enabled')
  await gone(discard)
  assert.deepEqual((await snapshot()).actions,denied.actions)
  await enter(drop(name))
  await visible(danger)
  await writeFile(file,concurrent)
  await enter(danger)
  await snap('changed',discard+'[data-outcome=changed]')
  assert.equal(await readFile(file,'utf8'),concurrent)
  await review(discard)
  await enter(drop(name))
  await enter(danger)
  await gone(row(name))
  await snap('restored','.change-group')
  assert.equal(await app.eval(()=>document.querySelector('.changes-commit textarea').value),message)
  assert.equal(await readFile(file,'utf8'),original)
  assert.equal(await readFile(otherFile,'utf8'),'new')
  await app.restart()
  await app.resize([1100,720])
  await changes()
  await visible(row(kept))
  await visible(row(other))
  await gone(row(name))
  await snap('reopened','.change-group')
  assert.equal(staged(),'')
  assert.equal(await readFile(file,'utf8'),original)
  assert.equal(await readFile(join(checkout.path,kept),'utf8'),'review')
})

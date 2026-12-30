import {unobstructed} from '../review/recovery.mjs'
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {writeFile,mkdir,chmod,stat,readFile,readdir} from 'node:fs/promises'
import {join} from 'node:path'
import test from 'node:test'
import {setTimeout as delay} from 'node:timers/promises'
import {command} from '@mirai/contracts'
import {buildFixtures,desktop} from '../review/harness.mjs'

const output=process.env.MIRAI_TAB_CAPTURES
const form='.form:has(#activity-title)'
const create=form+' button[type=submit]'
const root='.directory-access[data-scope=root]'
const workspace='.directory-access[data-scope=workspace]'
const worktree='.directory-access[data-scope=worktree]'
const feedback=selector=>selector.replace('.directory-access','.recovery-list .directory-access-issue')
const failure=(selector,cause)=>feedback(selector)+'[data-cause="'+cause+'"]'
const verified=selector=>selector+'[data-state=verified]'
const retry=selector=>feedback(selector)+' button:first-of-type:enabled'
const panel='dialog:has(> .dialog-body > .tab-diagnostics)'
await buildFixtures()
for(const locale of ['pt-BR','en-US'])test(`Directory access recovery · ${locale}`,async t=>{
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
    assert.equal(JSON.parse(text).cause,"createProbeFailed")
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
  const activities=join(app.dir,'activities')
  const call=(action,payload={},target=app.scope)=>app.eval(request=>window.mirai.command(request),command(action,target,payload))
  async function manage(){
    await visible('.nav-activity-link')
    await app.eval(()=>document.querySelector('.nav-activity-link').focus())
    await app.chord('Shift+F10')
    await visible('.context-menu:popover-open button:focus')
    await app.key('End')
    await app.key('Enter')
    await visible('.activity-management #manage-projects')
  }
  await visible('.workspace-tab')
  await call('workspace.rename',{title:pt?'Portal de clientes':'Customer portal'})
  execFileSync('git',['init','-q','-b','main',repo])
  execFileSync('git',['-C',repo,'-c','user.name=Fixture','-c','user.email=fixture@example.invalid',
    '-c','commit.gpgSign=false','commit','-q','--allow-empty','-m','init'])
  const project=await call('project.save',{path:repo,reference:'main'},{environmentId:app.scope.environmentId})
  await call('workspace.addProjects',{selection:[{projectId:project.id,reference:'main'}]})
  let row
  for(let i=0;i<120;i++){
    row=(await call('workspace.projects')).projects[0]
    if(row?.state==='Pronta')break
    await delay(100)
  }
  assert.equal(row?.state,'Pronta',row?.error)
  const note=join(row.path,'notes.txt')
  await writeFile(note,'SECRET')
  const real=process.platform!=='win32'&&process.getuid?.()!==0
  await app.eval(real=>{
    const api=window.mirai
    const state={root:real?'':'createProbeFailed',workspace:'theActivityFolderIdentityChanged',worktree:'writeProbeFailed',checks:[],creates:0}
    window.accessTest=state
    window.mirai={...api,command:async request=>{
      if(request.action==='workspace.create')state.creates++
      if(request.action==='workspace.verifyAccess'){
        const {target}=request
        const scope=target.worktreeId?'worktree':target.workspaceId?'workspace':'root'
        state.checks.push(scope)
        const code=state[scope]
        if(code==='invalidResponse')return {writable:false,path:'SECRET /private-folder/'}
        if(code)throw Object.assign(Error('SECRET /private-folder/'),{code,args:['/private-folder/','SECRET']})
      }
      return api.command(request)
    }}
  },real)
  const mode=(scope,code)=>app.eval((scope,code)=>{window.accessTest[scope]=code},scope,code)
  const snapshot=()=>app.eval(()=>window.accessTest)
  const original=(await stat(activities)).mode&0o777
  try{
    if(real)await chmod(activities,0o555)
    await enter('[data-nav-add]:enabled')
    await visible('#activity-title')
    await app.eval(()=>document.querySelector('#activity-title').focus())
    await app.type(draft)
    await visible(create+':enabled')
    await snap('root',failure(root,'createProbeFailed'))
    await diagnostics(feedback(root),'workspace.verifyAccess')
    await app.resize([500,480])
    await snap('compact',failure(root,'createProbeFailed'))
    await app.resize([1100,720])
  }finally{
    if(real)await chmod(activities,original)
  }
  for(const [key,cause] of [['write','writeProbeFailed'],['reread','rereadProbeFailed'],
    ['invalid','invalidResponse'],['remove','removeProbeFailed']]){
    await mode('root',cause)
    await enter(retry(root))
    await snap(key,failure(root,cause))
    await visible(create+':enabled')
  }
  await mode('root','')
  await enter(retry(root))
  await visible(verified(root)+' p[role=status]:focus')
  await snap('ready',verified(root))
  assert.equal(await app.eval(()=>document.querySelector('#activity-title').value),draft)
  await visible(create+':enabled')
  assert.equal((await snapshot()).creates,0)
  await manage()
  await snap('workspace',failure(workspace,'theActivityFolderIdentityChanged'))
  await snap('worktree',failure(worktree,'writeProbeFailed'))
  const prior=(await snapshot()).checks.length
  await mode('workspace','')
  await enter(retry(workspace))
  await visible(verified(workspace))
  await visible(failure(worktree,'writeProbeFailed'))
  await mode('worktree','')
  await enter(retry(worktree))
  await snap('recovered',verified(worktree))
  assert.deepEqual((await snapshot()).checks.slice(prior),['workspace','worktree'])
  assert.equal((await snapshot()).creates,0)
  await app.restart()
  await app.resize([1100,720])
  await manage()
  await visible(verified(workspace))
  await snap('reopened',verified(worktree))
  await gone('.directory-access-issue')
  assert.equal(await readFile(note,'utf8'),'SECRET')
  const {path}=await call('workspace.verifyAccess')
  for(const dir of [activities,path,row.path]){
    assert.deepEqual((await readdir(dir)).filter(name=>name.startsWith('.mirai-write-')),[])
  }
})

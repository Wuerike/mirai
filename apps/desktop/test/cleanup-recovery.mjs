import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {writeFile,mkdir,readFile,stat} from 'node:fs/promises'
import {join} from 'node:path'
import test from 'node:test'
import {setTimeout as delay} from 'node:timers/promises'
import {command} from '@mirai/contracts'
import {buildFixtures,desktop} from '../review/harness.mjs'

const output=process.env.MIRAI_TAB_CAPTURES
const issue=action=>'.cleanup-issue[data-operation="'+action+'"]'
const policy=issue('cleanup.policy')
const saveError=issue('cleanup.setPolicy')
const removeError=issue('worktree.remove')
const previewError=issue('cleanup.preview')
const confirmError=issue('cleanup.confirm')
const days='.cleanup-policy input[type=number]'
const save='.cleanup-policy button[type=submit]:enabled'
const preview='.worktree-cleanup [data-preview]:enabled'
const confirm='.worktree-cleanup [data-confirm]:enabled'
const items='.worktree-cleanup .item-list'
const panel='dialog:has(> .dialog-body > .tab-diagnostics)'
await buildFixtures()
for(const locale of ['pt-BR','en-US'])test(`Worktree cleanup recovery · ${locale}`,async t=>{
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
  const call=(action,payload={},target=app.scope)=>app.eval(request=>window.mirai.command(request),command(action,target,payload))
  async function manage(){
    await visible('.nav-activity-link')
    await app.eval(()=>document.querySelector('.nav-activity-link').focus())
    await app.chord('Shift+F10')
    await visible('.context-menu:popover-open button:focus')
    await app.key('End')
    await app.key('Enter')
    await visible('.activity-management')
  }
  await visible('.workspace-tab')
  await call('workspace.rename',{title:pt?'Portal de clientes':'Customer portal'})
  async function register(name){
    const path=join(app.dir,name)
    const git=(...args)=>execFileSync('git',['-C',path,...args])
    execFileSync('git',['init','-q','-b','main',path])
    git('-c','user.name=Fixture','-c','user.email=fixture@example.invalid','-c','commit.gpgSign=false',
      'commit','-q','--allow-empty','-m','init')
    const {id}=await call('project.save',{path,reference:'main'},{environmentId:app.scope.environmentId})
    return {name,id,path}
  }
  const a=await register(pt?'portal-clientes':'customer-portal')
  const b=await register(pt?'pagamentos':'payments')
  const c=await register(pt?'relatorios':'reports')
  const selection=[a,b,c].map(p=>({projectId:p.id,reference:'main'}))
  await call('workspace.addProjects',{selection})
  const rows=async()=>(await call('workspace.projects')).projects
  async function ready(count){
    for(let i=0;i<150;i++){
      const projects=await rows()
      if(projects.length===count&&projects.every(p=>p.state==='Pronta'))return projects
      await delay(100)
    }
    assert.fail('Projects did not reach ready state')
  }
  const [kept,clean,individual]=await ready(3)
  for(const row of [kept,clean,individual]){
    assert.ok(row.path.startsWith(join(app.dir,'activities')+'/')||row.path.startsWith(join(app.dir,'activities')+'\\'))
    assert.ok((await stat(row.path)).isDirectory())
  }
  await app.eval(()=>{
    const api=window.mirai
    const state={mode:'policy',checks:[],removals:[],confirmations:[],settings:[]}
    window.cleanupTest=state
    const fail=code=>{throw Object.assign(Error('SECRET /private-folder/'),{code,args:['SECRET']})}
    window.mirai={...api,command:async request=>{
      const {action,payload}=request
      if(action==='cleanup.policy'&&state.mode==='policy')fail('EACCES')
      if(action==='cleanup.policy'&&state.mode==='scheduler')return {...await api.command(request),inspectionFailed:true}
      if(action==='cleanup.preview'&&state.mode==='preview')fail('EACCES')
      if(action==='cleanup.status'){
        state.checks.push(payload.operationId)
        if(state.mode==='offline')fail('serviceDisconnected')
      }
      if(['cleanup.confirm','worktree.remove','cleanup.setPolicy'].includes(action)){
        const log=action==='cleanup.confirm'?state.confirmations:action==='worktree.remove'?state.removals:state.settings
        log.push({id:request.operationId,payload})
        if(state.mode==='deny')fail('EACCES')
        const result=await api.command(request)
        if(state.mode==='lose'){
          if(action==='cleanup.confirm')state.mode='offline'
          fail('serviceDisconnected')
        }
        return result
      }
      return api.command(request)
    }}
  })
  const mode=value=>app.eval(value=>{window.cleanupTest.mode=value},value)
  const snapshot=()=>app.eval(()=>window.cleanupTest)
  async function expand(){
    await visible('.archive-settings')
    if(await app.eval(()=>!document.querySelector('.archive-settings').open))await enter('.archive-settings > summary')
    await visible('.archive-settings[open]')
  }
  async function setDays(value){
    await visible(days)
    await app.eval(s=>document.querySelector(s).focus(),days)
    await app.selectAll()
    await app.type(value)
  }
  await manage()
  await expand()
  await snap('policy',policy)
  await mode('scheduler')
  await enter(policy+' button:enabled')
  await snap('scheduler','.cleanup-scheduler '+policy)
  await mode('normal')
  await enter('.cleanup-scheduler '+policy+' button:enabled')
  await gone(policy)
  const checked=await snapshot()
  assert.deepEqual([checked.settings,checked.removals,checked.confirmations],[[],[],[]])
  assert.equal((await call('cleanup.policy')).days,null)
  const check='.cleanup-policy input[type=checkbox]:enabled'
  await visible(check)
  await app.eval(s=>document.querySelector(s).focus(),check)
  await app.key(' ')
  await setDays('0')
  await enter(save)
  await snap('invalid','.cleanup-policy-invalid')
  assert.equal((await snapshot()).settings.length,0)
  await setDays('7')
  await mode('deny')
  await enter(save)
  await snap('save',saveError+'[data-outcome=unchanged]')
  assert.equal((await call('cleanup.policy')).days,null)
  await enter(saveError+' button:enabled')
  await gone(saveError)
  assert.equal(await app.eval(s=>document.querySelector(s).value,days),'7')
  await mode('lose')
  await enter(save)
  await snap('saved','[data-policy-saved]')
  assert.equal((await call('cleanup.policy')).days,7)
  assert.equal((await snapshot()).settings.length,2)
  await mode('normal')
  await enter('.managed-projects li:last-child .managed-project .ghost-button:enabled')
  await enter(preview)
  await mode('deny')
  await enter(confirm)
  await snap('individual',removeError)
  assert.ok((await stat(individual.path)).isDirectory())
  await mode('normal')
  await enter(removeError+' button:enabled')
  await visible(confirm)
  assert.equal((await snapshot()).removals.length,1)
  await enter(confirm)
  await wait(()=>document.querySelectorAll('.managed-project').length===2)
  await assert.rejects(stat(individual.path),{code:'ENOENT'})
  const removal=(await snapshot()).removals
  assert.equal(removal.length,2)
  assert.deepEqual(removal[1].payload.worktreeIds,[individual.worktreeId])
  const {token}=await call('archive.preview')
  await call('memory.dismiss',{days:30,token,expectedState:'none',expectedMemoryId:null})
  await visible('.archive-panel [data-restore]:enabled')
  await expand()
  await mode('preview')
  await enter(preview)
  await snap('preview',previewError)
  await diagnostics(previewError,'cleanup.preview')
  await app.resize([500,480])
  await snap('compact',previewError)
  await app.resize([1100,720])
  await mode('normal')
  await enter(previewError+' button:enabled')
  await visible(confirm)
  const before=await snap('before',items)
  assert.ok(before.includes(a.name)&&before.includes(b.name))
  const draft=join(kept.path,'draft.txt')
  await writeFile(draft,'SECRET')
  await enter(confirm)
  await snap('changed',confirmError+'[data-outcome=changed]')
  await gone(confirm)
  assert.equal(await readFile(draft,'utf8'),'SECRET')
  assert.ok((await stat(clean.path)).isDirectory())
  await enter(confirmError+' button:enabled')
  await visible(confirm)
  await snap('kept',items)
  assert.equal((await snapshot()).confirmations.length,1)
  await mode('lose')
  await enter(confirm)
  const uncertain=confirmError+'[data-outcome=unknown]'
  await snap('uncertain',uncertain)
  const sent=await snapshot()
  assert.equal(sent.confirmations.length,2)
  assert.notEqual(sent.confirmations[0].payload.token,sent.confirmations[1].payload.token)
  assert.deepEqual(sent.confirmations[1].payload.worktreeIds,[clean.worktreeId])
  assert.equal(sent.checks.at(-1),sent.confirmations[1].id)
  await enter(uncertain+' button:enabled')
  await wait(n=>window.cleanupTest.checks.length>n,sent.checks.length)
  await mode('normal')
  await enter(uncertain+' button:enabled')
  await snap('cleaned','.worktree-cleanup .cleanup-result')
  assert.deepEqual((await snapshot()).confirmations,sent.confirmations)
  await assert.rejects(stat(clean.path),{code:'ENOENT'})
  assert.equal(await readFile(draft,'utf8'),'SECRET')
  await app.restart()
  await app.resize([1100,720])
  await enter('.activity-rail button:nth-of-type(3):enabled')
  await manage()
  await expand()
  await enter(preview)
  const remaining=await snap('reopened',items)
  assert.ok(remaining.includes(a.name)&&!remaining.includes(b.name)&&!remaining.includes(c.name))
  await gone(confirm)
  await gone('.management-issue')
  assert.equal((await call('cleanup.policy')).days,7)
  assert.deepEqual((await rows()).map(p=>[p.worktreeId,p.state]),[[kept.worktreeId,'Pronta'],[clean.worktreeId,'Recolhida']])
  assert.equal(await readFile(draft,'utf8'),'SECRET')
  for(const {path} of [a,b,c])assert.equal(execFileSync('git',['-C',path,'branch','--show-current'],{encoding:'utf8'}).trim(),'main')
})

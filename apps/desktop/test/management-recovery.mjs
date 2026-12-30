import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {writeFile,mkdir,readFile} from 'node:fs/promises'
import {join} from 'node:path'
import test from 'node:test'
import {setTimeout as delay} from 'node:timers/promises'
import {command} from '@mirai/contracts'
import {buildFixtures,desktop} from '../review/harness.mjs'

const output=process.env.MIRAI_TAB_CAPTURES
const issue=action=>'.recovery-list .management-issue[data-operation="workspace.'+action+'"]'
const list=issue('projects'),add=issue('addProjects'),order=issue('reorderProjects')
const branch='.recovery-list .project-branch-issue'
const submit='.activity-management .form button[type=submit]:enabled'
const down='.managed-projects > li:first-child .managed-project .actions button:nth-of-type(2):enabled'
const items='.managed-projects'
const local='.managed-preparation[data-state=AguardaEscolha]'
const failed='.managed-preparation[data-state=Falhou]'
const panel='dialog:has(> .dialog-body > .tab-diagnostics)'
await buildFixtures()
for(const locale of ['pt-BR','en-US'])test(`Manage activity projects · ${locale}`,async t=>{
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
  const source='SECRET.txt'
  async function register(name,manifest=false){
    const path=join(app.dir,name)
    const git=(...args)=>execFileSync('git',['-C',path,...args])
    execFileSync('git',['init','-q','-b','main',path])
    if(manifest){
      await writeFile(join(path,'mirai.json'),JSON.stringify({worktree:{copyFromLocalClone:[source]}}))
      git('add','mirai.json')
      git('remote','add','origin',join(app.dir,'absent.git'))
    }
    git('-c','user.name=Fixture','-c','user.email=fixture@example.invalid','-c','commit.gpgSign=false',
      'commit','-q','--allow-empty','-m','init')
    const {id}=await call('project.save',{path,reference:'main'},{environmentId:app.scope.environmentId})
    return {name,id,path}
  }
  const a=await register(pt?'portal-clientes':'customer-portal')
  const b=await register(pt?'pagamentos':'payments')
  const c=await register(pt?'relatorios':'reports',true)
  const selection=[a,b].map(p=>({projectId:p.id,reference:'main'}))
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
  const initial=await ready(2)
  const note=join(initial[0].path,'draft.txt')
  await writeFile(note,'SECRET')
  // Start the fault after the prepared worktrees are part of the initial
  // snapshot. A late creation event otherwise triggers a second list read.
  await app.restart()
  await app.resize([1100,720])
  await app.eval(()=>{
    const api=window.mirai
    const test={mode:'list',adds:[],orders:[],reads:0,actions:[]}
    window.managementTest=test
    const fail=code=>{throw Object.assign(Error('SECRET /private-folder/'),{code})}
    window.mirai={...api,command:async request=>{
      if(request.action==='workspace.projects'){
        test.reads++
        if(test.mode==='list'||test.mode==='offline'||test.mode==='loseAdd')fail('activityUnavailable')
      }
      if(request.action==='project.branches'&&test.mode==='branch')fail('EACCES')
      if(request.action==='worktree.retry'||request.action==='worktree.useLocal')test.actions.push(request.action)
      if(request.action==='workspace.addProjects'){
        test.adds.push(request.payload.selection)
        if(test.mode==='deny')fail('EACCES')
        const result=await api.command(request)
        if(test.mode==='loseAdd'){
          test.mode='offline'
          fail('serviceDisconnected')
        }
        return result
      }
      if(request.action==='workspace.reorderProjects'){
        test.orders.push(request.payload.projectIds)
        if(test.mode==='deny')fail('EACCES')
        if(test.mode==='race'){
          const [a,b,c]=request.payload.previousProjectIds
          await api.command({...request,operationId:crypto.randomUUID(),payload:{...request.payload,projectIds:[a,c,b]}})
        }
        const result=await api.command(request)
        if(test.mode==='loseOrder')fail('serviceDisconnected')
        return result
      }
      return api.command(request)
    }}
  })
  const mode=value=>app.eval(value=>{window.managementTest.mode=value},value)
  const snapshot=()=>app.eval(()=>window.managementTest)
  const names=(...projects)=>wait(names=>JSON.stringify(Array.from(document.querySelectorAll('.managed-project strong'),
    el=>el.textContent))===JSON.stringify(names),projects.map(p=>p.name))
  await manage()
  await snap('list',list+'[data-outcome=unavailable]')
  await diagnostics(list,'workspace.projects')
  await mode('normal')
  await enter(list+' button:enabled')
  await names(a,b)
  await snap('before',items)
  await mode('branch')
  await enter('.activity-management .project-search input')
  await snap('branch',branch)
  await mode('deny')
  await enter(branch+' button:enabled')
  await enter(submit)
  await snap('add',add+'[data-outcome=unchanged]')
  await visible('.picked-project .choice-trigger[value=main]')
  assert.deepEqual(await rows(),initial)
  await app.resize([500,480])
  await snap('compact',add)
  await app.resize([1100,720])
  await enter(add+' button:enabled')
  await gone(add)
  await mode('loseAdd')
  await enter(submit)
  const pending=add+'[data-outcome=unknown]'
  await snap('uncertain',pending)
  await gone(list)
  const {reads}=await snapshot()
  await enter(pending+' button:enabled')
  await wait(n=>window.managementTest.reads>n,reads)
  await visible(pending)
  await mode('normal')
  await enter(pending+' button:enabled')
  await gone(add)
  await names(a,b,c)
  await snap('added','.managed-projects li:last-child .managed-project')
  const addition=[{projectId:c.id,reference:'main'}]
  assert.deepEqual((await snapshot()).adds,[addition,addition])
  await snap('local',local)
  await enter(local+' button[data-use-local]:enabled')
  await snap('preparation',failed)
  const third=(await rows())[2]
  assert.equal(third.issue.code,'copyFailed')
  await writeFile(join(c.path,source),'SECRET')
  await enter(failed+' button[data-retry-preparation]:enabled')
  const prepared=await ready(3)
  assert.equal(prepared[2].worktreeId,third.worktreeId)
  assert.equal(await readFile(join(prepared[2].path,source),'utf8'),'SECRET')
  await gone('.managed-preparation')
  await snap('prepared',items)
  assert.deepEqual((await snapshot()).actions,['worktree.useLocal','worktree.retry'])
  await mode('deny')
  await enter(down)
  await snap('order',order+'[data-outcome=unchanged]')
  assert.deepEqual(await rows(),prepared)
  await enter(order+' button:enabled')
  await gone(order)
  await mode('race')
  await enter(down)
  await snap('changed',order+'[data-outcome=changed]')
  await names(a,c,b)
  await enter(order+' button:enabled')
  await gone(order)
  await mode('loseOrder')
  await enter(down)
  await names(c,a,b)
  await gone(order)
  await snap('ordered',items)
  assert.equal((await snapshot()).orders.length,3)
  await mode('normal')
  await app.stopService()
  const notice='.recovery-list .service-recovery'
  await snap('offline',notice)
  await app.resumeService()
  await gone(notice)
  await names(c,a,b)
  await app.restart()
  await app.resize([1100,720])
  await manage()
  await names(c,a,b)
  await snap('reopened',items)
  assert.deepEqual((await rows()).map(p=>p.worktreeId),[prepared[2],prepared[0],prepared[1]].map(p=>p.worktreeId))
  assert.equal(await readFile(note,'utf8'),'SECRET')
})

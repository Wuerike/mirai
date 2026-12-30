import {unobstructed} from '../review/recovery.mjs'
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {writeFile,mkdir,readFile} from 'node:fs/promises'
import {join} from 'node:path'
import test from 'node:test'
import {setTimeout as delay} from 'node:timers/promises'
import {command} from '@mirai/contracts'
import {buildFixtures,desktop} from '../review/harness.mjs'

const output=process.env.MIRAI_TAB_CAPTURES
const section='.project-remove'
const issue='.recovery-list .project-removal-issue'
const remove=section+' > button.danger'
const confirm='dialog .dialog-actions button.danger:enabled'
const verify=issue+' button:first-of-type:enabled'
const projects='.activity-rail button:nth-of-type(2):enabled'
const panel='dialog:has(> .dialog-body > .tab-diagnostics)'
await buildFixtures()
for(const locale of ['pt-BR','en-US'])test(`Project removal recovery · ${locale}`,async t=>{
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
    await app.eval(s=>document.querySelector(s).scrollIntoView({block:'nearest'}),selector)
    await delay(80)
    const result=await app.eval(s=>{
      const el=document.querySelector(s),box=el.getBoundingClientRect()
      return {text:el.innerText,count:document.querySelectorAll(s).length,
        fits:box.top>=-1&&box.left>=-1&&box.right<=innerWidth+1&&box.bottom<=innerHeight+1&&el.scrollWidth<=el.clientWidth+1}
    },selector)
    assert.equal(result.count,1,code)
    assert.ok(result.fits,code+JSON.stringify(await app.eval(s=>document.querySelector(s).getBoundingClientRect().toJSON(),selector)))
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
  const target={environmentId:app.scope.environmentId}
  const call=(action,payload={})=>app.eval(request=>window.mirai.command(request),command(action,target,payload))
  const list=async()=>(await call('catalog.list')).projects
  async function register(name){
    const path=join(app.dir,name)
    execFileSync('git',['init','-q','-b','main',path])
    execFileSync('git',['-C',path,'-c','user.name=Fixture','-c','user.email=fixture@example.invalid',
      '-c','commit.gpgSign=false','commit','-q','--allow-empty','-m','init'])
    await writeFile(join(path,'draft.txt'),'SECRET')
    const {id}=await call('project.save',{path,reference:'main'})
    return {name,id,path}
  }
  await visible('.home')
  const one=await register(pt?'aplicativo':'application')
  const many=await register(pt?'biblioteca':'library')
  const lost=await register(pt?'portal-clientes':'customer-portal')
  const acknowledged=await register(pt?'relatorios':'reports')
  await app.eval(()=>{
    const api=window.mirai
    const state={mode:'normal',requests:[],reads:0}
    window.removalTest=state
    const fail=code=>{throw Object.assign(Error('SECRET /private-folder/'),{code})}
    window.mirai={...api,command:async request=>{
      if(request.action==='catalog.list'){
        state.reads++
        if(state.mode==='offline')fail('serviceDisconnected')
      }
      if(request.action==='project.remove'){
        state.requests.push(request.payload.projectId)
        if(state.mode==='deny')fail('EACCES')
        const value=await api.command(request)
        if(state.mode==='lose'||state.mode==='refresh'){
          const lost=state.mode==='lose'
          state.mode='offline'
          if(lost)fail('serviceDisconnected')
        }
        return value
      }
      return api.command(request)
    }}
  })
  const mode=value=>app.eval(value=>{window.removalTest.mode=value},value)
  const snapshot=()=>app.eval(()=>window.removalTest)
  async function choose({name}){
    await wait(name=>[...document.querySelectorAll('.nav-entry-name')].some(el=>el.textContent===name),name)
    await app.eval(name=>[...document.querySelectorAll('.nav-entry-name')].find(el=>el.textContent===name).closest('button').focus(),name)
    await app.key('Enter')
    await wait(name=>document.querySelector('.project-detail h1')?.textContent===name,name)
  }
  async function associate(project,count){
    await choose(project)
    await enter(remove+':enabled')
    await visible(confirm)
    for(let index=1;index<=count;index++){
      await call('workspace.create',{title:(pt?'Revisão ':'Review ')+project.name+' '+index,
        selection:[{projectId:project.id,reference:'main'}],accessMode:'full-access'})
    }
    await enter(confirm)
    const cause=count===1?'projectInUseOne':'projectInUseMany'
    await snap(count===1?'one':'many',issue+'[data-cause="'+cause+'"][data-outcome=unavailable]')
    await visible(remove+':disabled')
    assert.equal((await list()).find(p=>p.id===project.id).workspaces.length,count)
  }
  await enter(projects)
  await choose(lost)
  await enter(remove+':enabled')
  await visible('dialog .dialog-actions button:first-child:focus')
  await snap('confirm','dialog:has(.dialog-actions button.danger)')
  await app.key('Escape')
  await gone(confirm)
  await visible(remove+':focus')
  assert.deepEqual((await snapshot()).requests,[])
  // The same folder is registered again while another window's confirmation is open.
  await enter(remove+':enabled')
  await visible(confirm)
  const oldId=lost.id
  await call('project.remove',{projectId:oldId})
  lost.id=(await call('project.save',{path:lost.path,reference:'main'})).id
  assert.notEqual(lost.id,oldId)
  const before=(await snapshot()).reads
  await enter(confirm)
  await wait(n=>window.removalTest.reads>n,before)
  await gone(confirm)
  await choose(one)
  assert.deepEqual((await snapshot()).requests,[oldId,oldId])
  assert.ok((await list()).some(p=>p.id===lost.id))
  await associate(one,1)
  await associate(many,2)
  await choose(one)
  await visible(remove+':disabled')
  await snap('blocked',section)
  await choose(lost)
  await mode('deny')
  await enter(remove+':enabled')
  await enter(confirm)
  await snap('unavailable',issue+'[data-outcome=unchanged]')
  await diagnostics(issue,'project.remove')
  await enter(verify)
  await visible(confirm)
  assert.deepEqual((await snapshot()).requests,[oldId,oldId,one.id,many.id,lost.id])
  await mode('lose')
  await enter(confirm)
  await snap('uncertain',issue+'[data-outcome=unknown]')
  await app.resize([500,480])
  await snap('compact',issue)
  await app.resize([1100,720])
  const {reads,requests}=await snapshot()
  assert.deepEqual(requests,[oldId,oldId,one.id,many.id,lost.id,lost.id])
  await enter(verify)
  await wait(n=>window.removalTest.reads>n,reads)
  await visible(verify)
  await mode('normal')
  await enter(verify)
  await gone(issue)
  await wait(name=>![...document.querySelectorAll('.nav-entry-name')].some(el=>el.textContent===name),lost.name)
  assert.deepEqual((await snapshot()).requests,requests)
  assert.ok(!(await list()).some(p=>p.id===lost.id))
  await choose(acknowledged)
  await mode('refresh')
  await enter(remove+':enabled')
  await enter(confirm)
  await snap('refresh',issue+'[data-outcome=changed]')
  await mode('normal')
  await enter(verify)
  await wait(name=>![...document.querySelectorAll('.nav-entry-name')].some(el=>el.textContent===name),acknowledged.name)
  assert.deepEqual((await snapshot()).requests,[...requests,acknowledged.id])
  await choose(many)
  await visible(remove+':disabled')
  await snap('recovered',section)
  await app.restart()
  await app.resize([1100,720])
  await visible('.home')
  await enter(projects)
  await choose(many)
  await visible(remove+':disabled')
  await snap('reopened',section)
  const catalog=await list()
  assert.deepEqual(catalog.map(p=>p.id).sort(),[one.id,many.id].sort())
  assert.equal(catalog.find(p=>p.id===many.id).workspaces.length,2)
  assert.equal(catalog.find(p=>p.id===one.id).workspaces.length,1)
  for(const {path} of [lost,acknowledged,one,many]){
    assert.equal(await readFile(join(path,'draft.txt'),'utf8'),'SECRET')
    assert.equal(execFileSync('git',['-C',path,'branch','--show-current'],{encoding:'utf8'}).trim(),'main')
  }
})

import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {writeFile,mkdir,readFile,realpath} from 'node:fs/promises'
import {join} from 'node:path'
import test from 'node:test'
import {setTimeout as delay} from 'node:timers/promises'
import {command} from '@mirai/contracts'
import {buildFixtures,desktop} from '../review/harness.mjs'

const output=process.env.MIRAI_TAB_CAPTURES
const issue=op=>'.base-issue[data-operation="'+op+'"]'
const check=issue('base.check'),preview=issue('base.preview'),start=issue('base.start')
const trigger='.tool-actions [data-base-preview]'
const dialog='dialog.base-preview'
const confirm=dialog+' .dialog-actions .primary:enabled'
const panel='dialog:has(> .dialog-body > .tab-diagnostics)'
await buildFixtures()
for(const locale of ['pt-BR','en-US'])test(`Base preview recovery · ${locale}`,async t=>{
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
  const hooks=join(app.dir,'empty-hooks'),remote=join(app.dir,'origin.git')
  execFileSync('git',['init','--bare','-q','-b','main',remote])
  await mkdir(hooks)
  git('config','--local','protocol.allow','never')
  git('config','--local','protocol.file.allow','always')
  git('config','--local','core.hooksPath',hooks)
  git('config','--local','user.name','Fixture')
  git('config','--local','user.email','fixture@example.invalid')
  git('config','--local','commit.gpgSign','false')
  const name='route.ts',original='const total = 1\n',edited='const total = 2\n'
  await writeFile(join(repo,name),original)
  git('add',name)
  git('commit','-q','-m','init')
  git('remote','add','origin',remote)
  git('push','-q','-u','origin','main')
  const {id}=await call('project.save',{path:repo,reference:'main'},{environmentId:app.scope.environmentId})
  await app.eval(()=>{
    const api=window.mirai
    const state={mode:'check',starts:[],checks:[]}
    window.baseTest=state
    const fail=code=>{throw Object.assign(Error('SECRET /private-folder/'),{code})}
    window.mirai={...api,command:async request=>{
      const {action,payload,operationId}=request
      if(action==='github.pr')return {checks:[]}
      if(action==='git.status'&&state.mode==='offline')fail('gitStatus')
      if(action==='base.check'&&state.mode==='check')fail('baseFetchFailed')
      if(action==='base.preview'){
        if(state.mode==='preview')fail('refUnavailable')
        if(state.mode==='forecast')return {...await api.command(request),conflicts:null}
      }
      if(action==='base.pending'&&payload.operationId){
        state.checks.push(payload.operationId)
        if(state.mode==='offline')fail('serviceDisconnected')
      }
      if(action==='base.start'){
        state.starts.push({id:payload.operationId??operationId,dirty:payload.preview.dirty,revision:payload.preview.revision})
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
  const mode=value=>app.eval(value=>{window.baseTest.mode=value},value)
  const snapshot=()=>app.eval(()=>window.baseTest)
  await call('workspace.addProjects',{selection:[{projectId:id,reference:'main'}]})
  await visible('[data-root="'+id+'"] .tree-head-tools')
  const [checkout]=(await call('workspace.projects')).projects
  assert.equal(checkout.state,'Pronta')
  assert.ok((await realpath(checkout.path)).startsWith(join(path,'worktrees')+'/'))
  const work=(...args)=>execFileSync('git',['-C',checkout.path,...args],{encoding:'utf8'}).trim()
  const initial=work('rev-parse','HEAD'),branch=work('branch','--show-current')
  const file=join(checkout.path,name),note=join(checkout.path,'notes.txt')
  await writeFile(join(repo,name),edited)
  git('commit','-q','-a','-m',pt?'Atualizar o total':'Update the total')
  git('push','-q','origin','main')
  const next=git('rev-parse','HEAD').toString().trim()
  assert.notEqual(initial,next)
  async function changes(){
    await showPanel()
    const toggle='[data-root="changes:'+id+'"] .tree-head-toggle'
    await enter('.explorer-tab:nth-of-type(2)')
    await visible(toggle)
    if(await app.eval(s=>document.querySelector(s).ariaExpanded==='false',toggle))await enter(toggle)
  }
  await changes()
  await snap('check',check)
  await diagnostics(check,'base.check')
  await app.resize([500,480])
  await changes()
  await snap('compact',check)
  await app.resize([1100,720])
  await changes()
  await mode('normal')
  await enter(check+' button:enabled')
  await visible(trigger+':enabled')
  await snap('incoming','.changes .tool-actions')
  await mode('preview')
  await enter(trigger)
  await snap('preview',preview)
  await mode('normal')
  work('switch','-q','--detach',initial)
  await enter(preview+' button:enabled')
  await wait((s,old)=>document.querySelector(s)?.innerText&&document.querySelector(s).innerText!==old,preview,messages.preview)
  await snap('detached',preview)
  work('switch','-q',branch)
  await mode('forecast')
  await enter(preview+' button:enabled')
  await visible(confirm)
  await snap('forecast',dialog)
  await app.key('Escape')
  await gone(dialog)
  assert.deepEqual((await snapshot()).starts,[])
  await mode('normal')
  await enter(trigger+':enabled')
  await visible(confirm)
  await snap('confirm',dialog)
  await writeFile(note,'draft',{flag:'wx'})
  await enter(confirm)
  await visible(start+'[data-outcome=changed]')
  await snap('stale',dialog)
  assert.equal(work('rev-parse','HEAD'),initial)
  assert.equal(await readFile(file,'utf8'),original)
  assert.equal(await readFile(note,'utf8'),'draft')
  await enter(dialog+' '+start+' button:enabled')
  await gone(start)
  await visible(confirm)
  await snap('dirty',dialog)
  assert.equal((await snapshot()).starts.length,1)
  await mode('lose')
  await enter(confirm)
  await visible(start+'[data-outcome=unknown]')
  await snap('unknown',dialog)
  const {starts}=await snapshot()
  assert.deepEqual(starts.map(s=>s.dirty),[false,true])
  assert.notEqual(starts[0].revision,starts[1].revision)
  assert.equal(work('rev-parse','HEAD'),next)
  assert.equal(await readFile(note,'utf8'),'draft')
  await app.key('Escape')
  await gone(dialog)
  await visible(start+'[data-outcome=unknown]')
  await visible('.changes-issue[data-operation="git.status"]')
  await enter('.explorer-tab:nth-of-type(1)')
  await gone(start)
  await changes()
  await snap('pending',start)
  await mode('normal')
  await enter(start+' button:enabled')
  await gone(start)
  await gone(trigger)
  assert.deepEqual((await snapshot()).starts,starts)
  assert.ok((await snapshot()).checks.includes(starts[1].id))
  await wait(()=>document.querySelector('.changes .tool-actions')?.innerText.includes('origin/main'))
  await snap('restored','.changes .tool-actions')
  assert.equal(await readFile(file,'utf8'),edited)
  assert.equal(work('stash','list'),'')
  await app.restart()
  await app.resize([1100,720])
  await changes()
  await wait(()=>document.querySelector('.changes .tool-actions')?.innerText.includes('origin/main'))
  await snap('reopened','.changes .tool-actions')
  assert.equal(work('rev-parse','HEAD'),next)
  assert.equal(await readFile(note,'utf8'),'draft')
  assert.equal(work('branch','--show-current'),branch)
  assert.equal(work('stash','list'),'')
})

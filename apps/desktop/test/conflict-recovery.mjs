import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {writeFile,mkdir,readFile,realpath} from 'node:fs/promises'
import {join} from 'node:path'
import test from 'node:test'
import {setTimeout as delay} from 'node:timers/promises'
import {command} from '@mirai/contracts'
import {buildFixtures,desktop} from '../review/harness.mjs'

const output=process.env.MIRAI_TAB_CAPTURES
const issue=op=>'.conflict-issue[data-operation="'+op+'"]'
const read=issue('base.read'),resolve=issue('base.resolve')
const abort='dialog '+issue('base.abort'),finish='dialog '+issue('base.finish')
const mark='.base-editor [data-resolve]:enabled',complete='.base-editor [data-finish]:enabled'
const editor='.base-code .view-line'
const panel='dialog:has(> .dialog-body > .tab-diagnostics)'
await buildFixtures()
for(const locale of ['pt-BR','en-US'])test(`Conflict editor recovery · ${locale}`,async t=>{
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
  await call('workspace.addProjects',{selection:[{projectId:id,reference:'main'}]})
  await visible('[data-root="'+id+'"] .tree-head-tools')
  const [checkout]=(await call('workspace.projects')).projects
  assert.equal(checkout.state,'Pronta')
  assert.ok((await realpath(checkout.path)).startsWith(join(path,'worktrees')+'/'))
  const work=(...args)=>execFileSync('git',['-C',checkout.path,...args],{encoding:'utf8'}).trim()
  const initial=work('rev-parse','HEAD'),branch=work('branch','--show-current')
  const file=join(checkout.path,name)
  const mine='const total = 3\n',manual='const total = 5',external='const total = 7',final='const total = 12'
  await writeFile(file,mine)
  work('commit','-q','-a','-m','activity')
  const current=work('rev-parse','HEAD')
  assert.notEqual(initial,current)
  await writeFile(join(repo,name),edited)
  git('commit','-q','-a','-m','upstream')
  git('push','-q','origin','main')
  const incoming=git('rev-parse','HEAD').toString().trim()
  const target={...app.scope,projectId:id,worktreeId:checkout.worktreeId}
  const preview=await call('base.preview',{},target)
  const {op}=await call('base.start',{preview,operationId:crypto.randomUUID()},target)
  assert.equal(op.stage,'merge')
  const before=await readFile(file,'utf8')
  assert.ok(before.includes('<<<<<<<'))
  await app.eval(()=>{
    const api=window.mirai
    const state={mode:'read',resolutions:[],checks:[],finishes:0,aborts:0}
    window.conflictTest=state
    const fail=code=>{throw Object.assign(Error('SECRET /private-folder/'),{code})}
    window.mirai={...api,command:async request=>{
      const {action,payload}=request
      if(action==='github.pr')return {checks:[]}
      if(action==='base.guide')fail('EACCES')
      if(action==='base.read'&&state.mode==='read')fail('EACCES')
      if(action==='base.pending'&&state.mode==='pending')fail('serviceDisconnected')
      if(action==='base.pending'&&payload.operationId){
        state.checks.push(payload.operationId)
        if(state.mode==='offline')fail('serviceDisconnected')
      }
      if(action==='base.finish')state.finishes++
      if(action==='base.abort')state.aborts++
      if((action==='base.finish'||action==='base.abort')&&state.mode==='deny')fail('EACCES')
      if(action==='base.resolve'){
        state.resolutions.push({id:payload.operationId,text:payload.result,revision:payload.revision})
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
  const mode=value=>app.eval(value=>{window.conflictTest.mode=value},value)
  const snapshot=()=>app.eval(()=>window.conflictTest)
  const toggle='[data-root="changes:'+id+'"] .tree-head-toggle'
  await enter('.explorer-tab:nth-of-type(2)')
  await visible(toggle)
  if(await app.eval(s=>document.querySelector(s).ariaExpanded==='false',toggle))await enter(toggle)
  await visible('.changes-sync-actions button:last-child')
  await mode('pending')
  await enter('.changes-sync-actions button:last-child')
  const pending='.shell > .recovery-layer '+issue('base.pending')
  await visible(pending)
  if(await app.eval(()=>!!document.querySelector('.shell[data-explorer-collapsed=true].with-explorer')))
    await enter('[data-explorer-toggle]')
  await snap('pending',pending)
  await mode('read')
  await enter(pending+' button:enabled')
  await snap('read',read)
  await diagnostics(read,'base.read')
  assert.ok(!messages.details.includes(name)&&!messages.details.includes(op.id))
  await app.resize([500,480])
  await snap('compact',read)
  await app.resize([1100,720])
  await mode('normal')
  await enter(read+' button:enabled')
  await gone(read)
  const expectText=text=>wait((s,v)=>document.querySelector(s)?.textContent.replaceAll('\u00a0',' ')===v,editor,text)
  async function edit(text){
    await visible(editor)
    const point=await app.eval(s=>{
      const line=document.querySelector(s)
      line.scrollIntoView({block:'nearest'})
      const rect=line.getBoundingClientRect()
      return [rect.left+5,rect.top+7]
    },editor)
    await app.clickAt(...point)
    await wait(()=>!!document.activeElement.closest('.base-code'))
    await app.selectAll()
    await app.type(text)
    await expectText(text)
    await visible(mark)
  }
  await edit(manual)
  await snap('manual','.base-code')
  await enter('.base-editor [data-abort]:enabled')
  await snap('abort','dialog')
  await mode('deny')
  await enter('dialog .danger:enabled')
  await visible(abort)
  await snap('abort-denied','dialog')
  await app.key('Escape')
  await gone('dialog')
  await expectText(manual)
  assert.equal(await readFile(file,'utf8'),before)
  await mode('normal')
  await writeFile(file,external)
  await enter(mark)
  await snap('stale',resolve+'[data-outcome=changed]')
  assert.equal(await readFile(file,'utf8'),external)
  await enter(resolve+' button:enabled')
  await visible('.conflict-draft textarea:read-only')
  await expectText(external)
  await snap('revised','.conflict-draft')
  assert.equal(await app.eval(()=>document.querySelector('.conflict-draft textarea').value),manual)
  await edit(final)
  await mode('lose')
  await enter(mark)
  await snap('unknown',resolve+'[data-outcome=unknown]')
  const {resolutions}=await snapshot()
  assert.deepEqual(resolutions.map(r=>r.text),[manual,final])
  assert.notEqual(resolutions[0].revision,resolutions[1].revision)
  assert.equal(await readFile(file,'utf8'),final)
  await mode('normal')
  await enter(resolve+' button:enabled')
  await gone(resolve)
  await visible(complete)
  await snap('resolved','.base-editor > header')
  assert.deepEqual((await snapshot()).resolutions,resolutions)
  assert.ok((await snapshot()).checks.includes(resolutions[1].id))
  assert.equal(work('diff','--name-only','--diff-filter=U'),'')
  assert.equal(work('show',':'+name),final)
  await enter(complete)
  await snap('finish','dialog')
  await mode('deny')
  await enter('dialog .primary:enabled')
  await visible(finish)
  await snap('denied','dialog')
  assert.equal(work('rev-parse','HEAD'),current)
  await mode('normal')
  await enter(finish+' button:enabled')
  await gone('dialog')
  assert.equal((await snapshot()).finishes,1)
  await enter(complete)
  await enter('dialog .primary:enabled')
  await gone('.base-editor')
  await visible('.diff-view')
  assert.equal((await snapshot()).finishes,2)
  assert.equal((await snapshot()).aborts,1)
  assert.equal(work('log','-1','--format=%P'),current+' '+incoming)
  await app.restart()
  await app.resize([1100,720])
  await visible('.diff-view .diff-body')
  await gone('.base-editor')
  await snap('reopened','.diff-bar')
  assert.equal(work('branch','--show-current'),branch)
  assert.equal(work('status','--porcelain'),'')
  assert.equal(await readFile(file,'utf8'),final)
  assert.equal((await call('base.pending',{},target)).op,null)
})

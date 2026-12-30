import {unobstructed} from '../review/recovery.mjs'
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {writeFile,mkdir,readFile,realpath} from 'node:fs/promises'
import {join} from 'node:path'
import test from 'node:test'
import {setTimeout as delay} from 'node:timers/promises'
import {command} from '@mirai/contracts'
import {buildFixtures,desktop} from '../review/harness.mjs'

const output=process.env.MIRAI_TAB_CAPTURES
const issue=op=>'.advice-issue[data-operation="'+op+'"]'
const guide=issue('base.guide'),check=issue('base.read'),apply=issue('base.apply')
const field='.base-guide textarea',send='.base-guide [data-analysis]:enabled',approve='.base-guide [data-approve]:enabled'
const mark='.base-editor [data-resolve]:enabled',complete='.base-editor [data-finish]:enabled'
const editor='.base-code .view-line'
const panel='dialog:has(> .dialog-body > .tab-diagnostics)'
await buildFixtures()
for(const locale of ['pt-BR','en-US'])test(`Guidance recovery · ${locale}`,async t=>{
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
  const mine='const total = 3\n',manual='const total = 5'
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
  const index=work('ls-files','--unmerged')
  assert.ok(index.includes(name))
  const question=pt?'Como combinar os totais?':'How do I combine the totals?'
  await app.eval(pt=>{
    const api=window.mirai
    const state={mode:'provider',requests:[],reads:0,resolutions:0}
    window.guideTest=state
    const fail=code=>{throw Object.assign(Error('SECRET /private-folder/'),{code})}
    window.mirai={...api,command:async request=>{
      const {action,payload}=request
      if(action==='github.pr')return {checks:[]}
      if(action==='base.guide'){
        state.requests.push(payload)
        if(state.mode==='provider')fail('providerUnavailable')
        if(state.mode==='invalid')return {message:'SECRET',proposals:[{index:22}]}
        if(state.mode==='lost')fail('serviceDisconnected')
        return {message:pt?'Revise os dois valores.':'Review both values.',proposals:[{
          index:0,mine:pt?'Total local':'Local total',incoming:pt?'Total da base':'Base total',
          reason:pt?'Preserve as duas parcelas.':'Keep both terms.',result:'const total = 3 + 2\n'
        }]}
      }
      if(action==='base.read'){
        state.reads++
        if(state.mode==='read')fail('EACCES')
      }
      if(action==='base.resolve')state.resolutions++
      return api.command(request)
    }}
  },pt)
  const mode=value=>app.eval(value=>{window.guideTest.mode=value},value)
  const snapshot=()=>app.eval(()=>window.guideTest)
  const toggle='[data-root="changes:'+id+'"] .tree-head-toggle'
  await enter('.explorer-tab:nth-of-type(2)')
  await visible(toggle)
  if(await app.eval(s=>document.querySelector(s).ariaExpanded==='false',toggle))await enter(toggle)
  await enter('[data-base-resume]')
  await visible('.base-guide')
  if(await app.eval(()=>!!document.querySelector('.shell[data-explorer-collapsed=true].with-explorer')))
    await enter('[data-explorer-toggle]')
  await enter('.base-guide summary')
  await app.eval(s=>document.querySelector(s).focus(),field)
  await app.type(question)
  const focused=s=>wait(s=>document.activeElement===document.querySelector(s),s)
  async function review(count){
    await enter(guide+' button:enabled')
    await gone(guide)
    await focused(field)
    assert.equal(await app.eval(s=>document.querySelector(s).value,field),question)
    assert.equal((await snapshot()).requests.length,count)
  }
  await enter(send)
  await snap('provider',guide)
  await diagnostics(guide,'base.guide')
  for(const secret of [question,name,op.id,original.trim(),mine.trim()])assert.ok(!messages.details.includes(secret))
  await app.resize([500,480])
  await snap('compact',guide)
  await app.resize([1100,720])
  await review(1)
  await mode('invalid')
  await enter(send)
  await snap('invalid',guide)
  await review(2)
  await mode('lost')
  await enter(send)
  await snap('unknown',guide+'[data-outcome=unknown]')
  await review(3)
  await mode('ok')
  await enter(send)
  await visible(approve)
  await snap('suggestion','.base-guide section')
  const accepted=await snapshot()
  assert.equal(accepted.requests.length,4)
  for(const request of accepted.requests){
    assert.equal(request.id,op.id)
    assert.equal(request.question,question)
    assert.equal(request.file,name)
    assert.equal(request.provider,'codex')
    assert.deepEqual(request.history,[])
  }
  await mode('read')
  await enter(approve)
  await snap('read',check)
  await mode('ok')
  const reads=(await snapshot()).reads
  assert.ok(reads>accepted.reads)
  await enter(check+' button:enabled')
  await gone(check)
  await focused(approve)
  assert.equal((await snapshot()).reads,reads)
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
  await enter(approve)
  await snap('stale',apply+'[data-outcome=changed]')
  await expectText(manual)
  await enter(apply+' button:nth-of-type(3)')
  await gone(apply)
  await expectText(manual)
  await snap('manual','.base-code')
  assert.equal(await readFile(file,'utf8'),before)
  assert.equal(work('ls-files','--unmerged'),index)
  assert.equal((await snapshot()).resolutions,0)
  await enter(mark)
  await visible(complete)
  const done=await snapshot()
  assert.equal(done.requests.length,4)
  assert.equal(done.resolutions,1)
  assert.equal(work('diff','--name-only','--diff-filter=U'),'')
  assert.equal(work('show',':'+name),manual)
  await app.restart()
  await app.resize([1100,720])
  await visible(complete)
  await snap('reopened','.base-editor')
  assert.equal(work('rev-parse','HEAD'),current)
  assert.equal(work('rev-parse','MERGE_HEAD'),incoming)
  assert.equal(work('branch','--show-current'),branch)
  assert.equal(work('show',':'+name),manual)
  assert.equal(await readFile(file,'utf8'),manual)
})

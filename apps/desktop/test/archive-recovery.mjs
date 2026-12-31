import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {writeFile,mkdir,readFile,rename} from 'node:fs/promises'
import {join} from 'node:path'
import test from 'node:test'
import {setTimeout as delay} from 'node:timers/promises'
import {command} from '@mirai/contracts'
import {buildFixtures,desktop} from '../review/harness.mjs'

const output=process.env.MIRAI_TAB_CAPTURES
const issue=action=>'.archive-recovery[data-operation="'+action+'"]'
const archive='.archive-panel [data-archive]'
const restore='.archive-panel [data-restore]'
const days='.archive-panel .narrow-field input[type=number]'
const confirm='.archive-confirm button.primary:enabled'
const risks='.archive-confirm .archive-risks'
const previewError=issue('archive.preview')
const archiveError=issue('workspace.archive')
const restoreError=issue('workspace.restore')
const stateError=issue('archive.state')
const panel='dialog:has(> .dialog-body > .tab-diagnostics)'
await buildFixtures()
for(const locale of ['pt-BR','en-US'])test(`Archive and restore an activity · ${locale}`,async t=>{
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
        fits:box.width>0&&box.height>0&&box.top>=-1&&box.left>=-1&&box.right<=innerWidth+1&&box.bottom<=innerHeight+1&&el.scrollWidth<=el.clientWidth+1}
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
  // Seed a prior memory decision so this round uses workspace.archive directly.
  const preview=await call('archive.preview')
  await call('memory.dismiss',{days:15,token:preview.token})
  const seed=await call('archive.state')
  await call('workspace.restore',{generation:seed.generation})
  const project=pt?'portal-clientes':'customer-portal'
  const repo=join(app.dir,project)
  execFileSync('git',['init','-q','-b','main',repo])
  execFileSync('git',['-C',repo,'-c','user.name=Fixture','-c','user.email=fixture@example.invalid',
    '-c','commit.gpgSign=false','commit','-q','--allow-empty','-m','init'])
  const {id}=await call('project.save',{path:repo,reference:'main'},{environmentId:app.scope.environmentId})
  await call('workspace.addProjects',{selection:[{projectId:id,reference:'main'}]})
  let row
  for(let i=0;i<150;i++){
    row=(await call('workspace.projects')).projects[0]
    if(row?.state==='Pronta')break
    await delay(80)
  }
  assert.equal(row?.state,'Pronta')
  const note=join(row.path,'draft.txt'),change=join(row.path,'notes.txt')
  await writeFile(note,'SECRET')
  await app.eval(()=>{
    const api=window.mirai
    const test={mode:'normal',previews:0,archives:[],restores:[],checks:[],deletes:0}
    window.archiveTest=test
    const fail=code=>{throw Object.assign(Error('SECRET /private-folder/'),{code,args:['SECRET']})}
    window.mirai={...api,command:async request=>{
      const {action,payload}=request
      if(action==='workspace.delete'){test.deletes++;fail('EACCES')}
      if(action==='archive.preview'){
        test.previews++
        if(test.mode==='preview')fail('EACCES')
      }
      if(action==='archive.state'){
        if(payload.action)test.checks.push(payload.operationId)
        if(test.mode==='state'||test.mode==='offline'&&payload.action)fail('serviceDisconnected')
      }
      if(action==='workspace.archive'||action==='workspace.restore'){
        const log=action==='workspace.archive'?test.archives:test.restores
        log.push({id:request.operationId,payload})
        if(test.mode==='deny')fail('EACCES')
        const value=await api.command(request)
        if(test.mode==='lose'){
          test.mode='offline'
          fail('serviceDisconnected')
        }
        return value
      }
      return api.command(request)
    }}
  })
  const mode=value=>app.eval(value=>{window.archiveTest.mode=value},value)
  const snapshot=()=>app.eval(()=>window.archiveTest)
  const expand=async()=>{
    await visible('.archive-settings')
    if(await app.eval(()=>!document.querySelector('.archive-settings').open))await enter('.archive-settings > summary')
    await visible('.archive-settings[open]')
  }
  async function setDays(value){
    await app.eval(s=>{
      const input=document.querySelector(s)
      input.focus()
      input.select()
    },days)
    await visible(days+':focus')
    await app.type(value)
    await wait((s,value)=>document.querySelector(s)?.value===value,days,value)
  }
  await manage()
  // The seed restore can reach the renderer after management first appears.
  await visible(archive+':enabled')
  await expand()
  await snap('before',archive+':enabled')
  await setDays('0')
  await enter(archive+':enabled')
  await snap('retention','.archive-retention-issue')
  assert.equal((await snapshot()).previews,0)
  await setDays('21')
  await gone('.archive-retention-issue')
  await mode('preview')
  await enter(archive+':enabled')
  await snap('preview',previewError)
  await diagnostics(previewError,'archive.preview')
  await app.resize([500,480])
  await snap('compact',previewError)
  await app.resize([1100,720])
  assert.equal((await snapshot()).archives.length,0)
  await mode('normal')
  const metadata=join(row.path,'.git'),aside=join(app.dir,'worktree-git-link')
  await rename(metadata,aside)
  try{
    await enter(previewError+' button:enabled')
    const failed=await snap('inspection',risks)
    assert.ok(failed.includes(project))
    assert.equal((await call('archive.preview')).issues.find(i=>i.kind==='inspection')?.project,row.worktreeId)
  }finally{await rename(aside,metadata)}
  await enter('.archive-confirm [data-refresh-preview]:enabled')
  await wait(s=>document.querySelector(s)?.innerText.includes('draft.txt'),risks)
  await snap('risks',risks)
  assert.equal((await snapshot()).archives.length,0)
  await writeFile(change,'local changes')
  await enter(confirm)
  await snap('changed',archiveError)
  assert.ok(!(await call('archive.state')).generation)
  await enter(archiveError+' button:enabled')
  await wait(s=>document.querySelector(s)?.innerText.includes('notes.txt'),risks)
  assert.equal((await snapshot()).archives.length,1)
  await mode('lose')
  await enter(confirm)
  await wait(()=>window.archiveTest.mode==='offline')
  await expand()
  const uncertain=archiveError+'[data-outcome=unknown]'
  await snap('uncertain',uncertain)
  const sent=await snapshot()
  assert.equal(sent.archives.length,2)
  assert.notEqual(sent.archives[0].payload.token,sent.archives[1].payload.token)
  assert.equal(sent.checks.at(-1),sent.archives[1].id)
  await enter(uncertain+' button:enabled')
  await wait(n=>window.archiveTest.checks.length>n,sent.checks.length)
  await mode('normal')
  await enter(uncertain+' button:enabled')
  await gone(archiveError)
  await snap('archived',restore+':enabled')
  assert.deepEqual((await snapshot()).archives,sent.archives)
  const archived=await call('archive.state')
  assert.ok(archived.generation)
  assert.notEqual(archived.generation,seed.generation)
  assert.equal(archived.expiresAt-archived.archivedAt,21*86400000)
  await enter('.activity-management .page-header .actions button:enabled')
  await gone('.activity-management')
  await mode('state')
  await manage()
  await expand()
  await snap('state',stateError)
  await gone(restore+':enabled')
  await mode('normal')
  await enter(stateError+' button:enabled')
  await gone(stateError)
  await mode('deny')
  await enter(restore+':enabled')
  await snap('restore',restoreError)
  await enter(restoreError+' button:enabled')
  await gone(restoreError)
  assert.equal((await snapshot()).restores.length,1)
  await mode('lose')
  await enter(restore+':enabled')
  await wait(()=>window.archiveTest.mode==='offline')
  await expand()
  await snap('restoring',restoreError+'[data-outcome=unknown]')
  await mode('normal')
  await enter(restoreError+' button:enabled')
  await gone(restoreError)
  await snap('restored',archive+':enabled')
  const final=await snapshot()
  assert.equal(final.restores.length,2)
  assert.equal(final.checks.at(-1),final.restores[1].id)
  assert.ok(final.restores.every(row=>row.payload.generation===archived.generation))
  assert.equal(final.deletes,0)
  await app.restart()
  await app.resize([1100,720])
  await manage()
  await expand()
  await snap('reopened',archive+':enabled')
  assert.ok(!(await call('archive.state')).generation)
  assert.equal((await call('workspace.projects')).projects[0].worktreeId,row.worktreeId)
  assert.equal(await readFile(note,'utf8'),'SECRET')
  assert.equal(await readFile(change,'utf8'),'local changes')
})

import {execFileSync} from 'node:child_process'
import assert from 'node:assert/strict'
import {chmod,mkdir,readFile,rename,rmdir,stat,unlink,writeFile} from 'node:fs/promises'
import {dirname,join} from 'node:path'
import test from 'node:test'
import {setTimeout as delay} from 'node:timers/promises'
import {command} from '@mirai/contracts'
import {buildFixtures,desktop} from '../review/harness.mjs'

await buildFixtures()
for(const locale of ['pt-BR','en-US'])test(`Activity folder · ${locale}`,async t=>{
  const app=await desktop(t,'picker',{locale,visible:!!process.env.MIRAI_TAB_CAPTURES})
  const pt=locale==='pt-BR'
  const call=(action,payload={},target=app.scope)=>app.eval(req=>window.mirai.command(req),command(action,target,payload))
  async function wait(fn,...args){
    for(let i=0;i<140;i++){
      if(await app.eval(fn,...args))return
      await delay(75)
    }
    assert.fail(fn+' '+args.join(' ')+'\n'+await app.eval(()=>document.body.textContent))
  }
  const visible=s=>wait(s=>!!document.querySelector(s),s)
  async function enter(s){
    await visible(s)
    await app.eval(s=>document.querySelector(s).focus(),s)
    await app.key('Enter')
  }
  async function choose(name){
    await app.eval(name=>Array.from(document.querySelectorAll('.nav-activity-link')).find(el=>el.textContent===name).click(),name)
    await wait(name=>document.querySelector('.nav-activity-link[aria-current=page]')?.textContent===name,name)
  }
  const recovery='.activity-folder-state'
  const retry=recovery+' .primary'
  const field='.composer-field textarea'
  const focus=()=>app.eval(()=>window.dispatchEvent(new Event('focus')))
  await app.resize([1440,800])
  await visible(field)
  const {path}=await call('workspace.checkFolder')
  const away=join(app.dir,'away')
  const {target:other,path:otherPath}=await call('workspace.create',{title:'Reports',selection:[],accessMode:'full-access'},
    {environmentId:app.scope.environmentId})
  await wait(()=>document.querySelectorAll('.nav-activity-link').length===2)
  assert.equal(dirname(otherPath),join(app.dir,'activities'))
  assert.equal(dirname(path),join(app.dir,'activities'))
  await rename(otherPath,away)
  await app.eval(id=>{
    const api=window.mirai
    window.calls=[]
    window.mirai={...api,command:async req=>{
      if(req.target.workspaceId===id){
        window.calls.push(req.action)
        if(req.action==='workspace.archive'&&window.holdArchive)await new Promise(resolve=>{window.finishArchive=resolve})
        if(req.action==='workspace.checkFolder'){
          if(window.hold)await new Promise(resolve=>{window.release=resolve})
          if(window.invalid)return {status:'available',path:'wrong'}
        }
      }
      return api.command(req)
    }}
    window.hold=true
  },other.workspaceId)
  await choose('Reports')
  await visible('.activity-folder-check [role=status]')
  await focus()
  await focus()
  assert.equal(await app.eval(()=>window.calls.filter(a=>a==='workspace.checkFolder').length),1)
  await choose('Desktop test')
  await visible(field)
  await app.eval(()=>{window.hold=false;window.release()})
  await delay(250)
  await visible(field)
  await choose('Reports')
  await visible(recovery)
  assert.equal(await app.eval(()=>document.querySelector('.activity-folder-state code').textContent),otherPath)
  assert.match(await app.eval(()=>document.querySelector('.activity-folder-state h1').textContent),pt?/não encontrada/:/not found/)
  await enter(recovery+' button:nth-of-type(2)')
  await visible('.tab-diagnostics')
  const report=await app.eval(()=>document.querySelector('.tab-diagnostics').textContent)
  assert.equal(JSON.parse(report).cause,'ENOENT')
  assert.ok(!report.includes(otherPath))
  await app.key('Escape')
  await app.eval(()=>document.querySelector('.nav-activity-link[aria-current=page]').focus())
  await app.chord('Shift+F10')
  await app.chord('Ctrl+S')
  await app.chord('Ctrl+Shift+T')
  await app.chord('Ctrl+Alt+B')
  for(const key of ['1','2','3']){
    await app.chord('Ctrl+N')
    await app.key(key)
  }
  await delay(150)
  assert.equal(await app.eval(()=>document.querySelectorAll('.workspace-tab,#workspace-explorer,.context-menu:popover-open,.nav-sessions').length),0)
  assert.deepEqual(await app.eval(()=>window.calls.filter(a=>!['workspace.checkFolder','navigation.select'].includes(a))),[])
  await assert.rejects(stat(otherPath),{code:'ENOENT'})
  if(process.env.MIRAI_TAB_CAPTURES)await app.capture(join(process.env.MIRAI_TAB_CAPTURES,locale+'-folder.png'))
  const positions=()=>app.eval(()=>Array.from(document.querySelectorAll('.activity-folder-state .actions button'),
    button=>[button.textContent,button.getBoundingClientRect().toJSON()]))
  const before=await positions()
  const archive='.folder-archive button[aria-disabled=false]'
  await app.eval(()=>{window.hold=true})
  await enter(retry)
  await visible('.folder-location .loading-status')
  assert.deepEqual(await positions(),before)
  await app.key('Enter')
  // A focus-triggered check must not swallow the first click on Archive.
  await enter(archive)
  await visible('dialog .dialog-actions button:first-child:focus')
  await app.key('Escape')
  await visible(archive+':focus')
  assert.equal((await call('archive.state',{},other)).archived,false)
  await app.eval(()=>{window.hold=false;window.release()})
  await visible(retry+'[aria-busy=false]')
  assert.deepEqual(await positions(),before)
  await app.eval(()=>{window.holdArchive=true})
  await enter(archive)
  await enter('dialog .dialog-actions .primary')
  const saving='dialog[open] .dialog-actions .primary[aria-busy=true]:disabled'
  await visible(saving)
  await visible('dialog h2:focus')
  await app.key('Escape')
  await visible(saving)
  // A change of view can also come from outside the modal.
  await choose('Desktop test')
  await visible(field)
  await choose('Reports')
  await visible(saving)
  await app.key('Enter')
  assert.equal(await app.eval(()=>window.calls.filter(a=>a==='workspace.archive').length),1)
  await app.eval(()=>{window.holdArchive=false;window.finishArchive()})
  await visible('.activity-rail button:nth-child(3)[aria-current=page]')
  await visible(archive)
  assert.equal(await app.eval(s=>document.querySelector(s).textContent,archive),pt?'Desarquivar':'Unarchive')
  assert.equal((await call('archive.state',{},other)).expiresAt,null)
  await enter('.activity-rail button:first-child')
  await wait(()=>document.querySelectorAll('.nav-activity-link').length===1)
  await visible('.home')
  await choose('Desktop test')
  await visible(field)
  await enter('.activity-rail button:nth-child(3)')
  await choose('Reports')
  await enter(archive)
  await visible('.activity-rail button:first-child[aria-current=page]')
  await visible(retry+':focus')
  await visible(archive)
  assert.equal((await call('archive.state',{},other)).archived,false)
  await assert.rejects(stat(otherPath),{code:'ENOENT'})
  await enter('.activity-rail button:last-child')
  await visible('.settings-detail')
  await enter('.activity-rail button:first-child')
  await visible(recovery)
  await app.eval(()=>{window.invalid=true})
  await enter(retry)
  await wait(()=>/Não foi possível|Couldn’t/.test(document.querySelector('.activity-folder-state h1')?.textContent))
  await app.eval(()=>{window.invalid=false})
  await mkdir(otherPath)
  await enter(retry)
  await wait(()=>/mudou|changed/.test(document.querySelector('.activity-folder-state h1')?.textContent))
  await rmdir(otherPath)
  await rename(away,otherPath)
  if(process.platform==='win32'){
    const sid=execFileSync('whoami.exe',['/user','/fo','csv','/nh'],{encoding:'utf8'}).match(/S-1-(?:\d+-)+\d+/i)?.[0]
    assert.ok(sid)
    execFileSync('icacls.exe',[otherPath,'/deny','*'+sid+':(RD)'])
    try{
      assert.equal((await call('workspace.checkFolder',{},other)).status,'denied')
      await enter(retry)
      await wait(()=>/negado|denied/.test(document.querySelector('.activity-folder-state h1')?.textContent))
    }finally{execFileSync('icacls.exe',[otherPath,'/remove:d','*'+sid])}
  }else if(process.getuid?.()!==0){
    await chmod(otherPath,0)
    try{
      await enter(retry)
      await wait(()=>/negado|denied/.test(document.querySelector('.activity-folder-state h1')?.textContent))
    }finally{await chmod(otherPath,0o700)}
  }
  await enter(retry)
  await visible(field)
  await visible('.workspace-tab [role=tab]:focus')
  await choose('Desktop test')
  await visible(field)
  await app.eval(s=>document.querySelector(s).focus(),field)
  await app.type('pending message')
  await wait(s=>document.querySelector(s)?.value==='pending message',field)
  // A missing child does not suspend the whole activity.
  await assert.rejects(call('files.read',{path:'absent.txt'}))
  await delay(200)
  await visible(field)
  await writeFile(join(path,'note.txt'),'original')
  await wait(()=>Array.from(document.querySelectorAll('.tree-name')).some(el=>el.textContent==='note.txt'))
  await app.eval(()=>Array.from(document.querySelectorAll('.tree-name')).find(el=>el.textContent==='note.txt').click())
  await visible('.code-editor .view-line')
  const point=await app.eval(()=>{
    const r=document.querySelector('.code-editor .view-line').getBoundingClientRect()
    return [r.left+10,r.top+8]
  })
  await app.clickAt(...point)
  await app.selectAll()
  // Keep the latest edit only in memory when the activity disappears.
  await writeFile(join(app.dir,'draft-storage-full'),'')
  await app.type('unsaved')
  await visible('.workspace-tab[data-dirty=true]')
  await rename(path,away)
  await assert.rejects(call('files.list',{path:''}))
  await visible(recovery)
  assert.equal(await app.eval(()=>document.querySelectorAll('.activity-folder-state,.recovery-list .notice').length),1)
  await app.chord('Ctrl+S')
  await assert.rejects(stat(path),{code:'ENOENT'})
  await unlink(join(app.dir,'draft-storage-full'))
  await rename(away,path)
  await enter(retry)
  await visible('.workspace-tab[data-selected=true][data-dirty=true][data-tab-key*="note.txt"]')
  await wait(()=>document.querySelector('.code-editor .view-line')?.textContent.includes('unsaved'))
  assert.equal(await readFile(join(path,'note.txt'),'utf8'),'original')
  await enter('.workspace-tab:first-child [role=tab]')
  await wait(s=>document.querySelector(s)?.value==='pending message',field)
  await rename(path,away)
  await focus()
  await visible(recovery)
  await app.reload()
  await visible(recovery)
  await enter(archive)
  await enter('dialog .dialog-actions .primary')
  await visible('.activity-rail button:nth-child(3)[aria-current=page]')
  await app.reload()
  await visible('.home')
  await enter('.activity-rail button:nth-child(3)')
  await choose('Desktop test')
  await enter(archive)
  await visible('.activity-rail button:first-child[aria-current=page]')
  await visible(retry+':focus')
  await rename(away,path)
  await app.key('Enter')
  await wait(s=>document.querySelector(s)?.value==='pending message',field)
  assert.equal(await readFile(join(path,'note.txt'),'utf8'),'original')
})

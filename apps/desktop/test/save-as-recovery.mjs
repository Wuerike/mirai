import assert from 'node:assert/strict'
import {writeFile,mkdir,readFile,realpath} from 'node:fs/promises'
import {execFileSync} from 'node:child_process'
import {join} from 'node:path'
import test from 'node:test'
import {setTimeout as delay} from 'node:timers/promises'
import {command,untitledDraftPath} from '@mirai/contracts'
import {buildFixtures,desktop} from '../review/harness.mjs'

const output=process.env.MIRAI_TAB_CAPTURES
const issue=op=>'.save-as-issue[data-operation="'+op+'"]'
const projects=issue('workspace.projects'),list=issue('files.list'),save=issue('draft.saveUntitled')
const put='.file-issue[data-operation="draft.put"][data-untitled=true]'
const field='#new-file-name',submit='.new-file-form button.primary:enabled'
const editor='.code-editor .view-line'
const tab=name=>'[data-tab-key*="'+name+'"]'
const panel='dialog:has(> .dialog-body > .tab-diagnostics)'
await buildFixtures()
for(const locale of ['pt-BR','en-US'])test(`Save as recovery · ${locale}`,async t=>{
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
  const {path}=await call('workspace.verifyAccess')
  assert.ok((await realpath(path)).startsWith(join(await realpath(app.dir),'activities')+'/'))
  async function focusEditor(){
    if(await app.eval(()=>document.querySelector('.shell[data-explorer-collapsed=true].with-explorer')!==null))
      await enter('[data-explorer-toggle]')
    for(let attempt=0;attempt<5;attempt++){
      const point=await app.eval(()=>{
        const r=document.querySelector('.code-editor .view-line').getBoundingClientRect()
        return [r.left+10,r.top+8]
      })
      await app.clickAt(...point)
      await delay(100)
      if(await app.eval(()=>!!document.activeElement.closest('.code-editor')))return
    }
    assert.fail('Editor did not receive focus')
  }
  async function project(name){
    const root=join(app.dir,name)
    execFileSync('git',['init','-q','-b','main',root])
    execFileSync('git',['-C',root,'-c','user.name=Fixture','-c','user.email=fixture@example.invalid',
      '-c','commit.gpgSign=false','commit','-q','--allow-empty','-m','init'])
    const {id}=await call('project.save',{path:root,reference:'main'},{environmentId:app.scope.environmentId})
    return {projectId:id,reference:'main'}
  }
  const selection=[await project(pt?'portal-clientes':'customer-portal'),await project(pt?'pagamentos':'payments')]
  await call('workspace.addProjects',{selection})
  async function targets(){
    for(let i=0;i<150;i++){
      const {projects}=await call('workspace.projects')
      if(projects.length===2&&projects.every(p=>p.state==='Pronta'))return projects
      await delay(100)
    }
    assert.fail('Worktrees not ready')
  }
  const roots=await targets(),destination=roots[1]
  assert.ok((await realpath(destination.path)).startsWith(path+'/'))
  const docs=join(destination.path,'docs')
  await mkdir(docs)
  const open='current.txt',taken='notes.txt',name='summary.txt'
  await writeFile(join(path,open),'original',{flag:'wx'})
  await writeFile(join(path,taken),'original',{flag:'wx'})
  const current=await call('tabs.read')
  await call('tabs.save',{tabs:[...current.tabs,{kind:'file',target:app.scope,path:open}],selected:current.selected,revision:current.revision})
  await app.reload()
  await visible(tab(open))
  const intercept=mode=>app.eval(mode=>{
    const api=window.mirai
    const state={mode,saves:[],checks:0,copies:0}
    window.asTest=state
    const fail=code=>{throw Object.assign(Error('SECRET /private-folder/'),{code})}
    window.mirai={...api,command:async request=>{
      const {action,payload}=request
      if(action==='draft.put'&&state.mode==='draft')fail('ENOSPC')
      if(action==='workspace.projects'&&state.mode==='projects'&&!payload?.revision&&!payload?.inspectRoots)fail('EACCES')
      if(action==='files.list'&&payload.directoryIdentity===true&&state.mode==='list')fail('EACCES')
      if(action==='tabs.read'&&state.mode==='offline'){
        state.checks++
        fail('serviceDisconnected')
      }
      if(action==='files.create'&&payload.draftCopy){
        state.copies++
        const result=await api.command(request)
        if(state.mode==='loseCopy')fail('serviceDisconnected')
        return result
      }
      if(action==='files.nameStatus'&&state.mode==='loseCopy')fail('serviceDisconnected')
      if(action==='draft.saveUntitled'){
        state.saves.push(payload.filePath)
        if(state.mode==='deny')fail('EACCES')
        const result=await api.command(request)
        if(state.mode==='lose'){
          state.mode='offline'
          fail('serviceDisconnected')
        }
        return result
      }
      return api.command(request)
    }}
  },mode)
  await intercept('draft')
  const mode=value=>app.eval(value=>{window.asTest.mode=value},value)
  const snapshot=()=>app.eval(()=>window.asTest)
  const content=pt?'Entrega revisada':'Reviewed delivery'
  const expectText=()=>wait((s,text)=>document.querySelector(s)?.textContent.replaceAll('\u00a0',' ')===text,editor,content)
  async function untitled(){
    await visible('.new-tab-menu')
    await app.eval(()=>document.querySelector('.new-tab-menu').previousElementSibling.focus())
    await app.key('Enter')
    await enter('.new-tab-menu:popover-open > button:nth-of-type(3)')
    await visible(`${tab('untitled')}[data-selected=true]`)
    await visible(editor)
  }
  await untitled()
  const blank=(await call('tabs.read')).tabs.find(t=>t.kind==='untitled')
  const draft=()=>call('draft.read',{path:untitledDraftPath(blank.id)})
  await focusEditor()
  await app.type(content)
  await snap('draft',put)
  await expectText()
  await mode('normal')
  await enter(put+' button:enabled')
  await gone(put)
  assert.equal((await draft()).content,content)
  await mode('projects')
  await focusEditor()
  await app.chord('Mod+S')
  await snap('projects',projects)
  async function type(value){
    await visible(field+':enabled')
    await app.eval(s=>document.querySelector(s).focus(),field)
    await app.selectAll()
    await app.type(value)
    await wait((s,v)=>document.querySelector(s).value===v,field,value)
  }
  await type(name)
  await diagnostics(projects,'workspace.projects')
  await app.resize([500,480])
  await snap('compact',projects)
  assert.ok(await app.eval(()=>{
    const text=document.querySelector('.new-file-form h2')
    const range=document.createRange()
    range.selectNodeContents(text)
    const box=range.getBoundingClientRect()
    const layer=document.querySelector('.recovery-layer:has(.notice)').getBoundingClientRect()
    return box.width>0&&(box.right<=layer.left||box.left>=layer.right||box.top>=layer.bottom||box.bottom<=layer.top)
  }),'Recovery should leave the text readable')
  await app.resize([1100,720])
  await mode('normal')
  await enter(projects+' button:enabled')
  await gone(projects)
  await wait(()=>document.querySelector('.new-file-form select')?.options.length===3)
  await snap('destinations','.new-file-form')
  assert.equal(await app.eval(s=>document.querySelector(s).value,field),name)
  for(const [code,value,cause] of [['invalid','a/b','invalidName'],['reserved','worktrees','reservedFileName'],
    ['collision',taken,'anItemWithThatNameAlreadyExists'],['open-tab',open,'invalidTabSelection']]){
    await type(value)
    await enter(submit)
    await snap(code,'#new-file-error[data-cause="'+cause+'"]')
    assert.equal(await app.eval(()=>document.activeElement.id),'new-file-name')
    assert.equal(await readFile(join(path,taken),'utf8'),'original')
    assert.equal(await readFile(join(path,open),'utf8'),'original')
  }
  await type(name)
  async function choose(value){
    await wait(v=>Array.from(document.querySelectorAll('.new-file-form select:enabled option')).some(o=>o.value===v),value)
    await app.eval(v=>{
      const el=Array.from(document.querySelectorAll('.new-file-form select option')).find(o=>o.value===v).parentElement
      el.value=v
      el.dispatchEvent(new Event('change',{bubbles:true}))
    },value)
  }
  await choose(destination.worktreeId)
  await visible(submit)
  await mode('list')
  await choose('docs')
  await snap('list',list)
  await gone(submit)
  await mode('normal')
  await enter(list+' button:enabled')
  await gone(list)
  await visible(submit)
  assert.equal(await app.eval(s=>document.querySelector(s).value,field),name)
  assert.equal(await app.eval(()=>document.querySelector('.new-file-form select').value),destination.worktreeId)
  await mode('deny')
  await enter(submit)
  await snap('denied',save)
  assert.equal((await draft()).content,content)
  const before=(await snapshot()).saves
  assert.equal(before.at(-1),'docs/'+name)
  await mode('normal')
  await enter(save+' button:enabled')
  await gone(save)
  assert.deepEqual((await snapshot()).saves,before)
  await mode('lose')
  await enter(submit)
  await snap('unknown',save+'[data-outcome=unknown]')
  assert.ok((await snapshot()).checks>0)
  assert.equal(await readFile(join(docs,name),'utf8'),content)
  await app.key('Escape')
  await gone('.new-file-form')
  await app.chord('Mod+W')
  await visible(save+'[data-outcome=unknown]')
  assert.deepEqual((await snapshot()).saves,[...before,'docs/'+name])
  await app.key('Escape')
  await gone('.new-file-form')
  await expectText()
  await focusEditor()
  await app.chord('Mod+S')
  await visible(save+'[data-outcome=unknown]')
  await mode('normal')
  await enter(save+' button:enabled')
  await gone('.new-file-form')
  await visible(tab(name)+'[data-selected=true]')
  await expectText()
  await snap('saved','.file-bar')
  assert.deepEqual((await snapshot()).saves,[...before,'docs/'+name])
  await app.restart()
  await app.resize([1100,720])
  await visible(tab(name)+'[data-selected=true]')
  await expectText()
  await gone(tab('untitled'))
  await snap('reopened','.file-bar')
  assert.equal(await readFile(join(docs,name),'utf8'),content)

  // The service has already retargeted the tab when another writer changes the file.
  await intercept('lose')
  await untitled()
  await focusEditor()
  await app.type(content)
  await expectText()
  await app.chord('Mod+S')
  const changed='delivery.txt',external='External edit'
  await type(changed)
  await choose('docs')
  await enter(submit)
  await visible(`${save}[data-outcome=unknown]`)
  assert.equal(await readFile(join(docs,changed),'utf8'),content)
  await writeFile(join(docs,changed),external)
  await mode('normal')
  await enter(`${save} button:enabled`)
  const conflict='.save-as-conflict'
  await visible(`${conflict} .dialog-actions button:first-child:focus`)
  await app.key('Enter')
  await gone(conflict)
  await expectText()
  await app.chord('Mod+W')
  await visible(conflict)
  await app.key('Escape')
  await gone(conflict)
  await expectText()
  await focusEditor()
  await app.chord('Mod+S')
  await visible(conflict)
  await app.resize([500,480])
  await snap('diverged',conflict)
  await enter(`${conflict} .draft-recovery button:nth-of-type(2)`)
  await visible('.draft-comparison')
  await wait((disk,local)=>{
    const lines=Array.from(document.querySelectorAll('.draft-comparison .view-lines'),node=>node.textContent.replaceAll('\u00a0',' '))
    return lines.includes(disk)&&lines.includes(local)
  },external,content)
  await app.key('Escape')
  await gone('.draft-comparison')
  await mode('loseCopy')
  await enter(`${conflict} .draft-recovery button:first-child`)
  const uncertain=`${conflict} .draft-copy-issue[data-outcome=unknown]`
  await visible(uncertain)
  await visible(`${conflict} .dialog-actions .danger:disabled`)
  await mode('normal')
  await enter(`${uncertain} button:enabled`)
  await visible(`${conflict} > .dialog-body > p[role=status]`)
  await snap('copy',conflict)
  assert.equal(await readFile(join(docs,pt?'delivery-copia-1.txt':'delivery-copy-1.txt'),'utf8'),content)
  await enter(`${conflict} .dialog-actions .primary:enabled`)
  await gone(conflict)
  await visible(`${tab(changed)}[data-selected=true]`)
  await wait((s,v)=>document.querySelector(s)?.textContent.replaceAll('\u00a0',' ')===v,editor,external)
  assert.equal(await readFile(join(docs,changed),'utf8'),external)
  assert.equal((await snapshot()).copies,1)
  assert.deepEqual((await snapshot()).saves,[`docs/${changed}`])
})

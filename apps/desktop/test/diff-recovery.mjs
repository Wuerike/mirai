import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {writeFile,mkdir,readFile,realpath} from 'node:fs/promises'
import {join} from 'node:path'
import test from 'node:test'
import {setTimeout as delay} from 'node:timers/promises'
import {command} from '@mirai/contracts'
import {buildFixtures,desktop} from '../review/harness.mjs'

const output=process.env.MIRAI_TAB_CAPTURES
const issue=op=>'.diff-issue[data-operation="'+op+'"]'
const read=issue('worktree.diff'),editor=issue('diff.editor'),layout=issue('diff.mode.save')
const refresh='.diff-bar > button.icon-button'
const split='.diff-bar .segmented button:nth-of-type(2)'
const compare='.file-diff-editor .monaco-diff-editor'
const fileRow=name=>'.change-file[title="'+name+'"]'
const panel='dialog:has(> .dialog-body > .tab-diagnostics)'
await buildFixtures()
for(const locale of ['pt-BR','en-US'])test(`Diff recovery · ${locale}`,async t=>{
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
  const name='route.ts',binary='data.bin',staged='summary.txt'
  const original='const total = 1\n',edited='const total = 2\n'
  await writeFile(join(repo,name),original)
  await writeFile(join(repo,binary),Buffer.from([0,1,2]))
  await writeFile(join(repo,staged),'draft')
  git('add',name,binary,staged)
  git('-c','user.name=Fixture','-c','user.email=fixture@example.invalid','-c','commit.gpgSign=false','commit','-q','-m','init')
  const {id}=await call('project.save',{path:repo,reference:'main'},{environmentId:app.scope.environmentId})
  await app.eval(()=>{
    const api=window.mirai
    const state={mode:'deny',reads:[]}
    window.diffTest=state
    const fail=code=>{throw Object.assign(Error('SECRET /private-folder/'),{code})}
    const write=Storage.prototype.setItem
    Storage.prototype.setItem=function(key,value){
      if(key==='mirai.diff.mode'&&state.mode==='storage')throw new DOMException('SECRET','QuotaExceededError')
      return write.call(this,key,value)
    }
    const append=Node.prototype.appendChild
    Node.prototype.appendChild=function(child){
      if(this.classList?.contains('file-diff-editor')&&state.mode==='editor'){
        Node.prototype.appendChild=append
        fail('EACCES')
      }
      return append.call(this,child)
    }
    window.mirai={...api,command:async request=>{
      const {action,payload}=request
      if(action==='github.pr')return {checks:[]}
      if(action!=='worktree.diff')return api.command(request)
      state.reads.push(payload)
      if(state.mode==='deny')fail('checkoutUnavailableInThisActivity')
      const result=await api.command(request)
      if(state.mode==='project')return {...result,missing:['staged'],staged:''}
      if(state.mode==='partial')return {...result,versions:{kind:'unavailable'}}
      if(state.mode==='malformed')return {...result,diff:{text:'SECRET'}}
      return result
    }}
  })
  const mode=value=>app.eval(value=>{window.diffTest.mode=value},value)
  const reads=()=>app.eval(()=>window.diffTest.reads.length)
  await call('workspace.addProjects',{selection:[{projectId:id,reference:'main'}]})
  await visible('[data-root="'+id+'"] .tree-head-tools')
  const [checkout]=(await call('workspace.projects')).projects
  assert.equal(checkout.state,'Pronta')
  assert.ok((await realpath(checkout.path)).startsWith(join(path,'worktrees')+'/'))
  const file=join(checkout.path,name),data=join(checkout.path,binary)
  const bytes=Buffer.from([0,2,3,4])
  await writeFile(file,edited)
  await writeFile(data,bytes)
  await writeFile(join(checkout.path,staged),'review')
  execFileSync('git',['-C',checkout.path,'add',staged])
  const toggle='[data-root="changes:'+id+'"] .tree-head-toggle'
  await enter('.explorer-tab:nth-of-type(2)')
  await visible(toggle)
  if(await app.eval(s=>document.querySelector(s).ariaExpanded==='false',toggle))await enter(toggle)
  const patch=()=>wait(value=>document.querySelector('.diff-body')?.textContent.includes(value),edited.trim())
  async function open(selector){
    await showPanel()
    await enter(selector)
    await delay(240)
    if(await app.eval(()=>!!document.querySelector('.shell[data-explorer-collapsed=true].with-explorer')))
      await enter('[data-explorer-toggle]')
  }
  await visible(fileRow(name))
  await open('.changes-sync-actions button:last-child')
  await snap('failed',read+'[data-stale=false]')
  await diagnostics(read,'worktree.diff')
  assert.ok(!messages.details.includes(checkout.path))
  await app.resize([500,480])
  await snap('compact',read)
  await app.resize([1100,720])
  await mode('project')
  await enter(read+' button:enabled')
  await patch()
  await snap('project-partial',read+'[data-partial=true]')
  await mode('normal')
  await enter(read+' button:enabled')
  await gone(read)
  await wait(s=>document.activeElement?.matches(s),refresh)
  await wait(name=>document.querySelector('.diff-body')?.textContent.includes(name),staged)
  await snap('project','.diff-bar')
  await mode('deny')
  await enter(refresh)
  await snap('stale',read+'[data-stale=true]')
  await patch()
  await mode('normal')
  await enter(read+' button:enabled')
  await gone(read)
  await wait(s=>document.activeElement?.matches(s),refresh)
  await mode('malformed')
  await open(fileRow(name))
  await snap('malformed',read)
  await mode('partial')
  await enter(read+' button:enabled')
  await patch()
  await snap('partial',read+'[data-partial=true]')
  await mode('editor')
  await enter(read+' button:enabled')
  await snap('editor',editor)
  await patch()
  const before=await reads()
  await mode('normal')
  await enter(editor+' button:enabled')
  await visible(compare)
  await gone(editor)
  await snap('restored','.diff-bar')
  assert.equal(await reads(),before)
  await mode('storage')
  await enter(split)
  await snap('mode',layout)
  await visible(split+'[aria-pressed=true]')
  await mode('normal')
  await enter(layout+' button:enabled')
  await gone(layout)
  assert.equal(await app.eval(()=>localStorage.getItem('mirai.diff.mode')),'split')
  await app.eval(s=>document.querySelector(s).focus(),split)
  await app.chord('Alt+Z')
  await visible('.diff-view[data-wrap=true]')
  await open(fileRow(binary))
  await snap('binary','.diff-binary')
  assert.deepEqual(await readFile(data),bytes)
  await writeFile(data,Buffer.from([0,1,2]))
  await enter(refresh)
  await snap('empty','.diff-empty')
  await open(fileRow(name))
  await visible(compare)
  await app.restart()
  await app.resize([1100,720])
  await visible(compare)
  await visible(split+'[aria-pressed=true]')
  await snap('reopened','.diff-bar')
  assert.equal(await readFile(file,'utf8'),edited)
  assert.equal(execFileSync('git',['-C',checkout.path,'diff','--cached','--name-only'],{encoding:'utf8'}).trim(),staged)
})

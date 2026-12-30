import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {writeFile,mkdir,readFile,rename,realpath} from 'node:fs/promises'
import {join} from 'node:path'
import test from 'node:test'
import {setTimeout as delay} from 'node:timers/promises'
import {command} from '@mirai/contracts'
import {buildFixtures,desktop} from '../review/harness.mjs'

const output=process.env.MIRAI_TAB_CAPTURES
const issue=action=>'.right-sidebar .root-issue[data-operation="'+action+'"]'
const list=issue('workspace.projects')
const editor=issue('editor.open')
const reveal=issue('files.reveal')
const terminal=issue('terminal.create')
const partial='.root-issue[data-partial=true]'
const layout='.explorer-view-issue'
const root=p=>'[data-root="'+p.id+'"]'
const tools=p=>root(p)+' .tree-head-tools button.menu-trigger'
const local='.tree-root.pending .managed-preparation[data-state=AguardaEscolha]'
const failed='.tree-root.pending .managed-preparation[data-state=Falhou]'
const panel='dialog:has(> .dialog-body > .tab-diagnostics)'
await buildFixtures()
for(const locale of ['pt-BR','en-US'])test(`Recover explorer project roots · ${locale}`,async t=>{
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
  await visible('.workspace-tab')
  await call('workspace.rename',{title:pt?'Portal de clientes':'Customer portal'})
  const source='config.local'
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
  async function showPanel(){
    await visible('#workspace-explorer')
    if(await app.eval(()=>document.querySelector('#workspace-explorer').hidden))await enter('[data-explorer-toggle]')
    await visible('#workspace-explorer:not([hidden]) .right-sidebar')
  }
  async function expand(p){
    const toggle=root(p)+' .tree-head-toggle'
    await visible(toggle)
    if(await app.eval(s=>document.querySelector(s).ariaExpanded==='false',toggle))await enter(toggle)
    await visible(toggle+'[aria-expanded=true]')
  }
  const rows=async()=>(await call('workspace.projects')).projects
  async function ready(state){
    for(let i=0;i<150;i++){
      const projects=await rows()
      if(projects.length===3&&projects[0].state==='Pronta'&&projects[1].state==='Pronta'&&projects[2].state===state)return projects
      await delay(100)
    }
    assert.fail('Projects did not reach '+state)
  }
  await app.eval(()=>{
    const api=window.mirai
    const test={mode:'list',actions:[],editors:[],reveals:[],terminals:[],checks:0,store:false}
    window.rootsTest=test
    const set=Storage.prototype.setItem
    Storage.prototype.setItem=function(key,value){
      if(test.store&&key.startsWith('mirai.explorer.'))throw Error('SECRET /private-folder/')
      return set.call(this,key,value)
    }
    const fail=code=>{throw Object.assign(Error('SECRET /private-folder/'),{code})}
    window.mirai={...api,command:async request=>{
      if(request.action==='workspace.projects'&&request.payload?.inspectRoots&&test.mode==='list')fail('activityUnavailable')
      if(request.action==='github.pr')return {checks:[]}
      if(request.action==='worktree.retry'||request.action==='worktree.useLocal')test.actions.push(request.action)
      if(request.action==='files.reveal'){
        test.reveals.push(request.target)
        if(test.mode==='deny')fail('fileManagerUnavailableGio')
        return {opened:true}
      }
      if(request.action==='editor.open'){
        test.editors.push(request.target)
        if(test.mode==='deny')fail('vsCodeWasNotFoundInTheActivity')
        return {path:test.path}
      }
      if(request.action==='terminal.create'){
        test.terminals.push(request.target)
        if(test.mode==='deny')fail('checkoutUnavailableInThisActivity')
        const result=await api.command(request)
        if(test.mode==='lose'){
          test.mode='offline'
          fail('serviceDisconnected')
        }
        return result
      }
      if(request.action==='tabs.created'){
        test.checks++
        if(test.mode==='offline')fail('serviceDisconnected')
      }
      return api.command(request)
    }}
  })
  const mode=value=>app.eval(value=>{window.rootsTest.mode=value},value)
  const snapshot=()=>app.eval(()=>window.rootsTest)
  const selection=[a,b,c].map(p=>({projectId:p.id,reference:'main'}))
  await call('workspace.addProjects',{selection})
  const [first,second,third]=await ready('AguardaEscolha')
  await app.eval(path=>{window.rootsTest.path=path},second.path)
  const note=join(second.path,'draft.txt')
  await writeFile(note,'SECRET')
  await showPanel()
  await snap('list',list)
  await diagnostics(list,'workspace.projects')
  await app.resize([500,480])
  await showPanel()
  await snap('compact',list)
  await app.resize([1100,720])
  await showPanel()
  await mode('normal')
  const held=join(app.dir,'held-worktree')
  assert.ok((await realpath(first.path)).startsWith(join(await realpath(app.dir),'activities')+'/'))
  await rename(first.path,held)
  try{
    await enter(list+' button:enabled')
    await visible('.right-sidebar .recovery-list '+partial)
    assert.equal(await app.eval(s=>document.querySelector(s+' .notice-title')?.textContent,partial),a.name)
    await expand(b)
    await wait(s=>document.querySelector(s)?.innerText.includes('draft.txt'),root(b))
    await snap('partial',partial)
    assert.equal(await app.eval(()=>document.querySelectorAll('.root-issue[data-partial=true]').length),1)
    await visible(tools(b))
  }finally{
    await rename(held,first.path)
  }
  await enter(partial+' button:enabled')
  await visible(tools(a))
  await gone(partial)
  await visible(root(a)+' .tree-head-toggle:focus')
  await app.eval(()=>{window.rootsTest.store=true})
  await expand(c)
  await snap('view',layout)
  await app.eval(()=>{window.rootsTest.store=false})
  await enter(layout+' button:enabled')
  await gone(layout)
  const saved=await app.eval(id=>JSON.parse(localStorage.getItem('mirai.explorer.'+id)),app.scope.workspaceId)
  assert.ok(saved.openedProjects.includes(c.id)&&saved.openedProjects.includes(b.id))
  await snap('local',local)
  await enter(local+' button[data-use-local]:enabled')
  await snap('preparation',failed)
  assert.equal((await rows())[2].issue.code,'copyFailed')
  await writeFile(join(c.path,source),'SECRET')
  await enter(failed+' button[data-retry-preparation]:enabled')
  const prepared=await ready('Pronta')
  assert.equal(prepared[2].worktreeId,third.worktreeId)
  assert.equal(await readFile(join(prepared[2].path,source),'utf8'),'SECRET')
  await visible(tools(c))
  await expand(c)
  await snap('prepared',root(c)+' .tree-head')
  assert.deepEqual((await snapshot()).actions,['worktree.useLocal','worktree.retry'])
  await mode('deny')
  await app.eval(s=>document.querySelector(s).focus(),root(b)+' .tree-head-toggle')
  await app.chord('Shift+F10')
  await visible('.context-menu:popover-open button:focus')
  await app.key('End')
  await app.key('Enter')
  await snap('reveal',reveal)
  await mode('normal')
  await enter(reveal+' button:enabled')
  await gone(reveal)
  await visible(root(b)+' .tree-head-toggle:focus')
  assert.deepEqual((await snapshot()).reveals.map(t=>t.worktreeId),[second.worktreeId,second.worktreeId])
  const item='.tree-head-tools .menu:popover-open [role=menuitem]'
  await mode('deny')
  await enter(tools(b))
  await enter(item+':nth-of-type(2)')
  await snap('editor',editor)
  await mode('normal')
  await enter(editor+' button:enabled')
  await gone(editor)
  assert.deepEqual((await snapshot()).editors.map(t=>t.worktreeId),[second.worktreeId,second.worktreeId])
  await mode('deny')
  await enter(tools(b))
  await enter(item+':first-of-type')
  await snap('terminal',terminal)
  assert.equal((await call('terminal.list')).terminals.length,0)
  await mode('lose')
  await enter(terminal+' button:enabled')
  await wait(()=>window.rootsTest.mode==='offline'&&window.rootsTest.checks>0)
  await snap('uncertain',terminal+'[data-outcome=unknown]')
  await mode('normal')
  await enter(terminal+' button:enabled')
  await gone(terminal)
  await visible('[data-tab-key*="terminal"][data-selected=true]')
  assert.deepEqual((await snapshot()).terminals.map(t=>t.worktreeId),[second.worktreeId,second.worktreeId])
  assert.equal((await call('terminal.list')).terminals.length,1)
  await app.restart()
  await app.resize([1100,720])
  await showPanel()
  await visible(root(c)+' .tree-head-toggle[aria-expanded=true]')
  await visible(root(b)+' .tree-head-toggle[aria-expanded=true]')
  await wait(s=>document.querySelector(s)?.innerText.includes('draft.txt'),root(b))
  await snap('reopened',root(b)+' .tree-head')
  await gone('.root-issue')
  assert.equal((await call('terminal.list')).terminals.length,1)
  assert.equal(await readFile(note,'utf8'),'SECRET')
  assert.deepEqual((await rows()).map(p=>p.worktreeId),prepared.map(p=>p.worktreeId))
})

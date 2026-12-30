import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {writeFile,mkdir,readFile,realpath} from 'node:fs/promises'
import {join} from 'node:path'
import test from 'node:test'
import {setTimeout as delay} from 'node:timers/promises'
import {command} from '@mirai/contracts'
import {buildFixtures,desktop} from '../review/harness.mjs'

const output=process.env.MIRAI_TAB_CAPTURES
const area='[data-root=""] '
const field='.explorer-search input'
const head=area+'.tree-head-toggle'
const result=area+'.tree-result'
const panel='dialog:has(> .dialog-body > .tab-diagnostics)'
await buildFixtures()
for(const locale of ['pt-BR','en-US'])test(`Recover recursive file search · ${locale}`,async t=>{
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
  const name=pt?'guia':'guide'
  const local=name+'.txt'
  const note=join(path,local)
  await writeFile(note,'fixture')
  await showPanel()
  const repo=join(app.dir,pt?'relatorios':'reports')
  const git=(...args)=>execFileSync('git',['-C',repo,...args])
  execFileSync('git',['init','-q','-b','main',repo])
  const tracked=name+'-api.txt'
  await writeFile(join(repo,tracked),'fixture')
  git('add',tracked)
  git('-c','user.name=Fixture','-c','user.email=fixture@example.invalid','-c','commit.gpgSign=false','commit','-q','-m','init')
  const {id}=await call('project.save',{path:repo,reference:'main'},{environmentId:app.scope.environmentId})
  await call('workspace.addProjects',{selection:[{projectId:id,reference:'main'}]})
  const project='[data-root="'+id+'"]'
  await visible(project+' .tree-head-tools')
  const [checkout]=(await call('workspace.projects')).projects
  assert.equal(checkout.state,'Pronta')
  assert.ok((await realpath(checkout.path)).startsWith(join(path,'worktrees')+'/'))
  await visible(project+' .tree-head-toggle[aria-expanded=false]')
  await app.eval(()=>{
    const api=window.mirai
    const state={mode:'deny',reads:0,project:0,held:false}
    window.searchTest=state
    window.mirai={...api,command:async request=>{
      if(request.action==='github.pr')return {checks:[]}
      if(request.action!=='files.list'||!request.payload?.recursive)return api.command(request)
      if(request.target.projectId){
        state.project++
        return api.command(request)
      }
      state.reads++
      const mode=state.mode
      if(mode==='deny')throw Object.assign(Error('SECRET /private-folder/'),{code:'EACCES'})
      const data=await api.command(request)
      if(mode==='partial')return {...data,partial:true,inaccessible:2}
      if(mode==='limit')return {...data,files:Array.from({length:201},(_,i)=>'batch-'+i+'.txt')}
      if(mode==='truncated')return {...data,truncated:true,files:[...data.files,
        ...Array.from({length:5000-data.files.length},(_,i)=>'batch-'+i+'.txt')]}
      if(mode==='invalid')return {...data,files:['../SECRET']}
      if(mode==='slow'){
        state.held=true
        await new Promise(resolve=>{state.release=resolve})
        state.held=false
        return {...data,files:['SECRET.txt']}
      }
      return data
    }}
  })
  const mode=value=>app.eval(value=>{window.searchTest.mode=value},value)
  const value=()=>app.eval(s=>document.querySelector(s).value,field)
  async function query(term){
    await visible(field)
    await app.eval(s=>document.querySelector(s).focus(),field)
    await app.selectAll()
    await app.type(term)
    assert.equal(await value(),term)
  }
  async function find(term){
    await showPanel()
    await app.eval(s=>document.querySelector(s).focus(),head)
    await app.chord('Mod+F')
    await visible(field+':focus')
    await query(term)
  }
  async function close(){
    await app.eval(s=>document.querySelector(s).focus(),field)
    await app.key('Escape')
    await gone(field)
    await visible('.tree-head-toggle:focus')
  }
  const issue='.right-sidebar .search-issue'
  const partial=issue+'[data-state=partial]'
  const empty=area+'.search-empty'
  const truncated=area+'.search-truncated'
  const limit=area+'.search-limit'
  const other=project+' .tree-result'
  await find(name)
  await visible(other)
  await snap('refused',issue)
  await visible(field+':focus')
  await gone(empty)
  await diagnostics(issue,'files.list')
  await app.resize([500,480])
  await showPanel()
  await snap('compact',issue)
  await app.resize([1100,720])
  await showPanel()
  assert.equal(await value(),name)
  const healthy=await app.eval(()=>window.searchTest.project)
  await mode('partial')
  await enter(issue+' button:enabled')
  await visible(result)
  await snap('partial',partial)
  await gone(empty)
  await query('xyz')
  await gone(result)
  await snap('partialEmpty',partial)
  await gone(empty)
  await query(name)
  await mode('truncated')
  await enter(partial+' button:enabled')
  await snap('truncated',truncated)
  await visible(result)
  await visible(other)
  assert.equal(await app.eval(()=>window.searchTest.project),healthy)
  await close()
  await visible(project+' .tree-head-toggle[aria-expanded=false]')
  await mode('limit')
  await find('batch')
  await snap('limit',limit)
  assert.equal(await app.eval(s=>document.querySelectorAll(s).length,result),200)
  await close()
  await mode('normal')
  await find('xyz')
  await snap('empty',empty)
  await gone(result)
  await gone(issue)
  await close()
  await mode('slow')
  await find('txt')
  await wait(()=>window.searchTest.held)
  await close()
  await mode('invalid')
  await find('txt')
  await snap('invalid',issue)
  await gone(result)
  await mode('normal')
  await enter(issue+' button:enabled')
  await visible(result)
  await app.eval(()=>{window.searchTest.release()})
  await wait(()=>!window.searchTest.held)
  await snap('recovered',area+'.tree-search')
  await gone(issue)
  assert.equal(await app.eval(s=>document.querySelector(s).textContent,result+' .tree-name'),local)
  await enter(result)
  await visible('[data-tab-key*="'+local+'"][data-selected=true]')
  await visible('.code-editor .monaco-editor')
  await app.restart()
  await app.resize([1100,720])
  await visible('[data-tab-key*="'+local+'"]')
  await find(name)
  await visible(other)
  await visible(result)
  await snap('reopened',area+'.tree-search')
  await gone(issue)
  assert.equal(await readFile(note,'utf8'),'fixture')
  assert.equal(await readFile(join(checkout.path,tracked),'utf8'),'fixture')
})

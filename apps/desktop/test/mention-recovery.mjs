import {focusedRecovery,selectedSession} from '../review/recovery.mjs'
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {writeFile,mkdir,realpath} from 'node:fs/promises'
import {join} from 'node:path'
import test from 'node:test'
import {setTimeout as delay} from 'node:timers/promises'
import {command,resourceMention} from '@mirai/contracts'
import {buildFixtures,desktop} from '../review/harness.mjs'

const output=process.env.MIRAI_TAB_CAPTURES
const menu='.composer-menu'
const issue=action=>'.recovery-list .suggestion-issue[data-operation="'+action+'"]'
const projects=issue('workspace.projects'),files=issue('files.list'),terminals=issue('terminal.list')
const commands=issue('chat.commands'),skills=issue('chat.codexComposer')
const field='.composer-field textarea'
const history='.user-bubble [data-resource=terminal]'
const panel='dialog:has(> .dialog-body > .tab-diagnostics)'
await buildFixtures()
for(const locale of ['pt-BR','en-US'])test(`Mention and command suggestions · ${locale}`,async t=>{
  const app=await desktop(t,'native-commands',{locale,visible:true})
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
    const button=selector+' [data-suggestion-details]'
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
  // No remote or GitHub account. Install the command stub before attaching the checkout.
  const repo=join(app.dir,pt?'relatorios':'reports')
  execFileSync('git',['init','-q','-b','main',repo])
  await writeFile(join(repo,'invoice.ts'),'export const total=4')
  execFileSync('git',['-C',repo,'add','invoice.ts'])
  execFileSync('git',['-C',repo,'-c','user.name=Fixture','-c','user.email=fixture@example.invalid',
    '-c','commit.gpgSign=false','commit','-q','--allow-empty','-m','init'])
  const {id}=await call('project.save',{path:repo,reference:'main'},{environmentId:app.scope.environmentId})
  await call('workspace.addProjects',{selection:[{projectId:id,reference:'main'}]})
  await visible('[data-root="'+id+'"] .tree-head-tools')
  await app.key('Escape')
  await gone('#workspace-explorer:not([hidden]) .right-sidebar')
  await writeFile(join(path,'report.txt'),'Report 407',{flag:'wx'})
  await writeFile(join(app.dir,'native-commands-claude'),JSON.stringify([{name:'review',description:'Review',argumentHint:''}]))
  await writeFile(join(app.dir,'codex-composer-skills'),JSON.stringify([{name:'audit',description:'Audit',scope:'user',path:join(app.dir,'audit','SKILL.md')}]))
  const first=(await call('tabs.read')).tabs[0].target
  const terminal=await call('terminal.create')
  await call('chat.send',{text:'AUTOR '+resourceMention('terminal',terminal.id,'Terminal 1')},first)
  await visible(history+':enabled')
  await app.eval(()=>{
    const api=window.mirai
    const state={mode:'directory',sends:0,reads:[]}
    window.mentionTest=state
    const fail=code=>{throw Object.assign(Error('SECRET /private-folder/'),{code})}
    window.mirai={...api,command:async request=>{
      const {action,payload,target}=request
      const {mode}=state
      if(action==='github.pr')fail('githubOriginMissing')
      if(action==='chat.send'||action==='terminal.create'){state.sends++;fail('EACCES')}
      if(action==='terminal.list'&&mode==='directory')fail('EACCES')
      if(payload.suggestions===true){
        state.reads.push({action,id:target.worktreeId})
        if(action==='workspace.projects'&&mode==='projects')fail('serviceDisconnected')
        if(action==='terminal.list'&&mode==='terminal')fail('EACCES')
        if(action==='files.list'&&target.worktreeId){
          if(mode==='files')fail('checkoutUnavailable')
          const result=await api.command(request)
          if(mode==='partial')return {...result,partial:true,inaccessible:1}
          if(mode==='limit')return {...result,truncated:true}
          return result
        }
      }
      if(action==='chat.commands'){
        if(mode==='command')fail('agentNativeCommandUnavailable')
        if(mode==='changed')return {status:'ready',context:{provider:'codex'},commands:[{name:'SECRET'}]}
      }
      if(action==='chat.codexComposer'&&payload.action==='skills.list'&&mode==='skills')fail('codexComposerUnavailable')
      return api.command(request)
    }}
  })
  const mode=value=>app.eval(value=>{window.mentionTest.mode=value},value)
  const state=()=>app.eval(()=>window.mentionTest)
  const value=text=>wait((s,v)=>document.querySelector(s)?.value===v,field,text)
  const focused=()=>wait(s=>document.activeElement===document.querySelector(s),field)
  const option=label=>wait(name=>Array.from(document.querySelectorAll('.composer-menu [role=option] strong')).some(el=>el.textContent===name),label)
  async function type(text){
    await app.eval(s=>document.querySelector(s).focus(),field)
    await app.selectAll()
    await app.chord('Backspace')
    await value('')
    await app.type(text)
    await value(text)
  }
  const stale=history+'[data-stale=true]'
  await visible(stale)

  await enter(stale)
  await snap('directory','.mention-directory-issue')
  await mode('normal')
  await enter('.mention-directory-issue button:enabled')
  await gone('.mention-directory-issue')
  await gone(stale)
  await visible(history+':enabled')
  await gone('.terminal-host')
  const prefix=pt?'Consultar @':'Check @'
  await mode('projects')
  await type(prefix)
  await option('report.txt')
  await snap('projects',projects)
  await mode('normal')
  await enter(projects+' button:enabled')
  await gone(projects)
  await option('invoice.ts')
  await focused()
  await value(prefix)
  await app.key('Escape')
  await gone(menu)
  await mode('terminal')
  await type(prefix+'rep')
  await option('report.txt')
  await snap('terminal',terminals)
  await mode('normal')
  await enter(terminals+' button:enabled')
  await gone(terminals)
  await focused()
  await app.key('Escape')
  await mode('files')
  const query=prefix+'inv'
  await type(query)
  await snap('files',files)
  await gone(menu+' [role=option]')
  await app.key('Enter')
  await value(query)
  await visible(files)
  assert.equal((await state()).sends,0)
  await app.chord('F6')
  await visible(files+' button:focus')
  await diagnostics(files,'files.list')
  assert.ok(!messages.details.includes(query))
  await app.resize([500,480])
  await snap('compact',files)
  await focusedRecovery(app)
  await app.resize([1100,720])
  const before=(await state()).reads.length
  await mode('partial')
  await enter(files+' button:enabled')
  await snap('partial',files+'[data-partial=true]')
  await option('invoice.ts')
  await mode('limit')
  await enter(files+' button:enabled')
  await snap('limit','[data-suggestion-limit]')
  const reads=(await state()).reads.slice(before)
  assert.ok(reads.length>=2&&reads.every(r=>r.action==='files.list'&&r.id))
  await app.key('Escape')
  await gone(menu)
  await mode('normal')
  await type(prefix+'no-match-407')
  await snap('empty',menu+' .composer-menu-note[data-empty]')
  await gone('.suggestion-issue')
  await type(query)
  await option('invoice.ts')
  await snap('recovered',menu)
  await app.key('Enter')
  await gone(menu)
  await value(prefix+'invoice.ts ')
  await mode('command')
  await type('/rev')
  await snap('command',commands)
  await mode('changed')
  await enter(commands+' button:enabled')
  await snap('changed',commands+'[data-cause=agentNativeCommandContextChanged]')
  await mode('normal')
  await enter(commands+' button:enabled')
  await gone(commands)
  await option('/review')
  await focused()
  await app.chord('Tab')
  await value('/review ')
  await snap('inserted','.composer-field')
  await mode('skills')
  const {target}=await call('session.create',{accessMode:'full-access',provider:'codex'})
  await visible('.nav-session:not([aria-current]):has(.nav-session-title)')
  await app.eval(()=>document.querySelector('.nav-session:not([aria-current]):has(.nav-session-title)').click())
  await wait((s,id)=>document.querySelector(s)?.id.includes(id),field,target.sessionId)
  await type('/aud')
  await snap('skills',skills)
  await mode('normal')
  await enter(skills+' button:enabled')
  await option('/audit')
  await gone(skills)
  await focused()
  await app.key('Escape')
  assert.equal((await state()).sends,0)
  await visible('.nav-session:not([aria-current]):has(.nav-session-title)')
  await app.eval(()=>document.querySelector('.nav-session:not([aria-current]):has(.nav-session-title)').click())
  await value('/review ')
  await selectedSession(call,first)
  await app.restart()
  await app.resize([1100,720])
  await value('/review ')
  await snap('reopened','.composer-field')
})

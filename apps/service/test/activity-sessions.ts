import {initialPickerFilter,readModelFavorites,saveModelFavorite} from "../../ui/src/settings/modelFavorites"
import { terminalOutput } from '../src/sessions/mentionedResources'
import { expand, shorten, type Mentions } from '../../ui/src/chat/mentions'
import './fixtures/portuguese'
import './subscription-usage'
import './provider-inventory'
import './model-catalog-persistence'
import './model-catalog-context'
import './model-catalog-cache'
import './provider-installation'
import './codex-wsl-profile'
import './installer'
import './packaging'
import './workspace-access'
import './profile-upgrade'
import './terminal-shell'
import assert from 'node:assert/strict'
import { execFileSync,spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { existsSync, chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import fs from 'node:fs'
import { createRequire, syncBuiltinESMExports } from 'node:module'
import { rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import test, { type TestContext } from 'node:test'
import { ApplicationError, appError, command, layoutFor, moveTab, removeTab, resourceMention, SERVICE_API_REVISION, splitTab, tabKey, validTabLayout, type AccessMode, type Data, type Event as MiraiEvent, type TabStrip, type Target, type WorkspaceTab } from '@mirai/contracts'
import { stripKey } from '../../ui/src/tabs/useTabStrips'
import { projectActivitySessionGroups, projectSessions, sessionKey } from '../../ui/src/navigation'
import { projectMatches } from '../../ui/src/projects/projectMatches'
import { filterPickerModels,modelKey,orderedEfforts,type PickerModel } from '../../ui/src/chat/pickerRules'
import { dispatch, chatsFor } from '../src/commands'
import { closeTerminals, liveTerminalCount, managedTerminalStatus, openTerminals, spawnSessionTerminal } from '../src/environment/terminal'
import { candidates, impediment } from '../src/lifecycle/eligibility'
import { adoptLegacyFolder } from '../src/lifecycle/removeActivityDisk'
import { AcpxConversation } from '../src/providers/acpx'
import type { Content, NativeCommand, ProviderEvent, ProviderRegistry, SessionTerminalContext, SessionTerminalPlan } from '../src/providers/provider'
import { providerMessageText } from '../src/providers/provider'
import { providerRegistry } from '../src/providers/registry'
import { resolveAgentProgram } from '../src/providers/program'
import { Claude } from '../src/providers/claude'
import { Copilot,readCopilotCatalog } from '../src/providers/copilot'
import { OpenCode } from '../src/providers/opencode'
import { Codex } from '../src/providers/codex'
import { initRestore } from '../src/sessions/restore'
import { Store } from '../src/storage/database'
import { providerSetupFor } from '../src/providers/setup'
import { recoverService, serve } from '../src/server'
import { discover, LineClient } from '../src/client'
import { updateBlockers } from '../src/updates'
import { enqueue, queued } from '../src/sessions/queue'
import { activitySessionTitles } from '../src/sessions/titles'
import { handoffHistory } from '../src/sessions/handoffContext'
import { readImages, saveImages } from '../src/sessions/attachments'
import { activityDirectory } from '../src/sessions/directory'
import { beginSessionView, beginSessionViewReturn, finishSessionView, readSessionView, recordSessionViewTerminal, type SessionViewOrigin } from '../src/sessions/sessionViewState'
import { importNativeHistory, type NativeViewHistory } from '../src/sessions/importNativeHistory'

const env={environmentId:'test'}

const pickerRows:PickerModel[]=[
  {provider:'claude',value:'depth',displayName:'Profundo',description:'Análise em muitos arquivos'},
  {provider:'codex',value:'depth',displayName:'Profundo',description:'Iteração rápida'},
  {provider:'claude',value:'old',displayName:'Anterior',description:'Catálogo antigo',legacy:true},
]
test('PICKER-C14 Busca combina todos os termos e normaliza acento',()=>{
  assert.deepEqual(filterPickerModels(pickerRows,'all','CLAUDE analise',new Set()).visible,[pickerRows[0]])
  assert.deepEqual(filterPickerModels(pickerRows,'claude','CODEx depth',new Set()).visible,[])
  assert.deepEqual(filterPickerModels(pickerRows,'codex','depth rapida',new Set()).visible,[pickerRows[1]])
  assert.deepEqual(filterPickerModels(pickerRows,'all','PROFUNDO análise',new Set()).visible,[pickerRows[0]])
})
test('PICKER-C20 Recolhe anteriores e conserva favoritos na visão própria',()=>{
  const favorite=new Set([modelKey(pickerRows[2])])
  assert.deepEqual(filterPickerModels(pickerRows,'all','',favorite),{visible:pickerRows.slice(0,2),legacy:[pickerRows[2]]})
  assert.deepEqual(filterPickerModels(pickerRows,'favorites','antigo',favorite),{visible:[pickerRows[2]],legacy:[]})
})
test('PICKER-C29 Mantém a ordem dos níveis reconhecidos',()=>{
  assert.deepEqual(orderedEfforts(['ultra','default','max','low','high','minimal','low','xhigh','none','medium']),
    ['none','minimal','low','medium','high','xhigh','max','ultra','default'])
})
test('PKT17 modelos com mesmo ID mantêm identidades distintas por agente',()=>{
  const favorite=new Set([modelKey(pickerRows[1])])
  assert.deepEqual(filterPickerModels(pickerRows,'favorites','depth',favorite).visible,[pickerRows[1]])
})

const catalogForSearch={projects:[
  {id:'reports',name:'Relatórios',path:'/git/equipe/Relatórios'},
  {id:'support',name:'Suporte',path:'/git/equipe/Suporte'},
  {id:'website',name:'Site',path:'/git/comercial/Site'},
].map(project=>({...project,environmentId:env.environmentId,reference:'main',workspaces:[]}))}

test('Catálogo sem termo lista somente projetos ainda não escolhidos',()=>{
  const selection=[{projectId:'support',reference:'main'}]
  const {eligible,matches}=projectMatches(catalogForSearch,selection,'  ')
  assert.deepEqual(eligible.map(project=>project.id),['reports','website'])
  assert.deepEqual(matches.map(project=>project.id),['reports','website'])
  assert.deepEqual(projectMatches({projects:[]},[]),{eligible:[],matches:[]})
})

test('Catálogo combina nome e caminho e distingue filtro sem resultado',()=>{
  const search=(query:string,selection=[{projectId:'support',reference:'main'}])=>projectMatches(catalogForSearch,selection,query)
  assert.deepEqual(search(' LATÓ ').matches.map(project=>project.id),['reports'])
  assert.deepEqual(search('EQUIPE').matches.map(project=>project.id),['reports'])
  const unmatched=search('inexistente')
  assert.deepEqual(unmatched.eligible.map(project=>project.id),['reports','website'])
  assert.deepEqual(unmatched.matches,[])
  const selected=catalogForSearch.projects.map(project=>({projectId:project.id,reference:project.reference}))
  assert.deepEqual(search('',selected),{eligible:[],matches:[]})
})

test('PACK-080 Cinco tipos preservam identidade ao reordenar',()=>{
  const target={...env,workspaceId:'activity'}
  const session={...target,sessionId:'session'}
  const tabs:WorkspaceTab[]=[
    {kind:'session',target:session},
    {kind:'file',target,path:'draft.md'},
    {kind:'terminal',target,path:'/tmp',name:'Shell',terminalId:'terminal'},
    {kind:'diff',target,path:'/tmp',name:'Changes',file:'draft.md',staged:true},
    {kind:'subagent',target:session,toolUseId:'call',name:'Reviewer'},
  ]
  let state:TabStrip={tabs,selected:tabKey(tabs[1]),revision:0}
  for(const tab of tabs.slice(1)) state=moveTab(state,tabKey(tab),'primary',{key:tabKey(state.tabs[0]),edge:'before'})
  assert.deepEqual(state.tabs,[...tabs].reverse())
  assert.deepEqual(state.tabs.map(tabKey),tabs.map(tabKey).reverse())
  assert.equal(state.selected,tabKey(tabs[1]))
  assert.equal(moveTab(state,tabKey(tabs[0]),'primary',{key:'removed in another revision',edge:'before'}),state)
})

test('PACK-082 Terceira coluna é inválida',()=>{
  const tabs:WorkspaceTab[]=['one','two','three'].map(path=>({kind:'file',target:env,path}))
  const [one,two,three]=tabs.map(tabKey)
  const state={tabs,selected:one,revision:0}
  const split=splitTab(state,three,'right')
  assert.equal(validTabLayout(split.tabs,layoutFor(split)),true)
  assert.deepEqual(layoutFor(split).groups.map(group=>group.keys),[[one,two],[three]])
  assert.equal(splitTab(split,two,'left'),split)
  const singleton={...state,tabs:[tabs[0]]}
  assert.equal(splitTab(singleton,one,'right'),singleton)
  const primary={id:'primary',keys:[one],selected:one}
  const secondary={id:'secondary',keys:[two],selected:two}
  const candidate={focus:'primary',ratio:.5}
  assert.equal(validTabLayout(tabs,{...candidate,groups:[primary,secondary,{id:'third',keys:[three],selected:three}]}),false)
  assert.equal(validTabLayout(tabs,{...candidate,groups:[primary,{...secondary,keys:[one,two,three]}]}),false)
  assert.equal(validTabLayout(tabs,{...candidate,groups:[primary,secondary]}),false)
  assert.equal(validTabLayout(tabs,{...candidate,groups:[{...primary,selected:two},{...secondary,keys:[two,three]}]}),false)
})

test('PACK-091 Esvaziar um lado reúne o espaço',()=>{
  const tabs:WorkspaceTab[]=['one','two','three','four'].map(path=>({kind:'file',target:env,path}))
  const [one,two,three,four]=tabs.map(tabKey)
  const split=splitTab({tabs,selected:two,revision:7},four,'left')
  const neighbor=removeTab(split,two)
  assert.deepEqual(layoutFor(neighbor).groups.map(group=>group.selected),[four,three])
  assert.equal(layoutFor(removeTab(removeTab(split,three),two)).groups[1].selected,one)
  for(const result of [removeTab(split,four),moveTab(split,four,'primary',{key:three,edge:'after'})]){
    const layout=layoutFor(result)
    assert.equal(layout.groups.length,1)
    assert.equal(layout.focus,'primary')
    assert.deepEqual(layout.groups[0],{id:'primary',keys:result.tabs.map(tabKey),selected:result.selected})
  }
  const closed=removeTab(split,four)
  assert.deepEqual(closed.tabs,tabs.slice(0,3))
  assert.equal(closed.selected,two)
  const moved=moveTab(split,four,'primary',{key:three,edge:'after'})
  assert.deepEqual(moved.tabs,tabs)
  assert.equal(moved.selected,four)
  const empty=[one,two,three].reduce(removeTab,closed)
  assert.deepEqual(empty.tabs,[])
  assert.equal(empty.selected,null)
  assert.equal(validTabLayout(empty.tabs,layoutFor(empty)),true)
})

// These service tests stub the protocol methods on these prototypes.
function fixtureProviders():ProviderRegistry {
  return {
    terminalProviders:['claude','codex','opencode','copilot'],
    claude:(cwd,emit,permissions)=>new Claude(cwd,emit,permissions),
    codex:(cwd,emit,permissions)=>new Codex(cwd,emit,permissions),
    opencode:(cwd,emit,permissions)=>new OpenCode(cwd,emit,permissions),
    copilot:(cwd,emit,permissions)=>new Copilot(cwd,emit,permissions),
  }
}
async function fixture(t:TestContext,{offline=false,accessMode='full-access',providers}:{offline?:boolean;accessMode?:AccessMode;providers?:ProviderRegistry}={}) {
  const dir=mkdtempSync(join(tmpdir(),'mirai-sessions-'))
  const open=t.mock.method(Claude.prototype,'open',async(id?:string)=>{
    if(offline)throw Error('offline')
    return id ?? randomUUID()
  })
  const sent:{thread:string;text:string}[]=[]
  t.mock.method(Claude.prototype,'send',async(thread:string,{text}:{text:string})=>{sent.push({thread,text});return randomUUID()})
  t.mock.method(Claude.prototype,'history',async()=>[])
  t.mock.method(Claude.prototype,'commands',async()=>[])
  const old=process.env.MIRAI_WORKSPACE_ROOT
  process.env.MIRAI_WORKSPACE_ROOT=join(dir,'workspaces')
  const db=join(dir,'mirai.sqlite'), store=new Store(db,env.environmentId),chats=chatsFor(store,providers??fixtureProviders())
  t.after(async()=>{
    if(store.sql.isOpen){await chats.close();closeTerminals(store);store.close()}
    if(old===undefined)delete process.env.MIRAI_WORKSPACE_ROOT;else process.env.MIRAI_WORKSPACE_ROOT=old
    await rm(dir,{recursive:true,force:true,maxRetries:8,retryDelay:100})
  })
  const call=(action:string,target:Target,payload:Data={},id?:string)=>dispatch(store,command(action,target,payload,id))
  const creation=command('workspace.create',env,{title:'Investigação',selection:[],accessMode})
  const activity=await dispatch(store,creation)
  const scope=activity.target as Target,path=String(activity.path)
  const initial=(await call('tabs.read',scope)).tabs as WorkspaceTab[]
  const first=initial[0].target
  const create=async(payload:Data={})=>(await call('session.create',scope,payload)).target as Target
  const tool=(target:Target,name:string,args:Data={})=>chats['tool'](chats.session(target),{kind:'tool',threadId:'test',requestId:'test',callId:randomUUID(),tool:name,args})
  function checkout(state='Pronta',workspace=scope.workspaceId!,directory=path) {
    const tree=randomUUID(),project=randomUUID(),cwd=join(directory,'worktrees',tree)
    mkdirSync(cwd,{recursive:true})
    store.sql.prepare('INSERT INTO projects VALUES(?,?,?,?)').run(project,'api',join(dir,project),'main')
    store.sql.prepare('INSERT INTO inclusions VALUES(?,?,?,?)').run(workspace,project,'main',state)
    store.sql.prepare('INSERT INTO worktrees(id,workspace_id,project_id,path,commit_id) VALUES(?,?,?,?,?)').run(tree,workspace,project,cwd,'abc')
    return {tree,cwd}
  }
  return {store,chats,db,dir,scope,path,call,create,tool,checkout,open,sent,first,creation}
}

async function repositoriesForSelection(t:TestContext) {
  const f=await fixture(t)
  const selected=[{name:'Disponível',reference:'alternativa'},{name:'Em revisão',reference:'revisao'}]
  const selection=[]
  const paths:string[]=[]
  const git=(path:string,...args:string[])=>execFileSync('git',['-C',path,'-c','user.email=test@example.org','-c','user.name=Teste',...args],{stdio:'pipe'})
  for(const {name,reference} of selected){
    const path=join(f.dir,name)
    mkdirSync(path)
    git(path,'init','-q','-b','main')
    git(path,'commit','--allow-empty','-qm','base')
    git(path,'branch',reference)
    git(path,'remote','add','origin',path)
    const project=await f.call('project.save',env,{path,reference:'main'})
    assert.deepEqual((await f.call('project.branches',env,{path})).branches,['main',reference].sort())
    selection.push({projectId:project.id,reference})
    paths.push(path)
  }
  git(paths[1],'branch','-d','revisao')
  git(paths[1],'tag','revisao')
  return {...f,selection,restore:()=>{git(paths[1],'tag','-d','revisao');git(paths[1],'branch','revisao')}}
}

const viewOrigin = { provider:'claude' as const, threadId:'native-1', profile:'local-profile', cwd:'native-cwd', checkpoint:{cursor:'last-message'} }

test('MIRAI-SESSION-VIEW T2 conserva a intenção e a confirmação em outro processo', async t => {
  const {store,db,first}=await fixture(t)
  const request=command('session.viewTerminal',first)
  const started=beginSessionView(store,request,viewOrigin)
  assert.equal(started.created,true)
  const reloaded=new Store(db,env.environmentId)
  try {
    assert.deepEqual(readSessionView(reloaded,first.sessionId!),{
      ...viewOrigin,sessionId:first.sessionId,conversation:first.conversationId,generation:started.generation,
      operationId:request.operationId,phase:'opening',terminalId:null,processId:null,exitCode:null,localProcess:false,
    })
    recordSessionViewTerminal(reloaded,first.sessionId!,started.generation,{terminalId:'managed-pty',processId:123})
    assert.deepEqual(readSessionView(store,first.sessionId!),{
      ...viewOrigin,sessionId:first.sessionId,conversation:first.conversationId,generation:started.generation,
      operationId:request.operationId,phase:'terminal',terminalId:'managed-pty',processId:123,exitCode:null,localProcess:false,
    })
  } finally { reloaded.close() }
})

test('MIRAI-SESSION-VIEW T2 repete operação sem reservar outro terminal', async t => {
  const {store,first}=await fixture(t)
  const request=command('session.viewTerminal',first)
  const started=beginSessionView(store,request,viewOrigin)
  assert.deepEqual(beginSessionView(store,request,viewOrigin),{generation:started.generation,created:false})
  assert.throws(()=>beginSessionView(store,command(request.action,first),viewOrigin),{issue:{code:'operationInProgress',args:[]}})
  assert.equal(readSessionView(store,first.sessionId!)?.operationId,request.operationId)
})

test('MIRAI-SESSION-VIEW T2 descarta a geração anterior', async t => {
  const {store,first}=await fixture(t)
  const firstRequest=command('session.viewTerminal',first)
  const old=beginSessionView(store,firstRequest,viewOrigin)
  finishSessionView(store,first.sessionId!,old.generation,'opening')
  const current=beginSessionView(store,command(firstRequest.action,first),viewOrigin)
  assert.notEqual(current.generation,old.generation)
  assert.throws(()=>recordSessionViewTerminal(store,first.sessionId!,old.generation,{terminalId:'late-pty',processId:123}),
    {issue:{code:'operationInProgress',args:[]}})
  assert.deepEqual(beginSessionView(store,firstRequest,viewOrigin),{generation:old.generation,created:false})
  assert.equal(readSessionView(store,first.sessionId!)?.terminalId,null)
  assert.equal(readSessionView(store,first.sessionId!)?.generation,current.generation)
})

test('MIRAI-SESSION-VIEW T3 executa com argumentos e diretório preservados', {timeout:20000}, async t => {
  const {store,path,first,call}=await fixture(t)
  const cwd=join(path,'diretório com espaços')
  mkdirSync(cwd)
  store.sql.prepare('UPDATE chat_sessions SET cwd=? WHERE id=?').run(cwd,first.sessionId!)
  const script=join(cwd,'cli com espaços.cjs'), output=join(cwd,'argumentos.json')
  writeFileSync(script,'require("node:fs").writeFileSync("argumentos.json",JSON.stringify(process.argv.slice(2)))')
  const args=['--resume','native thread with spaces','$preservar']
  const program={binary:process.execPath,command:process.execPath,prefix:[script],cwd,processCwd:cwd,env:process.env,fromWindows:false}
  const opened=spawnSessionTerminal(store,first,'Agente',program,args)
  await t.waitFor(()=>assert.equal(managedTerminalStatus(store,first,opened.id)?.exitCode,0),{timeout:12000})
  assert.deepEqual(JSON.parse(readFileSync(output,'utf8')),args)
  const snapshot=await call('terminal.read',first,{id:opened.id})
  assert.equal(snapshot.exitCode,0)
})

test('MIRAI-SESSION-VIEW T3 mantém uma instância visível para a aba da sessão', {timeout:30000}, async t => {
  const {store,path,first,scope,call,create}=await fixture(t)
  const script=join(path,'cli interativa.cjs')
  writeFileSync(script,'console.log("PTY PRONTO");process.stdin.resume();process.stdin.on("data",()=>process.exit(0))')
  const program={binary:process.execPath,command:process.execPath,prefix:[script],cwd:path,processCwd:path,env:process.env,fromWindows:false}
  const opened=spawnSessionTerminal(store,first,'Agente',program,[])
  assert.equal(liveTerminalCount(store),1)
  assert.equal(openTerminals(store,scope)[0].id,opened.id)
  assert.deepEqual(await call('terminal.list',scope),{terminals:[]})
  await t.waitFor(async ()=>assert.match(String((await call('terminal.read',first,{id:opened.id})).output),/PTY PRONTO/),{timeout:12000})
  assert.equal(managedTerminalStatus(store,first,opened.id)?.pid,opened.pid)
  assert.ok(opened.pid>0)
  await assert.rejects(call('terminal.read',scope,{id:opened.id}),{issue:{code:'terminalUnavailableForThisTarget',args:[]}})
  await assert.rejects(call('terminal.write',await create(),{id:opened.id,input:'x\r'}),{issue:{code:'terminalUnavailableForThisTarget',args:[]}})
  await assert.rejects(call('terminal.close',first,{id:opened.id}),{issue:{code:'theTerminalIsStillRunning',args:[]}})
  await assert.rejects(call('workspace.archive',scope),{issue:{code:'theTerminalIsStillRunning',args:[]}})
  await call('terminal.write',first,{id:opened.id,input:'exit\r'})
  await t.waitFor(()=>assert.equal(managedTerminalStatus(store,first,opened.id)?.exitCode,0),{timeout:12000})
  assert.equal(liveTerminalCount(store),0)
})

test('MIRAI-SESSION-VIEW T3 recusa executar fora do diretório da sessão', async t => {
  const {store,path,first}=await fixture(t)
  const program={binary:process.execPath,command:process.execPath,prefix:[],cwd:path,processCwd:dirname(path),env:process.env,fromWindows:false}
  assert.throws(()=>spawnSessionTerminal(store,first,'Agente',program,[]),{issue:{code:'terminalUnavailableForThisTarget',args:[]}})
  assert.equal(liveTerminalCount(store),0)
})

function reserveTestTerminal(store: Store, target: Target) {
  const intent=beginSessionView(store,command('session.viewTerminal',target),viewOrigin)
  recordSessionViewTerminal(store,target.sessionId!,intent.generation,{terminalId:'fixture-pty',processId:123})
  return intent
}

test('MIRAI-SESSION-VIEW VIEW-09 reserva entrada à visão que tem posse', {timeout:30000}, async t => {
  const {store,chats,first,call,create,finish,openings,sent,tool}=await sessionViewFixture(t)
  const sender=await create()
  const {confirmation}=await call('session.view',first)
  const active=await call('session.viewTerminal',first,{confirmedPolicy:true,confirmation})
  assert.equal(active.view,'terminal')
  const id=String(active.terminalId)
  const terminal=managedTerminalStatus(store,first,id)
  assert.ok(terminal && terminal.pid>0)
  assert.equal(terminal.exitCode,undefined)
  const thread=chats.session(first).thread_id
  const connectionCount=openings.length
  const before=store.events(0)
  const issue={issue:{code:'agentTerminalHasControl',args:[]}}
  await assert.rejects(call('chat.send',first,{text:'Não envie'}),issue)
  await assert.rejects(call('chat.queue.sendNow',first,{id:'pending'}),issue)
  await assert.rejects(call('chat.queue.resume',first),issue)
  await assert.rejects(call('chat.reconnect',first),issue)
  await assert.rejects(tool(sender,'mirai_send_message',{id:first.sessionId,text:'Mantenha o destino'}),
    {issue:{code:'sessionDestinationUnavailable',args:[]}})
  assert.deepEqual(store.events(0),before)
  assert.equal(openings.length,connectionCount)
  assert.equal(sent.length,0)
  assert.equal((await call('session.view',first)).terminalId,id)
  await finish(id)
  assert.equal((await call('session.viewChat',first)).view,'chat')
  await assert.rejects(call('terminal.write',first,{id,input:'x'}),{issue:{code:'terminalUnavailableForThisTarget',args:[]}})
  await call('chat.send',first,{text:'Chat retomado'})
  await t.waitFor(()=>assert.deepEqual(sent,[{thread,text:'Chat retomado'}]))
})

test('MIRAI-SESSION-VIEW ERR-03 bloqueia encerramento enquanto TUI tem posse', {timeout:30000}, async t => {
  const {store,chats,first,call,finish}=await sessionViewFixture(t)
  const {confirmation}=await call('session.view',first)
  const active=await call('session.viewTerminal',first,{confirmedPolicy:true,confirmation})
  const id=String(active.terminalId)
  const terminal=managedTerminalStatus(store,first,id)
  assert.ok(terminal && terminal.pid>0)
  assert.equal(terminal.exitCode,undefined)
  await assert.rejects(call('session.end',first),(error: unknown)=>{
    assert.ok(error instanceof ApplicationError)
    assert.equal(error.issue.code,'cannotEnd')
    assert.deepEqual(error.issue.reasons?.items,[{code:'agentTerminalHasControl',args:[]}])
    return true
  })
  assert.equal(chats.session(first).ended_at,null)
  const preserved=await call('session.view',first)
  assert.equal(preserved.view,'terminal')
  assert.equal(preserved.terminalId,id)
  assert.deepEqual(managedTerminalStatus(store,first,id),terminal)
  await finish(id)
  assert.equal((await call('session.viewChat',first)).view,'chat')
  await call('session.end',first)
  assert.notEqual(chats.session(first,true).ended_at,null)
})

test('MIRAI-SESSION-VIEW T5 impede mudanças e catálogos conectados enquanto TUI tem posse', async t => {
  const {store,chats,first,call,open}=await fixture(t)
  reserveTestTerminal(store,first)
  const issue={issue:{code:'agentTerminalHasControl',args:[]}}
  await assert.rejects(call('session.selectProvider',first,{provider:'codex'}),issue)
  await assert.rejects(call('session.setAccessMode',first,{accessMode:'ask-for-approval'}),issue)
  await assert.rejects(call('chat.setModel',first,{model:'other'}),issue)
  await assert.rejects(call('chat.commands',first),issue)
  await assert.rejects(call('chat.models',first),issue)
  await assert.rejects(call('chat.send',first,{text:'/clear'}),issue)
  assert.equal(open.mock.callCount(),0)
  assert.equal(chats.session(first).provider,'claude')
  assert.equal(chats.session(first).conversation,first.conversationId)
})

async function nativeHistoryFixture(t: TestContext) {
  const f=await fixture(t)
  const origin={...viewOrigin,cwd:f.path}
  f.store.sql.prepare('UPDATE chat_sessions SET thread_id=? WHERE id=?').run(origin.threadId,f.first.sessionId!)
  const old=f.store.append(command('chat.send',f.first),'chat.message',{role:'user',text:'Antes do terminal'})
  const {generation}=beginSessionView(f.store,command('session.viewTerminal',f.first),origin)
  recordSessionViewTerminal(f.store,f.first.sessionId!,generation,{terminalId:'fixture-pty',processId:123})
  beginSessionViewReturn(f.store,f.first.sessionId!,generation)
  const request=command('session.viewChat',f.first)
  const history:NativeViewHistory={
    ...origin,since:origin.checkpoint,checkpoint:{cursor:'new-response'},complete:true,
    messages:[
      {id:'new-1',role:'user',text:'Mesmo texto',at:100},
      {id:'new-2',role:'user',text:'Mesmo texto',at:200},
      {id:'new-response',role:'assistant',text:'Resposta concluída',at:300},
    ],
  }
  return {...f,origin,old,generation,request,history}
}

test('MIRAI-SESSION-VIEW HIST-02 importa uma vez e preserva posição',async t=>{
  const {store,db,first,old,generation,request,history}=await nativeHistoryFixture(t)
  assert.equal(importNativeHistory(store,request,generation,history),3)
  assert.equal(importNativeHistory(store,request,generation,history),0)
  const reloaded=new Store(db,env.environmentId)
  try {
    assert.equal(importNativeHistory(reloaded,request,generation,history),0)
    assert.deepEqual(reloaded.events(0).find(e=>e.sequence===old.sequence),old)
    const imported=reloaded.events(old.sequence).filter(e=>e.payload.source==='terminal')
    assert.deepEqual(imported.map(e=>[e.kind,e.payload.text,e.payload.at,e.target.turnId]),[
      ['chat.message','Mesmo texto',100,undefined],['chat.message','Mesmo texto',200,undefined],
      ['chat.item','Resposta concluída',300,undefined],
    ])
    assert.equal(imported[0].payload.role,'user')
    assert.equal(imported[2].payload.streaming,false)
    assert.deepEqual(readSessionView(reloaded,first.sessionId!)?.checkpoint,history.checkpoint)
    assert.equal(reloaded.sql.prepare('SELECT last_sequence FROM native_conversations WHERE thread_id=?')
      .get(history.threadId)?.last_sequence,imported[2].sequence)
  } finally { reloaded.close() }
})

test('MIRAI-SESSION-VIEW T6 rejeita histórico de outro vínculo nativo',async t=>{
  const {store,chats,first,origin,generation,request,history}=await nativeHistoryFixture(t)
  const before=store.events(0)
  for(const divergent of [{threadId:'another-thread'},{provider:'codex' as const},{profile:'other-profile'},{cwd:'other-directory'}])
    assert.throws(()=>importNativeHistory(store,request,generation,{...history,...divergent}),
      {issue:{code:'nativeHistoryUnverified',args:[]}})
  assert.deepEqual(store.events(0),before)
  assert.equal(chats.session(first).thread_id,origin.threadId)
  assert.equal(store.sql.prepare('SELECT COUNT(*) AS total FROM native_history_receipts').get()?.total,0)
})

test('MIRAI-SESSION-VIEW T6 preserva checkpoint se a leitura está incompleta ou começa em outro corte',async t=>{
  const {store,first,origin,generation,request,history}=await nativeHistoryFixture(t)
  const before=store.events(0)
  for(const page of [{...history,complete:false},{...history,since:{cursor:'wrong'}},
    {...history,messages:[history.messages[0],{...history.messages[1],id:''}]}])
    assert.throws(()=>importNativeHistory(store,request,generation,page),{issue:{code:'nativeHistoryUnverified',args:[]}})
  assert.deepEqual(store.events(0),before)
  assert.deepEqual(readSessionView(store,first.sessionId!)?.checkpoint,origin.checkpoint)
  assert.equal(importNativeHistory(store,request,generation,history),3)
})

test('MIRAI-SESSION-VIEW T6 reverte eventos e recibos quando a gravação falha no meio',async t=>{
  const {store,first,origin,generation,request,history}=await nativeHistoryFixture(t)
  const before=store.events(0)
  store.sql.exec(`CREATE TRIGGER reject_second_receipt BEFORE INSERT ON native_history_receipts
    WHEN NEW.message_id='new-2' BEGIN SELECT RAISE(ABORT,'fixture write failed'); END`)
  assert.throws(()=>importNativeHistory(store,request,generation,history),/fixture write failed/)
  assert.deepEqual(store.events(0),before)
  assert.deepEqual(readSessionView(store,first.sessionId!)?.checkpoint,origin.checkpoint)
  assert.equal(store.sql.prepare('SELECT COUNT(*) AS total FROM native_history_receipts').get()?.total,0)
  store.sql.exec('DROP TRIGGER reject_second_receipt')
  assert.equal(importNativeHistory(store,request,generation,history),3)
})

async function sessionViewFixture(t:TestContext,agent:'claude'|'copilot'='claude') {
  const providers:ProviderRegistry=fixtureProviders(), base=providers.claude!
  providers.terminalProviders=[agent]
  const trace:string[]=[]
  const control:{plan?:Partial<SessionTerminalPlan>;problem?:Error;closing?:Promise<void>;exitEarly?:boolean|'with-output';queryTerminal?:boolean;
    read?:(origin:SessionViewOrigin)=>Promise<NativeViewHistory>;
    returnedThread?:string}={}
  const openings:{thread?:string;options?:Data;mode:AccessMode}[]=[]
  let prepared:SessionTerminalPlan|undefined
  providers[agent]=(cwd,emit,permissions)=>{
    const provider=base(cwd,emit,permissions)
    const providerOpen=provider.open.bind(provider)
    return Object.assign(provider,{
      prepareTerminal:async ({threadId}: {threadId:string})=>{
        trace.push('prepare')
        if(control.problem)throw control.problem
        const script=join(cwd,'owned terminal.cjs')
        const signal=agent==='copilot'?'\x1b]7501;state=idle:app=copilot\x07':'\x1b[?2004h❯'
        const ready='process.stdout.write('+JSON.stringify(signal)+');'+
          'console.log("CLI PRONTA");process.stdin.resume();process.stdin.on("data",()=>process.exit(0))'
        const handshake='process.stdin.setRawMode(true);let data="";function receive(chunk){data+=chunk;'+
          'if(!data.includes("\\x1b[1;1R"))return;process.stdin.off("data",receive);'+ready+'}'+
          'process.stdin.on("data",receive);process.stdout.write("\\x1b[6n")'
        const failure=control.exitEarly==='with-output'
          ?'console.error("Perfil inválido: a TUI não abriu");setTimeout(()=>process.exit(37),1000)'
          :'process.exit(7)'
        writeFileSync(script,control.exitEarly?failure:control.queryTerminal?handshake:ready)
        prepared={
          origin:{...viewOrigin,cwd,threadId,provider:agent,checkpoint:agent==='copilot'?{reserved:true}:viewOrigin.checkpoint},
          program:{binary:process.execPath,command:process.execPath,prefix:[script],cwd,processCwd:cwd,env:process.env,fromWindows:false},
          args:['--resume',threadId],...control.plan,
        }
        return prepared
      },
      open:async (...args:Parameters<typeof provider.open>)=>{
        openings.push({thread:args[0],options:args[3]&&{...args[3]},mode:permissions.mode})
        return control.returnedThread ?? providerOpen(...args)
      },
      readTerminalHistory:async (origin:SessionViewOrigin)=>{
        trace.push('read')
        return control.read ? control.read(origin) : {...origin,since:origin.checkpoint,complete:true,messages:[]}
      },
      close:()=>{trace.push('close');return control.closing},
      interrupt:async()=>{trace.push('interrupt')},
    })
  }
  const f=await fixture(t,{providers,accessMode:'ask-for-approval'})
  if(agent==='copilot')await f.chats.selectProvider(command('session.provider',f.first,{provider:agent}))
  const req=(target=f.first,id?:string)=>command('session.viewTerminal',target,
    {confirmedPolicy:true,confirmation:{target,provider:agent}},id)
  const enter=(request=req())=>f.chats.openSessionTerminal(request)
  const finish=async(id:string)=>{
    await f.call('terminal.write',f.first,{id,input:'exit\r'})
    await t.waitFor(()=>assert.equal(managedTerminalStatus(f.store,f.first,id)?.exitCode,0),{timeout:12000})
  }
  return {...f,enter,finish,req,trace,control,providers,openings,prepared:()=>prepared}
}

test('MIRAI-SESSION-VIEW T3 aguarda a confirmação do ConPTY depois de o pipe fechar',
  {skip:process.platform!=='win32',timeout:30000},async t=>{
    type WindowsTerminalFixture={_agent:object;emit:(event:string,...args:unknown[])=>boolean}
    const require=createRequire(import.meta.url)
    const implementation=dirname(require.resolve(`@lydell/node-pty-win32-${process.arch}`))
    const {WindowsTerminal}=require(join(implementation,'windowsTerminal.js')) as
      {WindowsTerminal:{prototype:WindowsTerminalFixture}}
    const emit=WindowsTerminal.prototype.emit
    let pipeClosed=false,nativeExit=false
    t.mock.method(WindowsTerminal.prototype,'emit',function(this:WindowsTerminalFixture,event:string,...args:unknown[]){
      if(event!=='exit')return emit.call(this,event,...args)
      Object.defineProperty(this._agent,'exitCode',{configurable:true,get:()=>nativeExit?0:undefined})
      pipeClosed=true
      return emit.call(this,event,undefined)
    })
    const {store,first,call,enter}=await sessionViewFixture(t)
    const id=(await enter()).terminalId!
    try {
      await call('terminal.write',first,{id,input:'exit\r'})
      await t.waitFor(()=>assert.equal(pipeClosed,true))
      assert.equal(readSessionView(store,first.sessionId!)?.exitCode,null)
      await assert.rejects(call('terminal.write',first,{id,input:'artefato tardio'}),{issue:{code:'terminalClosed',args:[]}})
      await assert.rejects(call('session.viewChat',first),{issue:{code:'agentTerminalHasControl',args:[]}})
    } finally {
      nativeExit=true
    }
    await t.waitFor(()=>assert.equal(readSessionView(store,first.sessionId!)?.exitCode,0))
    assert.equal((await call('session.viewChat',first)).view,'chat')
  })

test('MIRAI-SESSION-VIEW T13 Copilot retorna à mesma sessão vazia após saída sem transcript',{timeout:30000},async t=>{
  const {store,chats,first,enter,finish,control,openings,sent}=await sessionViewFixture(t,'copilot')
  const id=(await enter()).terminalId!
  const original=chats.session(first).thread_id
  await finish(id)
  const request=command('session.viewChat',first)
  control.read=async()=>{throw appError('nativeHistoryUnverified')}
  await assert.rejects(chats.restoreSessionChat(request),{issue:{code:'nativeHistoryUnverified',args:[]}})
  assert.equal(chats.session(first).thread_id,original)
  control.read=async origin=>({...origin,since:origin.checkpoint,complete:true,messages:[],unmaterialized:true})
  control.returnedThread='next-empty-native'
  assert.equal((await chats.restoreSessionChat(request)).view,'chat')
  assert.equal((await chats.restoreSessionChat(request)).view,'chat')
  assert.equal(openings.length,2)
  assert.equal(openings.at(-1)?.thread,undefined)
  assert.equal(openings.at(-1)?.mode,'ask-for-approval')
  assert.equal(chats.session(first).thread_id,'next-empty-native')
  assert.equal(chats.session(first).conversation,first.conversationId)
  assert.equal(store.sql.prepare('SELECT thread_id FROM native_conversations WHERE conversation=?').get(first.conversationId!)?.thread_id,'next-empty-native')
  assert.deepEqual(sent,[])
})

test('MIRAI-SESSION-VIEW T13 Copilot não renova o vínculo se há histórico gravado',{timeout:30000},async t=>{
  const {store,chats,first,enter,finish,control,openings}=await sessionViewFixture(t,'copilot')
  const original=store.append(command('test.old',first),'chat.message',{role:'user',text:'Original'})
  const id=(await enter()).terminalId!
  const thread=chats.session(first).thread_id
  await finish(id)
  control.read=async origin=>({...origin,since:origin.checkpoint,complete:true,messages:[],unmaterialized:true})
  await assert.rejects(chats.restoreSessionChat(command('session.viewChat',first)),{issue:{code:'nativeHistoryUnverified',args:[]}})
  assert.equal(openings.length,1)
  assert.equal(chats.session(first).thread_id,thread)
  assert.deepEqual(store.events(0).find(e=>e.sequence===original.sequence),original)
})

async function nativeCommandFixture(t:TestContext){
  const providers=fixtureProviders(),base=providers.claude!
  const sent:{provider:string;thread:string;text:string;route:'native'|'text'}[]=[]
  const catalogues:Record<'claude'|'codex',()=>Promise<NativeCommand[]>>={
    claude:async()=>[{name:'review',description:'Revisão Claude',argumentHint:'alvo'}],
    codex:async()=>[{name:'review',description:'Revisão Codex',argumentHint:'arquivo'}],
  }
  const notify:Partial<Record<'claude'|'codex',()=>void>>={}
  for(const name of ['claude','codex'] as const){
    providers[name]=(cwd,emit,permissions)=>{
      const provider=base(cwd,emit,permissions)
      const open=provider.open.bind(provider)
      return Object.assign(provider,{
        open:async (...args:Parameters<typeof provider.open>)=>{
          const thread=await open(...args)
          notify[name]=()=>emit({kind:'commandsChanged',threadId:thread})
          return thread
        },
        commands:()=>catalogues[name](),
        runCommand:async(thread:string,{text}:Content)=>{sent.push({provider:name,thread,text,route:'native'});return randomUUID()},
        send:async(thread:string,{text}:Content)=>{sent.push({provider:name,thread,text,route:'text'});return randomUUID()},
      })
    }
  }
  const f=await fixture(t,{providers})
  const codex=(target=f.first)=>f.chats.selectProvider(command('session.provider',target,{provider:'codex'}))
  return {...f,catalogues,sent,notify,codex}
}

test('MIRAI-SESSION-VIEW ERR-04 envia comando homônimo ao provider ativo',async t=>{
  const {call,chats,first,create,codex,sent}=await nativeCommandFixture(t)
  const second=await create()
  await codex(second)
  await call('chat.send',first,{text:'/review relatorio'})
  await call('chat.send',second,{text:'/review  "outro arquivo" aussi'})
  assert.deepEqual(sent,[
    {provider:'claude',thread:chats.session(first).thread_id,text:'/review relatorio',route:'native'},
    {provider:'codex',thread:chats.session(second).thread_id,text:'/review  "outro arquivo" aussi',route:'native'},
  ])
})

test('MIRAI-SESSION-VIEW CMD-10 envia caminhos absolutos como texto',async t=>{
  const {call,chats,first,sent,catalogues}=await nativeCommandFixture(t)
  const paths=['/review/equipe/pedido.txt','Leia /tmp/saida.log','/var/lib/relatorio.json é o arquivo que quero discutir']
  await call('chat.send',first,{text:paths[0]})
  catalogues.claude=async()=>{throw appError('agentInvalidReply','Claude Code')}
  await assert.rejects(call('chat.commands',first),{issue:{code:'agentInvalidReply',args:['Claude Code']}})
  for(const text of paths.slice(1))await call('chat.send',first,{text})
  assert.deepEqual(await call('chat.send',first,{text:'/terminal-setup'}),{
    route:'terminal',confirmation:{target:first,provider:'claude'},
  })
  assert.deepEqual(sent,paths.map(text=>({
    provider:'claude',thread:chats.session(first).thread_id,text,route:'text',
  })))
})

test('MIRAI-SESSION-VIEW T17 orienta abrir a TUI e preserva a entrada',async t=>{
  const {call,store,first,sent}=await nativeCommandFixture(t)
  const result=await call('chat.send',first,{text:'/terminal-setup'})
  assert.deepEqual(result,{route:'terminal',confirmation:{target:first,provider:'claude'}})
  assert.deepEqual(sent,[])
  assert.equal(store.events(0).some(e=>e.kind==='chat.message'&&e.payload.text==='/terminal-setup'),false)
  assert.equal(liveTerminalCount(store),0)
})

test('MIRAI-SESSION-VIEW T17 recusa o catálogo concluído após troca de provider',async t=>{
  const {call,first,codex,catalogues}=await nativeCommandFixture(t)
  let release!:()=>void,entered!:()=>void
  const ready=new Promise<void>(resolve=>{entered=resolve})
  catalogues.claude=async()=>{
    await new Promise<void>(resolve=>{release=resolve;entered()})
    return [{name:'review',description:'Resposta antiga',argumentHint:''}]
  }
  const stale=call('chat.commands',first)
  const rejected=assert.rejects(stale,{issue:{code:'agentNativeCommandContextChanged',args:[]}})
  await ready
  await codex()
  const current=await call('chat.commands',first)
  release()
  await rejected
  assert.equal((current.context as Data).provider,'codex')
  assert.deepEqual((current.commands as NativeCommand[]).find(c=>c.name==='review'),
    {name:'review',description:'Revisão Codex',argumentHint:'arquivo'})
})

test('MIRAI-SESSION-VIEW T17 vincula lista vazia e atualização à geração da conexão',async t=>{
  const {call,first,store,catalogues,notify}=await nativeCommandFixture(t)
  assert.equal((await call('chat.commands',first,{connect:false})).status,'loading')
  catalogues.claude=async()=>[]
  const empty=await call('chat.commands',first)
  assert.equal(empty.status,'empty')
  assert.equal(typeof (empty.context as Data).connectionId,'string')
  catalogues.claude=async()=>[{name:'review',description:'Revisão nova',argumentHint:'novo argumento'}]
  notify.claude!()
  const updated=await call('chat.commands',first)
  assert.equal(updated.status,'ready')
  assert.deepEqual(updated.context,empty.context)
  assert.deepEqual(store.events(0).findLast(e=>e.kind==='chat.commands.changed')?.payload.context,updated.context)
})

test('MIRAI-SESSION-VIEW VIEW-07 mantém visão para cinco tipos de pendência',async t=>{
  const {store,first,enter,trace,open}=await sessionViewFixture(t)
  const turn=command('test.event',{...first,turnId:randomUUID()})
  const event=command('test.event',first)
  const cases=[
    ['activeTurnBlocker',()=>store.append(turn,'turn.started',{}),()=>store.append(turn,'turn.completed',{})],
    ['agentTaskRunning',()=>store.append(event,'chat.task',{taskId:'task',state:'running'}),
      ()=>store.append(event,'chat.task',{taskId:'task',state:'completed'})],
    ['pendingApproval',()=>store.append(event,'chat.request',{requestId:'approval',kind:'approval',state:'pending'}),
      ()=>store.append(event,'chat.request',{requestId:'approval',kind:'approval',state:'answered'})],
    ['pendingQuestion',()=>store.append(event,'chat.request',{requestId:'question',kind:'question',state:'pending'}),
      ()=>store.append(event,'chat.request',{requestId:'question',kind:'question',state:'answered'})],
    ['queuedMessage',()=>enqueue(store,command('chat.queue.enqueue',first,{text:'Fila'}),'Fila',false),
      ()=>store.sql.prepare('DELETE FROM chat_queue WHERE session=?').run(first.sessionId!)],
  ] as const
  for (const [reason,arrange,cleanup] of cases) {
    arrange()
    await assert.rejects(enter(),error=>{
      assert.ok(error instanceof ApplicationError)
      assert.equal(error.issue.code,'cannotOpenAgentTerminal')
      assert.deepEqual(error.issue.reasons?.items,[{code:reason,args:[]}])
      return true
    })
    assert.equal(readSessionView(store,first.sessionId!),undefined)
    cleanup()
  }
  assert.deepEqual(trace,[])
  assert.equal(open.mock.callCount(),0)
  assert.equal(liveTerminalCount(store),0)
})

test('MIRAI-SESSION-VIEW VIEW-16 inicia um destino para a troca concorrente',{timeout:30000},async t=>{
  const {store,chats,first,call,enter,req,trace,finish,sent,prepared,control,openings}=await sessionViewFixture(t)
  store.sql.prepare('UPDATE chat_sessions SET model=?, effort=? WHERE id=?').run('modelo original','high',first.sessionId!)
  const request=req()
  const [initial,second,replayed]=await Promise.all([enter(request),enter(),enter(request)])
  assert.equal(initial.view,'terminal')
  const id=initial.terminalId!
  assert.ok(id)
  assert.equal(second.terminalId,id)
  assert.equal(replayed.terminalId,id)
  assert.deepEqual(trace,['prepare','close'])
  assert.equal(liveTerminalCount(store),1)
  const origin=readSessionView(store,first.sessionId!)
  const session=chats.session(first)
  assert.equal(origin?.threadId,session.thread_id)
  assert.deepEqual(prepared()?.args,['--resume',session.thread_id])
  assert.equal(origin?.cwd,session.cwd)
  assert.equal(origin?.profile,viewOrigin.profile)
  assert.equal(session.accessMode,'ask-for-approval')
  assert.equal(sent.length,0)
  await finish(id)

  let releaseRead!:()=>void
  const gate=new Promise<void>(resolve=>{releaseRead=resolve})
  control.read=async origin=>{
    await gate
    return {...origin,since:origin.checkpoint,checkpoint:{cursor:'resposta'},complete:true,messages:[
      {id:'prompt',role:'user',text:'Pergunta da TUI',at:10},
      {id:'answer',role:'assistant',text:'Resposta da TUI',at:20},
    ]}
  }
  const restore=command('session.viewChat',first)
  const pending=[dispatch(store,restore)]
  try {
    await t.waitFor(()=>assert.deepEqual(trace,['prepare','close','read']))
    pending.push(dispatch(store,restore),call('session.viewChat',first))
    assert.equal((await call('session.view',first)).phase,'returning')
    assert.equal(openings.length,1)
    assert.equal(store.events(0).filter(e=>e.payload.source==='terminal').length,0)
  } finally {
    releaseRead()
    await Promise.allSettled(pending)
  }
  for (const result of await Promise.all(pending)) {
    assert.equal(result.view,'chat')
    assert.equal(result.phase,'idle')
  }
  assert.deepEqual(trace,['prepare','close','read'])
  assert.equal(openings.length,2)
  assert.equal(openings[1].thread,session.thread_id)
  assert.equal(openings[1].mode,session.accessMode)
  assert.equal(openings[1].options?.model,'modelo original')
  assert.equal(openings[1].options?.effort,'high')
  assert.equal(chats.session(first).thread_id,session.thread_id)
  assert.equal(chats.session(first).conversation,first.conversationId)
  assert.equal(readSessionView(store,first.sessionId!),undefined)
  const events=store.events(0)
  assert.equal(events.filter(e=>e.kind==='session.view.changed'&&e.payload.phase==='returning').length,1)
  const imported=events.filter(e=>e.payload.source==='terminal')
  assert.deepEqual(imported.map(e=>[e.kind,e.target,e.payload.text]),[
    ['chat.message',first,'Pergunta da TUI'],['chat.item',first,'Resposta da TUI'],
  ])
  assert.equal(store.sql.prepare('SELECT COUNT(*) AS n FROM native_history_receipts WHERE session_id=?')
    .get(first.sessionId!)?.n,imported.length)
  assert.equal(sent.length,0)
})

test('MIRAI-SESSION-VIEW VIEW-15 recupera falha sem mudar o vínculo',{timeout:30000},async t=>{
  const {store,chats,first,call,enter,control,finish}=await sessionViewFixture(t)
  await chats.connect(chats.session(first))
  const original=chats.session(first).thread_id
  for(const failure of [true,'with-output'] as const){
    control.exitEarly=failure
    await assert.rejects(enter(),{issue:{code:'agentTerminalStartFailed',args:[]}})
    assert.equal(readSessionView(store,first.sessionId!),undefined)
    assert.equal(chats.session(first).thread_id,original)
    assert.equal(liveTerminalCount(store),0)
    assert.deepEqual(await call('session.view',first),{
      view:'chat',phase:'idle',provider:'claude',canOpenTerminal:true,canReturnToChat:false,
      confirmation:{target:first,provider:'claude'},issue:{code:'agentTerminalStartFailed',args:[]},
    })
  }
  control.exitEarly=false
  const opened=await enter()
  assert.equal(readSessionView(store,first.sessionId!)?.threadId,original)
  await finish(opened.terminalId!)
})

test('MIRAI-SESSION-VIEW T7 recusa confirmação ausente e origem divergente',async t=>{
  const {store,chats,first,enter,control,trace}=await sessionViewFixture(t)
  await assert.rejects(enter(command('session.viewTerminal',first)),{issue:{code:'agentTerminalPolicyConfirmation',args:[]}})
  assert.equal(trace.length,0)
  control.problem=appError('providerUnavailable','claude')
  await assert.rejects(enter(),{issue:{code:'providerUnavailable',args:['claude']}})
  control.problem=undefined
  const session=chats.session(first)
  for (const bad of [{profile:''},{threadId:'different'},{cwd:'different'}]) {
    control.plan={origin:{...viewOrigin,cwd:session.cwd,threadId:session.thread_id!,...bad}}
    await assert.rejects(enter(),{issue:{code:'agentTerminalOriginUnavailable',args:[]}})
    assert.equal(chats.session(first).thread_id,session.thread_id)
    assert.equal(readSessionView(store,first.sessionId!),undefined)
  }
  assert.equal(liveTerminalCount(store),0)
  assert.ok(!trace.includes('close'))
})

test('MIRAI-SESSION-VIEW ERR-01 explica indisponibilidade de agente e perfil',{timeout:30000},async t=>{
  const openClaude=Claude.prototype.open,sendClaude=Claude.prototype.send
  const environment:NodeJS.ProcessEnv={...process.env}
  const providers=providerRegistry()
  providers.checkInstallation=(id,cwd)=>resolveAgentProgram(id,cwd,environment)
  providers.claude=(cwd,emit,permissions)=>{
    const app=new Claude(cwd,emit,permissions,async path=>{
      const program=await resolveAgentProgram('claude',path,environment)
      return {...program,prefix:[resolve('apps/service/test/fixtures/claude-cli.mjs'),'installed']}
    })
    return Object.assign(app,{open:openClaude.bind(app),send:sendClaude.bind(app)})
  }
  const {store,chats,dir,first,scope,call}=await fixture(t,{providers})
  const binary=join(dir,process.platform==='win32'?'claude.exe':'claude')
  const profile=join(dir,'claude-profile')
  fs.copyFileSync(process.execPath,binary)
  if(process.platform!=='win32')chmodSync(binary,0o755)
  Object.assign(environment,{MIRAI_CLAUDE_PATH:binary,CLAUDE_CONFIG_DIR:profile,MIRAI_TEST_AGENT_TRACE:join(dir,'claude-trace.jsonl')})

  const text='Preserve esta mensagem da conversa'
  await call('chat.send',first,{text})
  await t.waitFor(()=>assert.ok(store.events(0).some(event=>event.kind==='turn.completed'&&event.payload.status==='completed')))
  const thread=chats.session(first).thread_id!
  const agent=await chats.connectedProvider(first.sessionId!)
  assert.ok(agent?.prepareTerminal)
  const {origin,args}=await agent.prepareTerminal({threadId:thread,title:'Atividade'})
  assert.deepEqual(args,['--resume',thread])
  assert.equal(origin.profile,profile)
  assert.ok(origin.checkpoint?.id)
  const {confirmation}=await call('session.view',first)
  const confirm={confirmedPolicy:true,confirmation}
  const tabs=await call('tabs.read',scope)
  const history=store.events(0).filter(event=>event.kind==='chat.message'||event.kind==='chat.item')
  assert.ok(history.some(event=>event.payload.text===text))
  const verifyPreserved=async()=>{
    assert.equal(chats.session(first).thread_id,thread)
    assert.equal(chats.session(first).conversation,first.conversationId)
    const native=store.sql.prepare('SELECT session_id,thread_id FROM native_conversations WHERE conversation=? AND provider=?')
      .get(first.conversationId!,'claude')
    assert.equal(native?.session_id,first.sessionId)
    assert.equal(native?.thread_id,thread)
    assert.deepEqual(store.events(0).filter(event=>event.kind==='chat.message'||event.kind==='chat.item'),history)
    assert.deepEqual(await call('tabs.read',scope),tabs)
    assert.equal(readSessionView(store,first.sessionId!),undefined)
    assert.equal(liveTerminalCount(store),0)
  }

  fs.renameSync(profile,profile+'-offline')
  const profileIssue={code:'agentTerminalProfileUnavailable',args:[]}
  await assert.rejects(call('session.viewTerminal',first,confirm),{issue:profileIssue})
  assert.deepEqual((await call('session.view',first)).issue,profileIssue)
  await verifyPreserved()
  fs.renameSync(profile+'-offline',profile)
  assert.deepEqual((await agent.prepareTerminal({threadId:thread,title:'Atividade'})).origin,origin)

  await chats.disconnectSession(first.sessionId!)
  fs.renameSync(binary,binary+'-offline')
  const binaryIssue={code:'agentUnavailableDetail',args:['Claude Code',binary]}
  const unavailable=await call('session.view',first)
  assert.equal(unavailable.canOpenTerminal,false)
  assert.deepEqual(unavailable.issue,binaryIssue)
  await assert.rejects(call('session.viewTerminal',first,confirm),{issue:binaryIssue})
  await verifyPreserved()
  fs.renameSync(binary+'-offline',binary)
  assert.equal((await call('session.view',first)).canOpenTerminal,true)
  const reconnected=await chats.connect(chats.session(first),{strictResume:true})
  assert.deepEqual((await reconnected.prepareTerminal!({threadId:thread,title:'Atividade'})).origin,origin)
})

test('MIRAI-SESSION-VIEW T7 conserva bloqueio se a saída da origem é incerta', async t=>{
  const {store,first,enter,control,call,trace}=await sessionViewFixture(t)
  control.closing=Promise.reject(appError('agentExitUnconfirmed'))
  void control.closing.catch(()=>{})
  await assert.rejects(enter(),{issue:{code:'agentExitUnconfirmed',args:[]}})
  assert.equal(readSessionView(store,first.sessionId!)?.phase,'opening')
  assert.equal(liveTerminalCount(store),0)
  assert.deepEqual(trace,['prepare','close'])
  await assert.rejects(call('chat.send',first,{text:'Ainda sem posse'}),{issue:{code:'operationInProgress',args:[]}})
})

test('MIRAI-SESSION-VIEW T8 requer saída da CLI e restaura a política do chat',{timeout:30000},async t=>{
  const {store,chats,first,enter,finish,trace,openings,call,sent}=await sessionViewFixture(t)
  store.sql.prepare('UPDATE chat_sessions SET model=?, effort=? WHERE id=?').run('model-before','high',first.sessionId!)
  const id=(await enter()).terminalId!
  const thread=chats.session(first).thread_id
  const request=command('session.viewChat',first)
  await assert.rejects(chats.restoreSessionChat(request),{issue:{code:'agentTerminalHasControl',args:[]}})
  assert.equal(readSessionView(store,first.sessionId!)?.terminalId,id)
  assert.deepEqual(trace,['prepare','close'])
  await finish(id)
  assert.equal((await chats.restoreSessionChat(request)).view,'chat')
  assert.equal(readSessionView(store,first.sessionId!),undefined)
  assert.equal(openings.at(-1)?.thread,thread)
  assert.equal(openings.at(-1)?.mode,'ask-for-approval')
  assert.equal(openings.at(-1)?.options?.model,'model-before')
  assert.equal(openings.at(-1)?.options?.effort,'high')
  await assert.rejects(call('terminal.write',first,{id,input:'x'}),{issue:{code:'terminalUnavailableForThisTarget',args:[]}})
  await call('chat.send',first,{text:'Primeiro turno de volta'})
  await t.waitFor(()=>assert.deepEqual(sent,[{thread,text:'Primeiro turno de volta'}]))
})

test('MIRAI-SESSION-VIEW T8 retoma após reabrir o perfil com saída registrada',{timeout:30000},async t=>{
  const {store,db,first,enter,finish,providers}=await sessionViewFixture(t)
  const id=(await enter()).terminalId!
  await finish(id)
  const reloaded=new Store(db,env.environmentId)
  const restarted=chatsFor(reloaded,providers)
  try {
    assert.equal(managedTerminalStatus(reloaded,first,id),undefined)
    assert.equal(readSessionView(reloaded,first.sessionId!)?.generation,readSessionView(store,first.sessionId!)?.generation)
    assert.equal((await restarted.restoreSessionChat(command('session.viewChat',first))).view,'chat')
    assert.equal(readSessionView(store,first.sessionId!),undefined)
  } finally { await restarted.close(); reloaded.close() }
})

test('MIRAI-SESSION-VIEW T8 mantém histórico local e tenta de novo após leitura parcial',{timeout:30000},async t=>{
  const {store,chats,first,enter,finish,control,call,sent}=await sessionViewFixture(t)
  const before=store.append(command('test.old',first),'chat.message',{role:'user',text:'Histórico local'})
  const id=(await enter()).terminalId!
  await finish(id)
  const page=(origin:SessionViewOrigin,complete:boolean):NativeViewHistory=>({...origin,since:origin.checkpoint,
    checkpoint:{cursor:'response'},complete,messages:[{id:'response',role:'assistant',text:'Resposta nativa',at:10}]})
  control.read=async origin=>page(origin,false)
  const request=command('session.viewChat',first)
  await assert.rejects(chats.restoreSessionChat(request),{issue:{code:'nativeHistoryUnverified',args:[]}})
  await assert.rejects(call('chat.send',first,{text:'Aguarde histórico'}),{issue:{code:'operationInProgress',args:[]}})
  assert.equal(readSessionView(store,first.sessionId!)?.phase,'returning')
  assert.deepEqual(store.events(0).find(e=>e.sequence===before.sequence),before)
  assert.equal(store.events(0).filter(e=>e.payload.source==='terminal').length,0)
  control.read=async origin=>page(origin,true)
  assert.equal((await chats.restoreSessionChat(request)).phase,'idle')
  assert.equal((await chats.restoreSessionChat(request)).phase,'idle')
  assert.deepEqual(store.events(0).filter(e=>e.payload.source==='terminal').map(e=>e.payload.text),['Resposta nativa'])
  assert.equal(sent.length,0)
})

test('MIRAI-SESSION-VIEW HIST-03 mantém vínculo quando TUI abre outra conversa',{timeout:30000},async t=>{
  const {store,chats,first,enter,finish,control}=await sessionViewFixture(t)
  const id=(await enter()).terminalId!
  const initial=chats.session(first).thread_id
  await finish(id)
  const request=command('session.viewChat',first)
  let activeNativeThread='another-thread'
  const windows=new Map([
    ['another-thread',[{id:'other',role:'assistant' as const,text:'Não importa da outra conversa',at:10}]],
    [initial!,[{id:'original',role:'assistant' as const,text:'Mostra da conversa original',at:10}]],
  ])
  control.read=async origin=>{
    assert.equal(activeNativeThread,'another-thread')
    const messages=windows.get(origin.threadId)!
    activeNativeThread=origin.threadId
    return {...origin,since:origin.checkpoint,complete:true,messages}
  }
  assert.equal((await chats.restoreSessionChat(request)).view,'chat')
  assert.equal(chats.session(first).thread_id,initial)
  assert.deepEqual(store.events(0).filter(e=>e.payload.source==='terminal').map(e=>e.payload.text),['Mostra da conversa original'])
})

test('MIRAI-SESSION-VIEW T8 preserva o histórico se a conversa nativa sumir',{timeout:30000},async t=>{
  const {store,chats,first,enter,finish,control}=await sessionViewFixture(t)
  const original=store.append(command('test.old',first),'chat.message',{role:'user',text:'Histórico original'})
  const id=(await enter()).terminalId!
  const thread=chats.session(first).thread_id
  await finish(id)
  control.read=async()=>{throw appError('agentTerminalOriginUnavailable')}
  const request=command('session.viewChat',first)
  await assert.rejects(chats.restoreSessionChat(request),{issue:{code:'agentTerminalOriginUnavailable',args:[]}})
  control.read=undefined
  control.returnedThread='replacement-thread'
  await assert.rejects(chats.restoreSessionChat(request),{issue:{code:'agentTerminalOriginUnavailable',args:[]}})
  assert.equal(chats.session(first).thread_id,thread)
  assert.deepEqual(store.events(0).find(e=>e.sequence===original.sequence),original)
  assert.equal(readSessionView(store,first.sessionId!)?.phase,'returning')
})

test('MIRAI-SESSION-VIEW T9 vincula a confirmação do desktop ao alvo e ao agente',async t=>{
  const {store,first,create,call,trace}=await sessionViewFixture(t)
  const peer=await create()
  const status=await call('session.view',first)
  assert.deepEqual(status.confirmation,{target:first,provider:'claude'})
  const confirmed={confirmedPolicy:true,confirmation:status.confirmation}
  for (const invalid of [peer,{...first,conversationId:'old-conversation'},{...first,workspaceId:'another-workspace'}])
    await assert.rejects(call('session.viewTerminal',invalid,confirmed),{issue:{code:'invalidConversationTarget',args:[]}})
  await assert.rejects(call('session.viewTerminal',{...first,environmentId:'other'},confirmed),
    {issue:{code:'targetBelongsToAnotherEnvironment',args:[]}})
  await assert.rejects(call('session.viewTerminal',first,{confirmedPolicy:true,confirmation:{target:first,provider:'codex'}}),
    {issue:{code:'agentTerminalPolicyConfirmation',args:[]}})
  await assert.rejects(call('session.viewTerminal',first,{confirmation:status.confirmation}),
    {issue:{code:'agentTerminalPolicyConfirmation',args:[]}})
  assert.equal(trace.length,0)
  assert.equal(liveTerminalCount(store),0)
})

test('MIRAI-SESSION-VIEW T9 publica abertura, saída e volta da mesma sessão',{timeout:30000},async t=>{
  const {store,first,control,call,finish}=await sessionViewFixture(t)
  let release!:()=>void
  control.closing=new Promise<void>(resolve=>{release=resolve})
  const confirmation=(await call('session.view',first)).confirmation
  const opening=call('session.viewTerminal',first,{confirmedPolicy:true,confirmation})
  try {
    await t.waitFor(async()=>assert.equal((await call('session.view',first)).phase,'opening'))
    const phase=store.events(0).findLast(e=>e.kind==='session.view.changed')
    assert.deepEqual(phase?.target,first)
    assert.equal(phase?.payload.phase,'opening')
  } finally { release() }
  const terminal=await opening
  assert.equal(terminal.phase,'terminal')
  const repeated=command('session.viewTerminal',first,{confirmedPolicy:true,confirmation})
  assert.equal((await dispatch(store,repeated)).terminalId,terminal.terminalId)
  assert.equal((await call('session.view',first)).terminalId,terminal.terminalId)
  await assert.rejects(call('session.viewChat',first),{issue:{code:'agentTerminalHasControl',args:[]}})
  assert.deepEqual((await call('session.view',first)).issue,{code:'agentTerminalHasControl',args:[]})
  await finish(String(terminal.terminalId))
  assert.equal((await call('session.view',first)).canReturnToChat,true)
  const chat=await call('session.viewChat',first)
  assert.equal(chat.view,'chat')
  assert.equal(chat.phase,'idle')
  assert.equal((await dispatch(store,repeated)).phase,'idle')
  assert.deepEqual(store.events(0).filter(e=>e.kind==='session.view.changed').map(e=>e.payload.phase),
    ['opening','opening','terminal','terminal','terminal','returning','idle'])
})

test('MIRAI-SESSION-VIEW T7 fecha o adaptador se a aplicação da política nativa falhar',{timeout:30000},async t=>{
  const {store,chats,first,control,call,enter,trace,sent,openings}=await sessionViewFixture(t)
  let attempted=false
  control.plan={applyNativePolicy:async()=>{
    assert.equal(readSessionView(store,first.sessionId!)?.phase,'opening')
    assert.equal(liveTerminalCount(store),0)
    trace.push('native-policy')
    attempted=true
    throw appError('agentTerminalStartFailed')
  }}
  await assert.rejects(enter(),{issue:{code:'agentTerminalStartFailed',args:[]}})
  assert.equal(attempted,true)
  assert.deepEqual(trace,['prepare','native-policy','close'])
  assert.equal(readSessionView(store,first.sessionId!),undefined)
  assert.equal(liveTerminalCount(store),0)
  const original=chats.session(first).thread_id
  assert.ok(original)
  await call('chat.send',first,{text:'Após falha de política'})
  assert.deepEqual(openings.map(({thread,mode})=>({thread,mode})),[
    {thread:undefined,mode:'ask-for-approval'},{thread:original,mode:'ask-for-approval'},
  ])
  assert.deepEqual(sent,[{thread:original,text:'Após falha de política'}])
})

test('MIRAI-SESSION-VIEW T19 negocia a abertura antes de liberar a digitação',{timeout:30000},async t=>{
  const {first,control,call,enter,finish}=await sessionViewFixture(t)
  control.queryTerminal=true
  const opening=enter()
  void opening.catch(()=>{})
  let id:unknown
  await t.waitFor(async()=>{
    const status=await call('session.view',first)
    assert.equal(status.phase,'opening')
    assert.equal(status.view,'chat')
    assert.equal(status.canReturnToChat,false)
    id=status.terminalId
    assert.equal(typeof id,'string')
    assert.ok(String((await call('terminal.read',first,{id})).output).includes('\x1b[6n'))
  },{timeout:6000})
  const reader=randomUUID()
  assert.equal((await call('terminal.read',first,{id,reader})).answerStartupQueries,true)
  assert.equal((await call('terminal.read',first,{id,reader:'outro'})).answerStartupQueries,undefined)
  await assert.rejects(call('terminal.write',first,{id,reader,input:'pergunta\r'}),{issue:{code:'operationInProgress',args:[]}})
  await assert.rejects(call('terminal.write',first,{id,reader:'outro',input:'\x1b[1;1R'}),{issue:{code:'operationInProgress',args:[]}})
  await assert.rejects(call('terminal.write',first,{id,reader,input:'\x1b[1I'}),{issue:{code:'operationInProgress',args:[]}})
  await assert.rejects(call('terminal.write',first,{id,reader,input:'\x1b[i'}),{issue:{code:'operationInProgress',args:[]}})
  await call('terminal.write',first,{id,reader,input:'\x1b[O'})
  await new Promise(resolve=>setTimeout(resolve,7000))
  assert.equal((await call('session.view',first)).phase,'opening')
  await call('terminal.write',first,{id,reader,input:'\x1b[I\x1b[1;1R'})
  assert.equal((await opening).phase,'terminal')
  await finish(String(id))
  assert.equal((await call('session.viewChat',first)).view,'chat')
})

test('MIRAI-SESSION-VIEW T9 apresenta indisponibilidade e permite nova tentativa',{timeout:30000},async t=>{
  const {first,control,providers,call,finish}=await sessionViewFixture(t)
  providers.terminalProviders=[]
  assert.deepEqual((await call('session.view',first)).issue,{code:'agentTerminalUnavailable',args:[]})
  providers.terminalProviders=['claude']
  providers.checkInstallation=async()=>{throw appError('agentUnavailableDetail','Claude Code','fixture')}
  const missing=await call('session.view',first)
  assert.equal(missing.canOpenTerminal,false)
  assert.deepEqual(missing.issue,{code:'agentUnavailableDetail',args:['Claude Code','fixture']})
  providers.checkInstallation=undefined
  const confirmation=(await call('session.view',first)).confirmation
  const confirmed={confirmedPolicy:true,confirmation}
  control.problem=appError('agentTerminalOriginUnavailable')
  await assert.rejects(call('session.viewTerminal',first,confirmed),{issue:{code:'agentTerminalOriginUnavailable',args:[]}})
  const failed=await call('session.view',first)
  assert.equal(failed.view,'chat')
  assert.deepEqual(failed.issue,{code:'agentTerminalOriginUnavailable',args:[]})
  assert.equal(failed.canOpenTerminal,true)
  control.problem=undefined
  const opened=await call('session.viewTerminal',first,confirmed)
  await finish(String(opened.terminalId))
  assert.equal((await call('session.view',first)).issue,undefined)
})

const unavailableSelection=(error:unknown)=>{
  assert.ok(error instanceof ApplicationError)
  assert.deepEqual(error.issue,{code:'projectBranchUnavailable',args:['Em revisão','revisao']})
  return true
}

test('Criar atividade revalida a branch removida e permite repetir após restaurá-la',async t=>{
  const {store,call,selection,restore}=await repositoriesForSelection(t)
  const title='Criação com revisão',before=await call('workspace.list',env),catalog=await call('catalog.list',env)
  const {path}=await call('workspace.preview',env,{title})
  const create=command('workspace.create',env,{title,selection})
  await assert.rejects(dispatch(store,create),unavailableSelection)
  assert.deepEqual(await call('workspace.list',env),before)
  assert.deepEqual(await call('catalog.list',env),catalog)
  assert.equal(fs.existsSync(String(path)),false)
  assert.equal(store.events(0).some(event=>event.operationId===create.operationId),false)
  restore()
  const result=await dispatch(store,create)
  await t.waitFor(async()=>{
    const {projects}=await call('workspace.projects',result.target as Target)
    assert.deepEqual((projects as Data[]).map(project=>[project.projectId,project.reference,project.state]),
      selection.map(entry=>[entry.projectId,entry.reference,'Pronta']))
  },{timeout:8000})
})

test('Incluir projetos recusa todo o lote se uma branch saiu do catálogo',async t=>{
  const {store,call,scope,selection}=await repositoriesForSelection(t)
  const catalog=await call('catalog.list',env)
  const original=await call('workspace.projects',scope)
  const add=command('workspace.addProjects',scope,{selection})
  await assert.rejects(dispatch(store,add),unavailableSelection)
  assert.deepEqual(await call('workspace.projects',scope),original)
  assert.deepEqual(await call('catalog.list',env),catalog)
  assert.equal(store.events(0).some(event=>event.operationId===add.operationId),false)
})

test('PACK-098 Layout anterior migra para uma coluna',async t=>{
  const {call,db,store,scope,first}=await fixture(t)
  const tabs:WorkspaceTab[]=[{kind:'file',path:'segundo.md',target:scope},{kind:'session',target:first},{kind:'file',path:'primeiro.md',target:scope}]
  const selected=tabKey(tabs[1])
  store.sql.exec(`DROP TABLE workspace_tabs;
    CREATE TABLE workspace_tabs (
      workspace_id TEXT PRIMARY KEY REFERENCES workspaces ON DELETE CASCADE,
      revision INTEGER NOT NULL, tabs TEXT NOT NULL, selected TEXT)`)
  store.sql.prepare('INSERT INTO workspace_tabs VALUES(?,?,?,?)').run(scope.workspaceId!,8,JSON.stringify(tabs),selected)
  const layout={groups:[{id:'primary',keys:tabs.map(tabKey),selected}],focus:'primary',ratio:.5}
  const reopened=new Store(db,env.environmentId)
  try {
    assert.deepEqual(await dispatch(reopened,command('tabs.read',scope)),{revision:8,tabs,selected,layout})
    const empty=await call('tabs.save',scope,{revision:8,tabs:[],selected:null})
    assert.deepEqual(empty,{revision:9,tabs:[],selected:null,layout:{...layout,groups:[{id:'primary',keys:[],selected:null}]}})
  } finally {reopened.close()}
})

test('PACK serviço valida partição e revisão e retira sessão encerrada do grupo certo',async t=>{
  const {call,scope,first,create}=await fixture(t)
  const tabs:WorkspaceTab[]=[
    {kind:'session',target:first},
    {kind:'file',path:'origem.md',target:scope},
    {kind:'session',target:await create()},
    {kind:'file',path:'outra.md',target:scope},
  ]
  const [one,two,three,four]=tabs.map(tabKey)
  const left={id:'primary',keys:[one,two],selected:one}
  const right={id:'secondary',keys:[three,four],selected:four}
  const layout={groups:[left,right],focus:'secondary',ratio:.65}
  for(const invalid of [
    {...layout,groups:[left,right,{id:'third',keys:[],selected:null}]},
    {...layout,groups:[left,{...right,keys:[one,three,four]}]},
    {...layout,groups:[left,{...right,keys:[four]}]},
    {...layout,groups:[{...left,selected:three},right]},
    {...layout,focus:'third'},
    {...layout,ratio:1},
  ]) await assert.rejects(call('tabs.save',scope,{revision:0,tabs,selected:four,layout:invalid}),/Seleção de abas inválida/)
  await assert.rejects(call('tabs.save',scope,{revision:0,tabs,selected:one,layout}),/Seleção de abas inválida/)
  const saved=await call('tabs.save',scope,{revision:0,tabs,selected:four,layout})
  const migrated={...layout,split:{axis:'columns',first:'primary',second:'secondary'}}
  assert.deepEqual(saved,{revision:1,tabs,selected:four,layout:migrated})
  await call('session.end',first)
  const remaining={...migrated,groups:[{...left,keys:[two],selected:two},right]}
  assert.deepEqual(await call('tabs.read',scope),{revision:2,tabs:tabs.slice(1),selected:four,layout:remaining})
  await assert.rejects(call('tabs.save',scope,saved),/revisão das abas mudou/)
  await assert.rejects(call('tabs.save',scope,{...saved,revision:2}),/indisponível/)
  assert.deepEqual(await call('tabs.read',scope),{revision:2,tabs:tabs.slice(1),selected:four,layout:remaining})
})

test('Abas persistem uma grade 2x2 e promovem a metade vizinha ao esvaziar um grupo',async t=>{
  const {call,scope,first}=await fixture(t)
  const tabs:WorkspaceTab[]=[{kind:'session',target:first}, ...['b','c','d','e'].map(path=>({kind:'file' as const,target:scope,path}))]
  const [a,b,c,d,e]=tabs.map(tabKey)
  const initial={tabs,selected:a,revision:0}
  const rows=splitTab(initial,e,'bottom')
  assert.equal(layoutFor(rows).split?.axis,'rows')
  assert.equal(splitTab(rows,b,'top'),rows)
  const upper=splitTab(rows,d,'right')
  const shared=moveTab(upper,c,'secondary')
  const grid=splitTab(shared,e,'left')
  assert.deepEqual(layoutFor(grid).groups.map(group=>group.keys),[[a,b],[d],[e],[c]])
  assert.equal(splitTab(grid,b,'right'),grid)
  assert.equal(validTabLayout(grid.tabs,{...grid.layout,split:{axis:'rows',first:{axis:'rows',first:'primary',second:'tertiary'},second:'secondary'}}),false)
  const saved=await call('tabs.save',scope,grid)
  assert.deepEqual(await call('tabs.read',scope),saved)
  await call('session.end',first)
  const three=removeTab({...grid,revision:2},d)
  assert.deepEqual(layoutFor(three).groups.map(group=>group.keys),[[a,b],[e],[c]])
  assert.equal(validTabLayout(three.tabs,layoutFor(three)),true)
  const promoted=removeTab(removeTab(three,a),b)
  assert.equal(layoutFor(promoted).split?.axis,'columns')
  assert.deepEqual(layoutFor(promoted).groups.map(group=>group.keys),[[e],[c]])
  assert.deepEqual((await call('tabs.read',scope)).tabs,grid.tabs.filter(tab=>tabKey(tab)!==a))
})

test('Menções com nomes iguais preservam IDs ao encurtar e expandir o rascunho',()=>{
  const mentions:Mentions=new Map()
  const names=[resourceMention('terminal','abc','Revisão de código'),resourceMention('session','def','Revisão de código')]
  const full=names.join(' ')
  const short=shorten(full,mentions)
  assert.equal(short,'@"Revisão de código" @"Revisão de código (2)"')
  assert.equal(expand(short,mentions),full)
})

test('Saída de terminal limita bytes, remove ANSI e preserva cursores Unicode',()=>{
  const raw='\x1b[32mOlá 🙂\x1b[0m'
  assert.equal(terminalOutput(raw,raw.length,0,64).output,'Olá 🙂')
  assert.deepEqual(terminalOutput('🙂fim',30,23,5),{output:'🙂f',start:25,next:28,end:30,truncated:true,untrusted:true})
  assert.deepEqual(terminalOutput('🙂fim',30,undefined,5),{output:'fim',start:27,next:30,end:30,truncated:true,untrusted:true})
})

test('PACK-058 Cliente removido não provoca troca silenciosa',async t=>{
  const other=t.mock.fn(()=>{throw Error('selected another client')})
  const providers=fixtureProviders()
  providers.codex=other
  const paths:NodeJS.ProcessEnv={MIRAI_CODEX_PATH:process.execPath}
  const {call,chats,first,store,dir,sent}=await fixture(t,{providers:{
    ...providers,checkInstallation:(id,cwd)=>resolveAgentProgram(id,cwd,paths),
  }})
  const binary=join(dir,process.platform==='win32'?'claude.exe':'claude')
  writeFileSync(binary,'fixture',{mode:0o700})
  paths.MIRAI_CLAUDE_PATH=binary
  await call('chat.send',first,{text:'histórico preservado'})
  const thread=chats.session(first).thread_id
  rmSync(binary)
  const action=command('chat.send',first,{text:'texto que o compositor retém'})
  await assert.rejects(dispatch(store,action),/Claude Code/)
  assert.equal(store.receipt(action),undefined)
  assert.equal(chats.session(first).provider,'claude')
  assert.equal(chats.session(first).thread_id,thread)
  assert.deepEqual(sent.map(item=>item.text),['histórico preservado'])
  assert.equal(other.mock.callCount(),0)
  writeFileSync(binary,'fixture',{mode:0o700})
  await dispatch(store,action)
  assert.deepEqual(sent.map(item=>item.text),['histórico preservado','texto que o compositor retém'])
})

test('PACK Cliente indisponível mantém a fila e a sessão',async t=>{
  const paths:NodeJS.ProcessEnv={}
  const {call,first,store,dir,chats}=await fixture(t,{providers:{
    ...fixtureProviders(),checkInstallation:(id,cwd)=>resolveAgentProgram(id,cwd,paths),
  }})
  paths.MIRAI_CLAUDE_PATH=join(dir,'absent')
  const waiting=command('chat.send',first)
  enqueue(store,waiting,'texto em espera',false,[])
  await assert.rejects(call('chat.queue.sendNow',first,{id:waiting.operationId}),/Claude Code/)
  assert.equal(queued(store,first)[0]?.text,'texto em espera')
  assert.deepEqual(chats.session(first).thread_id,null)
  assert.ok(!store.events(0).some(event=>event.kind==='chat.message'))
})

test('atualização conta turnos por sessão inclusive na atividade oculta',async t=>{
  const {store,call,first}=await fixture(t)
  const other=(await call('workspace.create',env,{title:'Outra',selection:[]})).target as Target
  const hidden=((await call('tabs.read',other)).tabs as WorkspaceTab[])[0].target
  await call('navigation.select',first)
  const a=command('provider.event',{...first,turnId:'1'})
  const b=command('provider.event',{...hidden,turnId:'1'})
  const c=command('provider.event',{...hidden,turnId:'2'})
  for(const turn of [a,b,c])store.append(turn,'turn.started',{})
  assert.deepEqual(updateBlockers(store),{turns:3,terminals:0})
  for(const [i,turn] of [a,c,b].entries()){
    store.append(turn,'turn.completed',{status:'interrupted'})
    assert.deepEqual(updateBlockers(store),{turns:2-i,terminals:0})
  }
})

test('atualização aguarda a saída real dos terminais de duas atividades',async t=>{
  const {store,call,scope,first}=await fixture(t)
  const other=(await call('workspace.create',env,{title:'Outra',selection:[]})).target as Target
  const turn=command('provider.event',{...first,turnId:'active'})
  store.append(turn,'turn.started',{})
  const a=await call('terminal.create',scope),b=await call('terminal.create',other)
  assert.deepEqual(updateBlockers(store),{turns:1,terminals:2})
  await call('terminal.close',other,{id:b.id})
  for(let i=0;i<500 && updateBlockers(store).terminals===2;i++)await new Promise(resolve=>setTimeout(resolve,10))
  assert.deepEqual(updateBlockers(store),{turns:1,terminals:1})
  store.append(turn,'turn.completed',{})
  assert.deepEqual(updateBlockers(store),{turns:0,terminals:1})
  await call('terminal.write',scope,{id:a.id,input:'exit\r'})
  for(let i=0;i<500 && updateBlockers(store).terminals;i++)await new Promise(resolve=>setTimeout(resolve,10))
  assert.deepEqual(updateBlockers(store),{turns:0,terminals:0})
  assert.equal((await call('terminal.read',scope,{id:a.id})).exitCode,0)
})

async function updateService(t:TestContext) {
  const dir=mkdtempSync(join(tmpdir(),'mirai-update-service-'))
  const old=process.env.MIRAI_WORKSPACE_ROOT
  process.env.MIRAI_WORKSPACE_ROOT=join(dir,'workspaces')
  const stop=await serve(env.environmentId,dir,fixtureProviders())
  assert.ok(stop)
  t.after(async()=>{
    await stop()
    if(old===undefined)delete process.env.MIRAI_WORKSPACE_ROOT;else process.env.MIRAI_WORKSPACE_ROOT=old
    await rm(dir,{recursive:true,force:true,maxRetries:8,retryDelay:100})
  })
  async function connect(){
    const socket=await discover(dir)
    assert.ok(socket)
    const client=new LineClient(socket,socket)
    const call=(action:string,payload:Data={},target:Target=env)=>client.request(command(action,target,payload))
    return {client,call}
  }
  return {dir,connect,...await connect()}
}

test('SAFE-05 segundo cliente, nova tarefa ou parada recusada impedem o instalador',async t=>{
  const {call,connect}=await updateService(t)
  const scope=(await call('workspace.create',{title:'Atividade',selection:[]})).target as Target
  const other=await connect()
  await other.call('system.info')
  assert.deepEqual(await call('updates.status'),{turns:0,terminals:0,otherClient:true})
  await assert.rejects(call('updates.reserve'))
  other.client.close()
  await t.waitFor(async()=>assert.equal((await call('updates.status')).otherClient,false))
  const {id}=await call('terminal.create',{},scope)
  assert.deepEqual(await call('updates.status'),{turns:0,terminals:1,otherClient:false})
  await assert.rejects(call('updates.reserve'))
  await call('terminal.close',{id},scope)
  await t.waitFor(async()=>assert.equal((await call('updates.status')).terminals,0),process.platform==='win32'?{timeout:12000}:undefined)
  const {reservation}=await call('updates.reserve')
  const late=await connect()
  await late.call('updates.status')
  await assert.rejects(late.call('updates.commit',{reservation}))
  await assert.rejects(late.call('updates.cancel',{reservation}))
  await assert.rejects(call('updates.commit',{reservation}))
  assert.equal((await call('system.info')).pid,process.pid)
})

test('reserva impede alterações e apenas o token correto libera a admissão',async t=>{
  const {call}=await updateService(t)
  await assert.rejects(call('updates.reserve',{},{environmentId:'alien'}))
  const {reservation,pid}=await call('updates.reserve')
  assert.equal(pid,process.pid)
  assert.match(String(reservation),/^[0-9a-f-]{36}$/)
  await assert.rejects(call('updates.reserve'))
  await assert.rejects(call('updates.cancel',{reservation:'outro'}))
  await assert.rejects(call('updates.commit',{reservation:'outro'}))
  await assert.rejects(call('workspace.create',{title:'Bloqueada',selection:[]}))
  assert.deepEqual(await call('updates.cancel',{reservation}),{cancelled:true})
  await assert.rejects(call('updates.commit',{reservation}))
  const created=await call('workspace.create',{title:'Liberada',selection:[]})
  assert.ok((created.target as Target).workspaceId)
})

test('expiração libera o serviço e impede a confirmação tardia',async t=>{
  const {call}=await updateService(t)
  t.mock.timers.enable({apis:['setTimeout','Date'],now:Date.now()})
  const {reservation}=await call('updates.reserve')
  t.mock.timers.tick(60_001)
  await assert.rejects(call('updates.commit',{reservation}))
  assert.equal((await call('system.info')).pid,process.pid)
  assert.notEqual((await call('updates.reserve')).reservation,reservation)
})

test('perda do socket cancela a reserva e outra conexão precisa de uma nova',async t=>{
  const {client,call,connect}=await updateService(t)
  const {reservation}=await call('updates.reserve')
  client.close()
  const next=await connect()
  await t.waitFor(async()=>assert.equal((await next.call('updates.status')).otherClient,false))
  await assert.rejects(next.call('updates.commit',{reservation}))
  assert.notEqual((await next.call('updates.reserve')).reservation,reservation)
})

test('confirmar encerra o serviço local e mantém o banco legível',async t=>{
  const {dir,client,call}=await updateService(t)
  const {reservation}=await call('updates.reserve')
  assert.deepEqual(await call('updates.commit',{reservation}),{stopping:true,pid:process.pid})
  await t.waitFor(()=>assert.equal(client.disconnected,true))
  assert.equal(await discover(dir),undefined)
  const db=new Store(join(dir,'mirai.sqlite'),env.environmentId)
  try {assert.equal(db.sql.prepare('PRAGMA integrity_check').get()?.integrity_check,'ok')}
  finally {db.close()}
})

test('conclusão durante a reserva conserva a fila e o cancelamento despacha uma vez',async t=>{
  const {store,chats,sent,first}=await fixture(t)
  const app=await chats.connect(chats.session(first))
  assert.ok(app instanceof Claude)
  const threadId=chats.session(first).thread_id!
  enqueue(store,command('chat.send',first),'Próxima',false)
  chats.reserveUpdate()
  app['emit']({kind:'completed',threadId,turnId:'anterior',status:'completed',durationMs:2,at:Date.now()})
  await new Promise(resolve=>setImmediate(resolve))
  assert.deepEqual(queued(store,first).map(item=>item.text),['Próxima'])
  assert.equal(sent.length,0)
  chats.cancelUpdate()
  await t.waitFor(()=>assert.deepEqual(sent,[{thread:threadId,text:'Próxima'}]))
  assert.deepEqual(queued(store,first),[])
})

test('a reserva de atualização impede envio direto e entre sessões',async t=>{
  const {chats,tool,sent,first,create,store}=await fixture(t)
  const other=await create()
  chats.reserveUpdate()
  await assert.rejects(chats.send(command('chat.send',first,{text:'Mensagem'})))
  const args={id:other.sessionId,text:'Mensagem entre sessões',operationId:'guard'}
  await assert.rejects(tool(first,'mirai_send_message',args))
  assert.deepEqual(queued(store,other),[])
  assert.equal(sent.length,0)
  chats.cancelUpdate()
  await tool(first,'mirai_send_message',args)
  await t.waitFor(()=>assert.equal(sent.length,1))
  assert.match(sent[0].text,/Mensagem entre sessões/)
})

test('a reserva recusa o envio em trânsito mesmo antes do evento de início',async t=>{
  const {call}=await updateService(t)
  let resolve!:(value:string)=>void
  const sent=new Promise<string>(done=>{resolve=done})
  t.mock.method(Claude.prototype,'open',async()=>'thread')
  t.mock.method(Claude.prototype,'send',()=>sent)
  const scope=(await call('workspace.create',{title:'Atividade',selection:[]})).target as Target
  const first=((await call('tabs.read',{},scope)).tabs as WorkspaceTab[])[0].target
  assert.deepEqual(await call('chat.send',{text:'Iniciar'},first),{accepted:true})
  await assert.rejects(call('updates.reserve'))
  resolve('id')
  const {reservation}=await call('updates.reserve')
  assert.deepEqual(await call('updates.cancel',{reservation}),{cancelled:true})
})

test('turno iniciado na preparação impede a parada mesmo se terminar antes da confirmação',async t=>{
  const {call}=await updateService(t)
  let app!:Claude
  t.mock.method(Claude.prototype,'open',async function(this:Claude){app=this;return 'thread'})
  const scope=(await call('workspace.create',{title:'Atividade',selection:[]})).target as Target
  const first=((await call('tabs.read',{},scope)).tabs as WorkspaceTab[])[0].target
  await call('chat.reconnect',{},first)
  const {reservation}=await call('updates.reserve')
  const event={threadId:'thread',turnId:'novo',at:Date.now()}
  app['emit']({...event,kind:'started'})
  assert.equal((await call('updates.status')).turns,1)
  app['emit']({...event,kind:'completed',status:'completed',durationMs:1})
  await assert.rejects(call('updates.commit',{reservation}))
  assert.equal((await call('system.info')).pid,process.pid)
})

test('atividade começa com a Sessão 1 aberta, sem conectar o agente',async t=>{
  const {store,chats,call,scope,open,first,creation,create,path}=await fixture(t,{offline:true,accessMode:'ask-for-approval'})
  assert.deepEqual(Object.keys(scope).sort(),['environmentId','workspaceId'])
  await dispatch(store,creation)
  const tab:WorkspaceTab={kind:'session',target:first}
  const strip=await call('tabs.read',scope)
  assert.deepEqual(strip.tabs,[tab]);assert.equal(strip.selected,tabKey(tab))
  assert.equal(chats.session(first).title,'Sessão 1');assert.equal(chats.session(first).accessMode,'ask-for-approval')
  assert.equal(chats.session(first).cwd,path)
  assert.equal(store.sql.prepare('SELECT COUNT(*) AS n FROM chat_sessions').get()?.n,1)
  await call('files.create',scope,{path:'nota.txt'})
  await call('files.save',scope,{path:'nota.txt',content:'offline'})
  assert.equal((await call('files.read',scope,{path:'nota.txt'})).content,'offline')
  assert.equal(open.mock.callCount(),0)
  await call('tabs.save',scope,{revision:strip.revision,tabs:[],selected:null})
  await dispatch(store,creation)
  assert.deepEqual((await call('tabs.read',scope)).tabs,[])
  assert.equal(chats.session(await create()).title,'Sessão 2')
})

test('navegacao e abas',async t=>{
  const {call,db,scope,path,create}=await fixture(t)
  const terminal=await call('terminal.create',scope),s=await create()
  const subagent:WorkspaceTab={kind:'subagent',target:s,toolUseId:'task-call',name:'Revisão'}
  const tabs:WorkspaceTab[]=[{kind:'file',target:scope,path:'file'},{kind:'terminal',target:scope,path,name:'shell',terminalId:String(terminal.id)},
    {kind:'diff',target:scope,path,name:'diff'},{kind:'session',target:s},subagent]
  await call('navigation.select',scope)
  for(const tab of [...tabs,null]){
    const selected=tab && tabKey(tab),{revision}=await call('tabs.read',scope)
    await call('tabs.save',scope,{tabs:tab ? tabs : [],selected,revision})
    const fresh=new Store(db,env.environmentId)
    try {
      assert.deepEqual((await dispatch(fresh,command('navigation.read',env))).target,scope)
      assert.equal((await dispatch(fresh,command('tabs.read',scope))).selected,selected)
    } finally {fresh.close()}
  }
  await call('session.end',s)
  const {revision}=await call('tabs.read',scope)
  await call('tabs.save',scope,{revision,tabs:[subagent],selected:tabKey(subagent)})
  assert.deepEqual((await call('tabs.read',scope)).tabs,[subagent])
})

test('terminais numerados por atividade e renomeados sem trocar a aba ou o processo',async t=>{
  const {call,scope,create,path}=await fixture(t)
  const requestId=randomUUID()
  const first=await call('terminal.create',scope,{},requestId)
  assert.equal(first.name,'1')
  assert.deepEqual(await call('terminal.create',scope,{},requestId),first)
  assert.equal((await call('terminal.open',scope)).id,first.id)
  const other=(await call('workspace.create',env,{title:'outra',selection:[]})).target as Target
  assert.equal((await call('terminal.create',other)).name,'1')
  const tab:WorkspaceTab={kind:'terminal',target:scope,terminalId:String(first.id),name:'1',path}
  const selected=tabKey(tab)
  await call('tabs.save',scope,{revision:0,selected,tabs:[tab]})
  await assert.rejects(call('terminal.rename',other,{id:first.id,name:'fora'}),/indisponível/)
  await assert.rejects(call('terminal.rename',scope,{id:first.id,name:'  '}),/inválido/)
  const renamed=await call('terminal.rename',scope,{id:first.id,name:' API '})
  assert.equal(renamed.pid,first.pid)
  assert.deepEqual(await call('terminal.open',scope),{...first,name:'API'})
  const tabs=await call('tabs.read',scope)
  assert.deepEqual(tabs.tabs,[{...tab,name:'API'}]);assert.equal(tabs.selected,selected)
  const staleSave=await call('tabs.save',scope,{revision:tabs.revision,selected,tabs:[tab]})
  assert.deepEqual(staleSave.tabs,tabs.tabs)
  await call('terminal.close',scope,{id:first.id})
  assert.equal((await call('terminal.create',await create())).name,'2')
})

test('sessoes independentes na raiz',async t=>{
  const {store,chats,call,scope,path,create,checkout,first:a}=await fixture(t,{accessMode:'ask-for-approval'})
  const {tree}=checkout()
  assert.equal(chats.session(a).cwd,path);assert.equal(chats.session(a).accessMode,'ask-for-approval')
  const requestId=randomUUID()
  const b=(await call('session.create',scope,{},requestId)).target as Target,c=await create()
  assert.deepEqual((await call('session.create',scope,{},requestId)).target,b)
  for(const target of [a,b,c]) assert.equal(chats.session(target).cwd,path)
  assert.notEqual(b.sessionId,c.sessionId);assert.equal(chats.session(b).cwd,path);assert.equal(chats.session(c).cwd,path)
  const other=(await call('workspace.create',env,{title:'outra',selection:[]})).target as Target
  await assert.rejects(call('session.create',other,{worktreeId:tree}),/raiz da atividade/)
  await assert.rejects(create({worktreeId:tree}),/raiz da atividade/)
  await assert.rejects(call('session.create',{...scope,worktreeId:tree}),/raiz da atividade/)
  assert.equal(store.sql.prepare('SELECT COUNT(*) AS n FROM chat_sessions WHERE workspace=?').get(scope.workspaceId!)?.n,3)
  assert.equal(store.sql.prepare("SELECT 1 FROM sqlite_master WHERE name='write_reservations'").get(),undefined)
})

test('Terminal acompanha o histórico do Claude disponível',async t=>{
  const {call,chats,store,scope,dir,create}=await fixture(t)
  const source=await create()
  const {cwd:path}=chats.session(source)
  const previous=process.env.CLAUDE_CONFIG_DIR
  process.env.CLAUDE_CONFIG_DIR=join(dir,'claude-config')
  t.after(()=>{if(previous===undefined)delete process.env.CLAUDE_CONFIG_DIR;else process.env.CLAUDE_CONFIG_DIR=previous})
  const folder=join(process.env.CLAUDE_CONFIG_DIR,'projects',path.replace(/[^a-zA-Z0-9]/g,'-'))
  mkdirSync(folder,{recursive:true})
  const transcript=[{cwd:path,type:'user',uuid:randomUUID(),parentUuid:null,
    timestamp:new Date().toISOString(),message:{role:'user',content:'histórico do terminal'}}]
  const term=await call('terminal.create',source)
  await assert.rejects(call('chat.adopt',scope,{terminalId:term.id}),{issue:{code:'unknownCommand',args:['chat.adopt']}})
  if(process.platform!=='linux'){
    // Automatic adoption inspects the Linux procfs process tree. The chat history assertions above apply on every OS.
    const terminals=(await call('terminal.list',scope)).terminals as {id:string;claude?:unknown}[]
    const observed=terminals.find(row=>row.id===term.id)
    assert.ok(observed)
    assert.equal(observed.claude,undefined)
    return
  }
  // The terminal observes the CLI by pid/argv. Use a fixture process and a native transcript, without credentials.
  const terminalThread=randomUUID(),cli=join(dir,'claude-fixture.cjs')
  writeFileSync(cli,"process.stdin.once('data',()=>process.exit(0));process.stdin.resume()")
  writeFileSync(join(folder,`${terminalThread}.jsonl`),JSON.stringify({...transcript[0],sessionId:terminalThread,message:{role:'user',content:'histórico do terminal'}})+'\n')
  await call('terminal.write',scope,{id:term.id,input:`node '${cli}' --session-id ${terminalThread}\r`})
  const terminalObserved=async(ended:boolean)=>{
    for(let i=0;i<100;i++){
      const {terminals}=await call('terminal.list',scope)
      const seen=(terminals as {id:string;claude?:{sessionId?:string;endedAt?:number}}[]).find(x=>x.id===term.id)?.claude
      if(seen?.sessionId===terminalThread && Boolean(seen.endedAt)===ended)return
      await new Promise(resolve=>setTimeout(resolve,30))
    }
    assert.fail('O terminal não observou o processo da fixture')
  }
  await terminalObserved(false)
  await call('terminal.write',scope,{id:term.id,input:'sair\r'})
  await terminalObserved(true)
  const before=store.events(0)
  await assert.rejects(call('chat.adopt',scope,{terminalId:term.id}),{issue:{code:'unknownCommand',args:['chat.adopt']}})
  assert.deepEqual(store.events(0),before)
})

test('reset e conferencia',async t=>{
  const {store,create,call,tool}=await fixture(t)
  const {legacyConversation}=await import('./fixtures/legacy-conversation')
  let target=await create()
  for(const shortcut of ['/new','/clear'] as const){
    const next=legacyConversation(store,target,shortcut,'mensagem anterior')
    assert.equal(next.sessionId,target.sessionId)
    assert.notEqual(next.conversationId,target.conversationId)
    target=next
    assert.equal(projectSessions(store.events(0)).find(s=>s.target.conversationId===next.conversationId)?.showPreviousConversations,true)
    initRestore(store)
    assert.equal(store.events(0).findLast(event=>event.kind==='session.reset')?.payload.command,shortcut)
    await assert.rejects(tool(target,'mirai_history'),/Autorize/)
    await call('chat.allowHistory',target)
    assert.match(await tool(target,'mirai_history'),/mensagem anterior/)
  }
})

test('pendencias de encerramento',async t=>{
  const {call,chats,store,create}=await fixture(t)
  const a=await create(),req=command('provider.event',{...a,turnId:randomUUID()})
  const blocks=async(reason:RegExp)=>{await assert.rejects(call('session.end',a),reason);assert.equal(chats.session(a).ended_at,null)}
  let release!:(thread:string)=>void
  const opening=new Promise<string>(resolve=>{release=resolve})
  t.mock.method(Claude.prototype,'open',()=>opening)
  t.mock.method(Claude.prototype,'send',async()=>{store.append(req,'turn.started',{});return req.target.turnId})
  const send=call('chat.send',a,{text:'começar'}),end=call('session.end',a)
  release(randomUUID());await send;await assert.rejects(end,/turno/)
  store.append(req,'turn.completed',{})
  store.append(req,'chat.task',{taskId:'background',state:'running'});await blocks(/tarefa/)
  store.append(req,'chat.task',{taskId:'background',state:'completed'})
  for(const [kind,reason] of [['question',/pergunta/],['approval',/aprovação/]] as const){
    const card={kind,requestId:randomUUID()};store.append(req,'chat.request',{...card,state:'pending'});await blocks(reason)
    store.append(req,'chat.request',{...card,state:'answered'})
  }
  store.sql.prepare("INSERT INTO chat_queue VALUES('q',?,?,'op','esperar','[]',0,1,1)").run(a.sessionId!,a.conversationId!)
  await blocks(/fila/);await call('chat.queue.remove',a,{id:'q'})
  await call('session.end',a)
  assert.ok(chats.session(a,true).ended_at)
})

test('encerrar e retomar',async t=>{
  const {call,scope,store,create,chats,db,open,first:a}=await fixture(t)
  const close=t.mock.method(Claude.prototype,'close'),other=await create()
  await call('chat.send',a,{text:'persistir'});const thread=chats.session(a).thread_id
  await call('session.rename',a,{title:'Diagnóstico'});await call('session.end',other)
  const file:WorkspaceTab={kind:'file',target:scope,path:'nota'},session:WorkspaceTab={kind:'session',target:a}
  const terminal=await call('terminal.create',scope)
  await call('tabs.save',scope,{revision:0,tabs:[file,session],selected:tabKey(session)})
  await call('navigation.select',scope);const id=randomUUID();await call('session.end',a,{},id)
  assert.equal(close.mock.callCount(),1);await assert.rejects(call('chat.send',a,{text:'não enviar'}),/encerrada/)
  assert.equal((await call('tabs.read',scope)).selected,tabKey(file));assert.deepEqual((await call('navigation.read',env)).target,scope)
  assert.equal((await call('terminal.list',scope)).terminals instanceof Array,true);await call('terminal.read',scope,{id:terminal.id})
  assert.equal(store.sql.prepare('SELECT COUNT(*) AS n FROM chat_sessions WHERE ended_at IS NULL').get()?.n,0)
  await assert.rejects(call('tabs.save',scope,{revision:2,tabs:[session],selected:tabKey(session)}),/indisponível/)
  const newSession=await create();assert.deepEqual((await call('session.resume',a)).target,a)
  await call('session.end',a,{},id);assert.equal(chats.session(a).title,'Diagnóstico');assert.equal(chats.session(a).thread_id,thread)
  assert.equal(chats.session(newSession).thread_id,null);assert.ok(store.events(0).some(e=>e.kind==='chat.message' && e.target.sessionId===a.sessionId && e.payload.text==='persistir'))
  await call('session.end',newSession);await call('session.end',a);closeTerminals(store);chats.close()
  const restarted=new Store(db,env.environmentId),opens=open.mock.callCount()
  try {
    chatsFor(restarted,fixtureProviders())
    await recoverService(restarted);assert.equal(open.mock.callCount(),opens)
    const prompts:Data[][]=[]
    t.mock.method(Claude.prototype,'send',async function(this:Claude,sessionId:string,content:{text:string}){
      prompts.push(JSON.parse(content.text))
      this['emit']({kind:'item',threadId:sessionId,item:{kind:'text',itemId:'summary',text:'Resumo',streaming:false,at:0}})
      this['emit']({kind:'completed',threadId:sessionId,status:'completed',durationMs:0,at:1})
      return 'summary'
    })
    const {token}=await dispatch(restarted,command('archive.preview',scope))
    await dispatch(restarted,command('memory.generate',scope,{authorized:true,token}))
    assert.equal(open.mock.callCount(),opens+1)
    assert.equal(prompts.length,1);assert.ok(prompts[0].some(row=>row.conversa===a.conversationId && row.texto==='persistir'))
    assert.equal(restarted.sql.prepare('SELECT COUNT(*) AS n FROM chat_sessions WHERE ended_at IS NULL').get()?.n,0)
  } finally {chatsFor(restarted).close();restarted.close()}
})

test('SESS-10 Contrato e base usam sessões comuns sem campos e tabelas de atribuição',async t=>{
  const {first,call,dir,store,tool}=await fixture(t)
  const {target}=JSON.parse(await tool(first,'mirai_create_session',{operationId:'contrato'})) as {target:Target}
  const opened=store.events(0).filter(e=>e.kind==='session.opened')
  assert.deepEqual(opened.map(e=>e.target.sessionId),[first.sessionId,target.sessionId])
  for(const event of opened)
    for(const key of ['role','delegationId','parent','parentSessionId','access_source','status'])
      assert.ok(!(key in event.payload)&&!(key in event.target))
  const rows=store.sql.prepare('SELECT workspace,cwd,provider,accessMode,ended_at FROM chat_sessions WHERE id IN (?,?)').all(first.sessionId!,target.sessionId!)
  assert.equal(rows.length,2)
  assert.deepEqual(rows[0],rows[1])
  const columns=store.sql.prepare('PRAGMA table_info(chat_sessions)').all().map(row=>row.name)
  assert.deepEqual(columns.filter(column=>['role','parent','delegation','access_source','access_sequence'].includes(String(column))),[])
  for(const table of ['assignments','pending_questions','write_reservations','edit_conflicts','edit_authorizations','chat_deliveries'])
    assert.equal(store.sql.prepare('SELECT 1 FROM sqlite_master WHERE name=?').get(table),undefined)
  assert.throws(()=>command('session.end',{...first,delegationId:'retirado'} as Target),{issue:{code:'invalidCommandOrIncompatibleVersion',args:[]}})
  assert.equal((await call('system.info',env)).apiRevision,SERVICE_API_REVISION)
  const old=join(dir,'base-anterior.sqlite')
  const previous=new DatabaseSync(old)
  previous.exec("CREATE TABLE example (text TEXT); INSERT INTO example VALUES ('preservar'); PRAGMA user_version=1")
  previous.close()
  const original=readFileSync(old)
  assert.throws(()=>new Store(old,env.environmentId),{issue:{code:'incompatibleDatabaseVersion',args:[]}})
  assert.deepEqual(readFileSync(old),original)
})

test('migracao e protecoes',async t=>{
  const {store,scope,path,call,create,checkout,chats,first:a}=await fixture(t,{accessMode:'ask-for-approval'})
  const {cwd}=checkout()
  await call('chat.send',a,{text:'mensagem legada'});const thread=chats.session(a).thread_id
  const sql=store.sql
  sql.exec(`DROP TABLE navigation; CREATE TABLE navigation(singleton INTEGER PRIMARY KEY,session_id TEXT REFERENCES chat_sessions(id));
    DELETE FROM workspace_ownership; ALTER TABLE chat_sessions DROP COLUMN ended_at`)
  sql.prepare('INSERT INTO navigation VALUES(1,?)').run(a.sessionId!)
  sql.prepare("UPDATE events SET target=?,payload=json_remove(payload,'$.initialSession') WHERE kind='workspace.created'").run(JSON.stringify(a))
  for(let i=0;i<2;i++){
    initRestore(store)
    assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM chat_sessions').get()?.n,1)
    assert.equal(chats.session(a).thread_id,thread);assert.equal(chats.session(a).accessMode,'ask-for-approval')
    assert.ok(store.events(0).some(e=>e.kind==='chat.message' && e.target.conversationId===a.conversationId && e.payload.text==='mensagem legada'))
  }
  assert.equal(chats.session(a).cwd,path)
  assert.deepEqual((await call('navigation.read',env)).target,scope)
  await create();assert.equal((await call('tabs.read',scope)).selected,tabKey({kind:'session',target:a}))
  adoptLegacyFolder(store,scope.workspaceId!);sql.exec('DELETE FROM workspace_ownership')
  sql.prepare("UPDATE events SET target=? WHERE kind='workspace.created'").run(JSON.stringify(scope))
  assert.deepEqual((await call('tabs.read',scope)).tabs,[])
  assert.throws(()=>adoptLegacyFolder(store,scope.workspaceId!),/Origem/)
  // Databases from the repo-scoped preview can already contain an independent session in this checkout.
  const repo=await create();sql.prepare('UPDATE chat_sessions SET cwd=? WHERE id=?').run(cwd,repo.sessionId!)
  const item=candidates(store,scope)[0]
  const term=await call('terminal.create',repo,{command:'git status',intent:'review'})
  assert.match(String(impediment(store,item)),/Sessão em uso/);await call('session.end',repo)
  assert.equal(impediment(store,item),'Terminal em uso')
  const checkoutTarget={...scope,projectId:item.projectId,worktreeId:item.id}
  const removal=await call('worktree.remove',checkoutTarget,{confirmed:true})
  assert.deepEqual((removal.items as Data[]).map(row=>({...row})),[{id:item.id,state:'preserved',reason:'Terminal em uso'}])
  assert.equal((await call('terminal.read',repo,{id:term.id})).review,'git status')
  const req=command('provider.event',{...a,turnId:randomUUID()});store.append(req,'turn.started',{})
  assert.match(String(impediment(store,item)),/Tarefa em uso/)
  store.append(req,'turn.completed',{});await call('session.end',a)
  assert.throws(()=>chats.session(a),/encerrada/)
})

test('MEM-01 link do README abre guia que documenta o ciclo completo da memória', async t => {
  const readme = readFileSync('README.md', 'utf8')
  const link = readme.match(/\]\((docs\/memoria-no-arquivamento\.md)\)/)
  assert.ok(link)
  const guide = readFileSync(link[1], 'utf8')
  for (const term of ['Autorizar e gerar memória', 'Descartar rascunho', 'Aprovar memória', '15 dias', 'Excluir agora']) assert.ok(guide.includes(term))
  assert.match(guide, /autoriza o envio dos registros das conversas da atividade ao Claude/i)
  assert.match(guide, /lê do SQLite os registros das sessões da atividade em ordem cronológica/i)
  assert.match(guide, /anteriores a um reset/i)
  assert.match(guide, /erro de geração[^\n]+tentar outra vez[^\n]+continua arquivada/i)
  assert.match(guide, /próxima tentativa exige nova autorização/i)
  assert.match(guide, /exclusão agendada[^.]+removem a atividade e sua memória/i)
  const { store, first, scope, call, open } = await fixture(t)
  const logged = command('test.seed', first)
  store.append(logged, 'chat.message', { role: 'user', text: 'incluir objetivo' })
  store.append(logged, 'chat.item', { kind: 'text', text: 'incluir conclusão', streaming: false })
  store.append(logged, 'chat.item', { kind: 'text', text: 'excluir parcial', streaming: true })
  store.append(logged, 'chat.item', { kind: 'text', text: 'excluir subagente', streaming: false, parentId: 'tool' })
  await assert.rejects(call('memory.generate', scope), /Autorize/)
  assert.equal((await call('memory.read', scope)).state, 'none')
  open.mock.mockImplementationOnce(async () => { throw Error('offline') })
  assert.equal((await call('memory.generate', scope, { authorized: true })).state, 'failed')
  const archived = await call('archive.state', scope)
  assert.equal(Number(archived.expiresAt) - Number(archived.archivedAt), 15 * 86400000)
  await assert.rejects(call('memory.generate', scope), /Autorize/)
  t.mock.method(Claude.prototype, 'send', async function(this: Claude, threadId: string, {text}: {text:string}) {
    assert.match(text, /incluir objetivo/)
    assert.match(text, /incluir conclusão/)
    assert.doesNotMatch(text, /excluir parcial|excluir subagente/)
    const at = Date.now()
    this['emit']({ kind: 'item', threadId, item: { kind: 'text', itemId: 'draft', text: 'Rascunho', streaming: false, at } })
    this['emit']({ kind: 'completed', threadId, at, status: 'completed', durationMs: 0 })
    return randomUUID()
  })
  assert.equal((await call('memory.generate', scope, {authorized:true})).draft, 'Rascunho')
  await assert.rejects(call('memory.approve', scope, {text:' '}), /inválido/)
  await call('memory.approve', scope, {text:'Texto revisado'})
  await call('workspace.restore', scope, {generation:archived.generation})
  assert.equal((await call('memory.read', scope)).approved, 'Texto revisado')
  const again = await call('workspace.archive', scope)
  assert.equal((await call('memory.read', scope)).approved, 'Texto revisado')
  await call('workspace.delete', scope, {generation:again.generation})
  assert.equal(store.sql.prepare('SELECT COUNT(*) AS n FROM activity_memory').get()?.n, 0)
  const other = (await call('workspace.create', env, {title:'Sem memória',selection:[]})).target as Target
  await call('memory.dismiss', other)
  assert.equal((await call('memory.read', other)).state, 'dismissed')
})

test('ACCESS-02 primeira abertura via npm e mudança de raiz verificam o diretório efetivo',async t=>{
  const {dir}=await fixture(t)
  const dataDir=join(dir,'service-startup')
  async function startup(root:string){
    process.env.MIRAI_WORKSPACE_ROOT=root
    const stop=await serve(env.environmentId,dataDir)
    assert.ok(stop)
    try {
      const socket=await discover(dataDir)
      assert.ok(socket)
      const client=new LineClient(socket,socket)
      try {
        const result=await client.request(command('events.read',env))
        const access=(result.events as MiraiEvent[]).filter(event=>event.kind==='workspace.access').at(-1)
        assert.ok(access)
        return access.payload
      } finally {client.close()}
    } finally {await stop()}
  }
  const first=join(dir,'primeira-abertura')
  assert.deepEqual(await startup(first),{path:first,writable:true})
  const denied=join(dir,'nao-e-pasta')
  writeFileSync(denied,'original')
  const failed=await startup(denied)
  assert.equal(failed.path,denied)
  assert.equal(failed.writable,false)
  assert.match(String(failed.error),/EEXIST|ENOTDIR/)
  assert.equal(readFileSync(denied,'utf8'),'original')
  const next=join(dir,'segunda-raiz')
  assert.deepEqual(await startup(next),{path:next,writable:true})
})

test('ACCESS-03 atividade e checkout só aparecem graváveis após prova no destino',async t=>{
  const {scope,path,call,checkout,store,dir}=await fixture(t)
  assert.deepEqual(await call('workspace.verifyAccess',scope),{path,writable:true})
  const {tree,cwd}=checkout()
  const project=store.sql.prepare('SELECT project_id FROM worktrees WHERE id=?').get(tree)!
  const target={...scope,projectId:String(project.project_id),worktreeId:tree}
  assert.deepEqual(await call('workspace.verifyAccess',target),{path:cwd,writable:true})
  rmSync(cwd,{recursive:true});writeFileSync(cwd,'preservar')
  await assert.rejects(call('workspace.verifyAccess',target),(e:Error)=>e.message.includes(cwd) && /ENOTDIR|ENOENT/.test(e.message))
  assert.equal(readFileSync(cwd,'utf8'),'preservar')
  rmSync(cwd);mkdirSync(cwd)
  assert.deepEqual(await call('workspace.verifyAccess',target),{path:cwd,writable:true})

  // Reject only the exclusive probe in newly published destinations. Git, the reservation
  // marker and the root probe still use the filesystem normally.
  const activityPath=join(process.env.MIRAI_WORKSPACE_ROOT!,'bloqueada')
  const attempts:string[]=[]
  const realOpen=fs.openSync
  const hook=t.mock.method(fs,'openSync',((file,flags,mode)=>{
    if(typeof file==='string' && flags==='wx' && basename(file).startsWith('.mirai-write-')){
      const parent=dirname(file)
      if(parent===activityPath || dirname(parent)===join(path,'worktrees')){
        attempts.push(parent)
        throw Object.assign(Error('EACCES: teste de escrita recusado'),{code:'EACCES'})
      }
    }
    return realOpen(file,flags,mode)
  }) as typeof fs.openSync)
  syncBuiltinESMExports()
  try {
    await assert.rejects(call('workspace.create',env,{title:'Bloqueada',selection:[]}),
      (error:Error)=>error.message.includes(activityPath)&&error.message.includes('EACCES'))
    assert.deepEqual(attempts,[activityPath])
    assert.equal(store.sql.prepare('SELECT ready FROM workspaces WHERE path=?').get(activityPath)?.ready,0)
    const list=await call('workspace.list',env)
    assert.ok(!(list.workspaces as Data[]).some(row=>row.path===activityPath))

    const clone=join(dir,'Revisao')
    mkdirSync(clone)
    const git=(...args:string[])=>execFileSync('git',['-C',clone,...args],{stdio:'pipe'})
    git('init','-b','main')
    git('-c','user.email=test@example.org','-c','user.name=Teste','commit','--allow-empty','-m','base')
    git('remote','add','origin',clone)
    const project=await call('project.save',env,{path:clone,reference:'main'})
    await call('workspace.addProjects',scope,{selection:[{projectId:project.id,reference:'main'}]})
    let failed:Data|undefined
    for(let tries=0;tries<150&&!failed;tries++){
      const result=await call('workspace.projects',scope)
      failed=(result.projects as Data[]).find(row=>row.projectId===project.id&&row.state==='Falhou')
      if(!failed)await new Promise(resolve=>setTimeout(resolve,25))
    }
    assert.ok(failed)
    assert.equal(attempts.length,2)
    assert.equal(failed.path,attempts[1])
    assert.ok(String(failed.error).includes(attempts[1])&&String(failed.error).includes('EACCES'))
    assert.ok(!store.events(0).some(event=>event.target.projectId===project.id&&event.kind==='worktree.updated'&&event.payload.state==='Pronta'))
  } finally {hook.mock.restore();syncBuiltinESMExports()}
})

if(process.platform!=='win32' && process.getuid?.()!==0) test('checkout existente sem escrita falha na recuperação e fica pronto após nova tentativa',async t=>{
  const {scope,call,checkout,store,dir}=await fixture(t)
  const {tree,cwd}=checkout('Preparando')
  const clone=join(dir,'clone')
  const git=(...args:string[])=>execFileSync('git',['-C',clone,...args],{stdio:['ignore','pipe','pipe']}).toString().trim()
  mkdirSync(clone);git('init','-b','main')
  git('-c','user.name=Teste','-c','user.email=teste@example.org','commit','--allow-empty','-m','base')
  git('worktree','add','-b','mirai/'+tree,cwd)
  const projectId=String(store.sql.prepare('SELECT project_id FROM worktrees WHERE id=?').get(tree)?.project_id)
  store.sql.prepare('UPDATE projects SET path=? WHERE id=?').run(clone,projectId)
  store.sql.prepare('UPDATE worktrees SET commit_id=?,branch=? WHERE id=?').run(git('rev-parse','HEAD'),'mirai/'+tree,tree)
  chmodSync(cwd,0o500)
  const state=async(expected:string)=>{
    for(let n=0;n<150;n++) {
      const project=((await call('workspace.projects',scope)).projects as Data[])[0]
      if(project.state===expected)return project
      await new Promise(r=>setTimeout(r,20))
    }
    throw Error('Estado esperado: '+expected)
  }
  try {
    await recoverService(store)
    assert.match(String((await state('Falhou')).error),/EACCES/)
    assert.ok(String((await state('Falhou')).error).includes(cwd))
  } finally {chmodSync(cwd,0o700)}
  await call('worktree.retry',{...scope,projectId,worktreeId:tree})
  assert.equal((await state('Pronta')).path,cwd)
})

test('SESS-09 Duas sessões editam o mesmo worktree sem reserva nem aviso',async t=>{
  const {first,create,checkout,tool,store}=await fixture(t)
  const second=await create(),{tree,cwd}=checkout()
  for(const [session,content] of [[first,'primeira edição'],[second,'segunda edição']] as const){
    const args={worktreeId:tree,path:'compartilhado.txt'}
    await tool(session,'mirai_file',{...args,operation:'write',content})
    assert.equal(readFileSync(join(cwd,args.path),'utf8'),content)
    assert.equal(JSON.parse(await tool(session,'mirai_file',{...args,operation:'read'})).content,content)
  }
  assert.ok(!store.events(0).some(e=>e.kind==='assignment.conflict'||e.kind==='assignment.authorized'))
})

test('recusa do disco identifica o arquivo e preservam seu conteúdo',async t=>{
  const {chats,path,first,tool}=await fixture(t)
  const args={operation:'write',path:'dados.csv',content:'alterado'}
  const file=join(path,args.path)
  writeFileSync(file,'original')
  if(process.platform!=='win32' && process.getuid?.()!==0){
    chmodSync(path,0o500)
    try {await assert.rejects(tool(first,'mirai_file',args),(e:Error)=>e.message.includes(file) && /sistema de arquivos.*EACCES/.test(e.message))}
    finally {chmodSync(path,0o700)}
  }
  assert.equal(readFileSync(file,'utf8'),'original')
  assert.equal(chats.session(first).accessMode,'full-access')
})

test('negativa de aprovação identifica a ferramenta solicitada e seu destino',async t=>{
  const {path}=await fixture(t)
  const file=join(path,'relatorio.csv')
  const provider=new Claude(path,()=>{},{
    mode:'ask-for-approval',mediated:false,
    ask:async(_turn,request)=>{
      assert.equal(request.kind,'approval');assert.equal(request.tool,'Write')
      assert.equal(request.input.file_path,file)
      return {decision:'deny',message:'manter original'}
    },
  })
  writeFileSync(file,'original')
  const answer=await provider['card']('Write',{file_path:file,content:'alterado'},{signal:new AbortController().signal})
  assert.deepEqual(answer,{behavior:'deny',message:`A pessoa negou a aprovação da ferramenta Write em ${file}: manter original`})
  assert.equal(readFileSync(file,'utf8'),'original')
})

test('registro de provedores conduz envio, eventos, ferramentas, modo, interrupção e reconexão pelos comandos de chat',async t=>{
  const thread='conversa-nativa-controlada'
  let receive!:(event:ProviderEvent)=>void, opened:string|undefined, cwd='', active=false, closed=false
  let mode:AccessMode='ask-for-approval', prompt='', outcome:{text:string;success:boolean}|undefined
  const providers:ProviderRegistry={claude:(directory,emit,permissions)=>{
    cwd=directory;mode=permissions.mode;receive=emit
    return {
      get running(){return active},
      open:async id=>{opened=id;return thread},
      send:async (_thread,content)=>{prompt=content.text;active=true;return 'turno'},
      history:async()=>[],models:async()=>[],commands:async()=>[],setModel:async()=>{},
      interrupt:async()=>{active=false;emit({kind:'completed',turnId:'turno',threadId:thread,status:'interrupted',at:Date.now(),durationMs:1})},
      setAccess:next=>{mode=next},
      toolResult:(_id,text,success)=>{outcome={text,success}},
      close:()=>{closed=true},
    }
  }}
  const {call,store,first,path,chats}=await fixture(t,{providers})
  await call('chat.send',first,{text:'grave o relatório'})
  assert.equal(prompt,'grave o relatório');assert.equal(cwd,path);assert.equal(mode,'full-access')
  receive({kind:'started',threadId:thread,turnId:'turno',at:Date.now()})
  receive({kind:'tool',threadId:thread,turnId:'turno',requestId:'arquivo',callId:'arquivo',tool:'mirai_file',args:{operation:'write',path:'resultado.csv',content:'a,b\n1,2'}})
  for(let n=0;!outcome && n<100;n++) await new Promise(r=>setTimeout(r,5))
  assert.equal(outcome?.success,true)
  assert.equal(readFileSync(join(path,'resultado.csv'),'utf8'),'a,b\n1,2')
  await call('session.setAccessMode',first,{accessMode:'ask-for-approval'})
  assert.equal(mode,'full-access')
  assert.equal(chats.session(first).next_access_mode,'ask-for-approval')
  await call('chat.stop',first)
  assert.equal(active,false)
  assert.equal(store.events(0).filter(e=>e.kind==='turn.completed').at(-1)?.payload.status,'interrupted')
  receive({kind:'disconnected',threadId:thread,text:'conexão perdida'})
  await call('chat.reconnect',first)
  assert.equal(opened,thread)
  await call('chat.send',first,{text:'segundo turno'})
  assert.equal(mode,'ask-for-approval')
  assert.equal(chats.session(first).next_access_mode,null)
  await chats.disconnectSession(first.sessionId!)
  assert.equal(closed,true)
})

test('posição nativa avança para o provedor que recebeu a mensagem e sobrevive ao reinício',async t=>{
  const {store,first,call,db}=await fixture(t)
  await call('chat.send',first,{text:'uma'})
  const original=store.sql.prepare('SELECT thread_id,last_sequence FROM native_conversations WHERE conversation=? AND provider=?').get(first.conversationId!,'claude')!
  assert.equal(original.last_sequence,store.events(0).find(e=>e.kind==='chat.message' && e.payload.text==='uma')?.sequence)
  // A second native transcript can legitimately use the same identifier with another provider.
  store.sql.prepare('INSERT INTO native_conversations(session_id,conversation,provider,thread_id,last_sequence) VALUES(?,?,?,?,?)')
    .run(first.sessionId!,first.conversationId!,'codex',original.thread_id,0)
  await call('chat.send',first,{text:'duas'})
  const latest=store.events(0).find(e=>e.kind==='chat.message' && e.payload.text==='duas')!.sequence
  const again=new Store(db,env.environmentId)
  try {
    const restored=chatsFor(again)
    assert.deepEqual(again.sql.prepare('SELECT provider,last_sequence FROM native_conversations ORDER BY provider').all().map(r=>[r.provider,r.last_sequence]),[['claude',latest],['codex',0]])
    restored.close()
  } finally {again.close()}
})

test('Codex abre, retoma e interrompe o turno pelo app-server e respeita as decisões de ferramenta',async t=>{
  const {Codex}=await import('../src/providers/codex')
  const {spawn}=await import('node:child_process')
  const {resolve}=await import('node:path')
  const open=(cwd:string)=>({cwd,child:spawn(process.execPath,[resolve('apps/service/test/fixtures/codex.mjs')],{cwd,stdio:'pipe'})})
  const {store,chats,first,call,path}=await fixture(t,{accessMode:'ask-for-approval',providers:{codex:(cwd,emit,p)=>new Codex(cwd,emit,p,open)}})
  store.sql.prepare("UPDATE chat_sessions SET provider='codex' WHERE id=?").run(first.sessionId!)
  await call('chat.send',first,{text:'csv'})
  async function waitFor(kind:string,tool?:string) {
    for(let i=0;i<500;i++){
      const event=store.sql.prepare('SELECT payload FROM events WHERE kind=? ORDER BY sequence DESC LIMIT 1').get(kind)
      if(event){
        const payload=JSON.parse(String(event.payload))
        if(!tool||payload.tool===tool)return payload
      }
      await new Promise(r=>setTimeout(r,10))
    }
    throw Error('Evento ausente: '+kind)
  }
  const write=await waitFor('chat.request','mirai_file')
  await call('chat.respond',first,{requestId:write.requestId,decision:'allow'})
  const card=await waitFor('chat.request','mirai_exec')
  await call('chat.respond',first,{requestId:card.requestId,decision:'deny'})
  assert.equal((await waitFor('turn.completed')).status,'completed')
  assert.equal(readFileSync(join(path,'resultado.csv'),'utf8'),'nome,valor\nMirai,1\n')
  assert.equal((await waitFor('chat.item')).text,'Mirai,1 / declined')
  await chats.disconnectSession(first.sessionId!)
  const session=chats.session(first), app=await chats.connect(session)
  assert.equal(session.thread_id,'thread-codex')
  assert.equal((await app.history(session.thread_id!))[0].id,'turn-csv')
  await app.send(session.thread_id!,{text:'aguarde'})
  await app.interrupt()
  for(let i=0;i<200 && app.running;i++) await new Promise(r=>setTimeout(r,5))
  assert.equal(app.running,false)
  assert.equal((await waitFor('turn.completed')).status,'interrupted')
})

test('OpenCode 1.19.6 usa a atividade, isola eventos e encaminha permissões antes da operação',async t=>{
  const {OpenCode}=await import('../src/providers/opencode')
  const {spawn}=await import('node:child_process')
  const {resolve}=await import('node:path')
  const launch=(cwd:string)=>({cwd,child:spawn(process.execPath,[resolve('apps/service/test/fixtures/opencode.mjs')],{cwd,stdio:'pipe'})})
  const {store,chats,first,call,path}=await fixture(t,{accessMode:'ask-for-approval',providers:{opencode:(cwd,emit,p)=>new OpenCode(cwd,emit,p,launch)}})
  store.sql.prepare("UPDATE chat_sessions SET provider='opencode' WHERE id=?").run(first.sessionId!)
  const latest=(kind:string)=>JSON.parse(String(store.sql.prepare('SELECT payload FROM events WHERE kind=? ORDER BY sequence DESC LIMIT 1').get(kind)?.payload??'null'))
  await call('chat.send',first,{text:'csv'})
  await packWait(()=>latest('chat.request')?.tool==='mirai_file')
  await call('chat.respond',first,{requestId:latest('chat.request').requestId,decision:'allow'})
  await packWait(()=>latest('chat.request')?.tool==='Bash'&&latest('chat.request')?.state==='pending')
  await call('chat.respond',first,{requestId:latest('chat.request').requestId,decision:'deny'})
  for(let i=0;i<500&&!latest('turn.completed');i++)await new Promise(r=>setTimeout(r,10))
  assert.equal(latest('turn.completed')?.status,'completed')
  assert.equal(latest('chat.item')?.text,'Mirai,1')
  assert.equal(readFileSync(join(path,'resultado.csv'),'utf8'),'nome,valor\nMirai,1\n')
  await chats.disconnectSession(first.sessionId!)
  const session=chats.session(first),app=await chats.connect(session)
  assert.equal(session.thread_id,'ses_opencode')
  await app.send(session.thread_id!,{text:'aguarde'})
  await app.interrupt()
  for(let i=0;i<300&&app.running;i++)await new Promise(r=>setTimeout(r,10))
  assert.equal(latest('turn.completed')?.status,'interrupted')
})

test('Copilot identifica login, retoma a sessão e recusa ferramentas antes da execução por ACP',async t=>{
  const {Copilot}=await import('../src/providers/copilot')
  const {copilotFixture}=await import('./fixtures/copilot')
  let runtime:ReturnType<typeof copilotFixture>|undefined
  const {store,first,call,chats,path}=await fixture(t,{accessMode:'ask-for-approval',providers:{copilot:(cwd,emit,p)=>{
    runtime??=copilotFixture(cwd)
    return new Copilot(cwd,emit,p,runtime.launch)
  }}})
  store.sql.prepare("UPDATE chat_sessions SET provider='copilot' WHERE id=?").run(first.sessionId!)
  runtime=copilotFixture(path)
  runtime.loggedIn=false
  await assert.rejects(()=>chats.connect(chats.session(first)),/Copilot.*login/i)
  runtime.loggedIn=true
  await call('chat.send',first,{text:'csv'})
  const latest=(kind:string)=>JSON.parse(String(store.sql.prepare('SELECT payload FROM events WHERE kind=? ORDER BY sequence DESC LIMIT 1').get(kind)?.payload??'null'))
  await packWait(()=>latest('chat.request')?.tool==='mirai_file')
  await call('chat.respond',first,{requestId:latest('chat.request').requestId,decision:'allow'})
  await packWait(()=>latest('chat.request')?.tool==='Bash'&&latest('chat.request')?.state==='pending')
  await call('chat.respond',first,{requestId:latest('chat.request').requestId,decision:'deny'})
  for(let i=0;i<500&&!latest('turn.completed');i++)await new Promise(r=>setTimeout(r,5))
  assert.equal(latest('turn.completed')?.status,'completed')
  assert.equal(latest('chat.item')?.text,'Mirai,1')
  assert.equal(readFileSync(join(path,'resultado.csv'),'utf8'),'nome,valor\nMirai,1\n')
  assert.equal(runtime.frames().findLast(f=>f.method==='session/new')?.params.cwd,path)
  await chats.disconnectSession(first.sessionId!)
  const session=chats.session(first),app=await chats.connect(session)
  assert.equal(runtime.frames().findLast(f=>f.method==='session/load')?.params.sessionId,session.thread_id)
  await app.send(session.thread_id!,{text:'aguarde'})
  await app.interrupt()
  for(let i=0;i<500&&app.running;i++)await new Promise(r=>setTimeout(r,5))
  assert.equal(latest('turn.completed')?.status,'interrupted')
})

test('PKT06 consultar outro catálogo preserva a conexão e a sessão ativa',async t=>{
  const providers=fixtureProviders()
  const mock=t.mock.method(Claude.prototype,'models',async()=>[
    {value:'model-a',displayName:'Modelo A',description:'isolado',efforts:['low' as const]},
  ])
  providers.codex=providers.claude
  const {store,chats,first,call}=await fixture(t,{providers})
  const current=chats.session(first),app=await chats.connect(current)
  const previous=store.sql.prepare('SELECT provider,thread_id,model FROM chat_sessions WHERE id=?').get(first.sessionId!)
  assert.deepEqual(await call('chat.models',first,{provider:'codex'}),{provider:'codex',models:[
    {value:'model-a',displayName:'Modelo A',description:'isolado',efforts:['low']},
  ]})
  assert.notEqual(mock.mock.calls[0].this,app)
  assert.equal(await chats.connect(chats.session(first)),app)
  assert.deepEqual(store.sql.prepare('SELECT provider,thread_id,model FROM chat_sessions WHERE id=?').get(first.sessionId!),previous)
})

test('PKT06 catálogo ligado ao modelo só altera a instância de consulta',async t=>{
  const change=t.mock.method(Claude.prototype,'setModel',async()=>{})
  t.mock.method(Claude.prototype,'models',async()=>[{value:'m',displayName:'Modelo',description:''}])
  const {chats,first,call}=await fixture(t)
  const active=await chats.connect(chats.session(first))
  await call('chat.models',first,{provider:'claude',model:'m'})
  assert.equal(change.mock.calls[0].arguments[0],'m')
  assert.notEqual(change.mock.calls[0].this,active)
  assert.equal(chats.session(first).model,null)
})

test('PKT06 catálogo Codex identifica o modelo efetivo sem iniciar a sessão principal',async t=>{
  const {Codex}=await import('../src/providers/codex')
  const models=[{value:'configured',displayName:'Configurado',description:''}]
  t.mock.method(Codex.prototype,'models',async()=>models)
  t.mock.method(Codex.prototype,'open',async function(this:InstanceType<typeof Codex>,thread?:string){
    if(thread==='missing')throw Error('Thread unavailable')
    this.openedModel=thread?{model:'restored',effort:'high'}:{model:'configured',effort:'medium'}
    return thread??'ephemeral'
  })
  const {call,create,chats,store}=await fixture(t)
  const target=await create({provider:'codex'})
  assert.deepEqual(await call('chat.models',target,{provider:'codex'}),{provider:'codex',models,current:'configured',currentEffort:'medium'})
  assert.equal(chats.session(target).thread_id,null)
  assert.equal(chats.session(target).model,null)

  const setThread=store.sql.prepare('UPDATE chat_sessions SET thread_id=? WHERE id=?')
  setThread.run('saved',target.sessionId!)
  assert.deepEqual(await call('chat.models',target,{provider:'codex'}),{provider:'codex',models,current:'restored',currentEffort:'high'})
  assert.equal(chats.connectedProvider(target.sessionId!),undefined)
  setThread.run('missing',target.sessionId!)
  assert.deepEqual(await call('chat.models',target,{provider:'codex'}),{provider:'codex',models,current:'default'})
})

test('PKT06 indisponibilidade de catálogo é isolada do catálogo ativo',async t=>{
  t.mock.method(Claude.prototype,'models',async()=>[{value:'m',displayName:'Modelo',description:''}])
  const {first,call}=await fixture(t,{providers:{claude:fixtureProviders().claude!}})
  await assert.rejects(call('chat.models',first,{provider:'copilot'}),/copilot/i)
  assert.deepEqual(await call('chat.models',first),{current:'default',models:[{value:'m',displayName:'Modelo',description:''}]})
})

test('VAL-03 mantém padrão efetivo próprio em duas conversas do Codex',async t=>{
  const {Codex}=await import('../src/providers/codex')
  t.mock.method(Codex.prototype,'open',async function(this:InstanceType<typeof Codex>,thread?:string){
    this.openedModel=thread==='native-a'?{model:'a',effort:'low'}:{model:'b',effort:'high'}
    return thread??'temporary'
  })
  t.mock.method(Codex.prototype,'models',async()=>[])
  const {create,store,call}=await fixture(t)
  const first=await create({provider:'codex'}),second=await create({provider:'codex'})
  const assign=store.sql.prepare('UPDATE chat_sessions SET thread_id=? WHERE id=?')
  assign.run('native-a',first.sessionId!);assign.run('native-b',second.sessionId!)
  await Promise.all([first,second].map(target=>call('chat.models',target,{provider:'codex',catalogPolicy:'refresh'})))
  const [a,b]=await Promise.all([first,second].map(target=>call('chat.models',target,{provider:'codex',catalogPolicy:'snapshot'})))
  assert.deepEqual([a.current,a.currentEffort,b.current,b.currentEffort],['a','low','b','high'])
})

test('VAL-04 deixa a configuração da conversa ativa intacta durante sondagem',async t=>{
  const model={value:'candidate',displayName:'Candidate',description:''}
  let started!:()=>void,release!:()=>void
  const ready=new Promise<void>(resolve=>{started=resolve})
  const blocked=new Promise<void>(resolve=>{release=resolve})
  const list=t.mock.method(Claude.prototype,'models',async()=>[model])
  const change=t.mock.method(Claude.prototype,'setModel',async()=>{started();await blocked})
  const {store,chats,first,call}=await fixture(t)
  const active=await chats.connect(chats.session(first))
  const read=()=>store.sql.prepare('SELECT thread_id,model,effort FROM chat_sessions WHERE id=?').get(first.sessionId!)
  const before=read()
  await call('chat.models',first,{provider:'claude',catalogPolicy:'refresh'})
  const catalog=call('chat.models',first,{provider:'claude',model:'candidate',catalogPolicy:'refresh'})
  await ready
  assert.deepEqual(read(),before)
  assert.notEqual(change.mock.calls[0].this,active)
  list.mock.mockImplementation(async()=>[{...model,efforts:['high']}])
  release()
  assert.deepEqual((await catalog).models,[{...model,efforts:['high']}])
  assert.deepEqual(read(),before)
})

test('VAL-05 encerra a sondagem expirada e admite a tentativa seguinte',{timeout:2000},async t=>{
  const timeout=AbortSignal.timeout.bind(AbortSignal)
  t.mock.method(AbortSignal,'timeout',()=>timeout(40))
  const model={value:'one',displayName:'One',description:''}
  const probe=t.mock.method(Claude.prototype,'models',async()=>new Promise<typeof model[]>(()=>{}))
  const close=t.mock.method(Claude.prototype,'close',()=>{})
  const {call,chats,first}=await fixture(t)
  const catalog=()=>call('chat.models',first,{provider:'claude',catalogPolicy:'refresh'})
  const expired={issue:{code:'agentDisconnected',args:['Claude Code']}}
  await assert.rejects(catalog(),expired)
  assert.equal(probe.mock.calls.length,1)
  assert.equal(close.mock.calls.length,1)
  probe.mock.mockImplementation(async()=>[model])
  assert.deepEqual((await catalog()).models,[model])
  t.mock.method(chats,'connectedProvider',()=>new Promise<Awaited<NonNullable<ReturnType<typeof chats.connectedProvider>>>>(()=>{}))
  const effort=()=>call('chat.models',first,{provider:'claude',model:'one',catalogPolicy:'refresh'})
  t.mock.method(Claude.prototype,'setModel',async()=>{})
  probe.mock.mockImplementation(async()=>[{...model,efforts:['high']}])
  assert.deepEqual((await effort()).models,[{...model,efforts:['high']}])
})

test('CAT-18 descobre catálogo quando a leitura do cache salvo falha',async t=>{
  const models=[{value:'one',displayName:'One',description:''}]
  t.mock.method(Claude.prototype,'models',async()=>models)
  const {store,dir,call,first}=await fixture(t)
  const setup=providerSetupFor(store,{inspect:async id=>({id,status:'ready',version:'1.0.0',catalogIdentity:`account-${id}`})})
  await setup.request(command('providers.detect',env),store)
  writeFileSync(join(dir,'model-catalog.json'),'{corrupt')
  assert.equal((await call('chat.models',first,{provider:'claude',catalogPolicy:'snapshot'})).models,undefined)
  const refreshed=await call('chat.models',first,{provider:'claude',catalogPolicy:'refresh'})
  assert.deepEqual(refreshed.models,models)
  assert.deepEqual((await call('chat.models',first,{provider:'claude',catalogPolicy:'snapshot'})).models,models)
})

test('CATAPI-01 rejeita política inválida sem iniciar sonda',async t=>{
  const {call,first,open}=await fixture(t)
  await assert.rejects(call('chat.models',first,{provider:'claude',catalogPolicy:'invalid'}),{issue:{code:'invalidOperation',args:[]}})
  assert.equal(open.mock.calls.length,0)
})

test('CATAPI-02 conserva a resposta do chamador legado',async t=>{
  t.mock.method(Claude.prototype,'models',async()=>[{value:'legacy',displayName:'Legacy',description:''}])
  const {call,first}=await fixture(t)
  assert.deepEqual(await call('chat.models',first),{current:'default',models:[{value:'legacy',displayName:'Legacy',description:''}]})
})

test('CATAPI-03 lê dados disponíveis sem abrir agente',async t=>{
  const {call,first,open}=await fixture(t)
  const reply=await call('chat.models',first,{provider:'claude',catalogPolicy:'snapshot'})
  assert.equal(reply.provider,'claude')
  assert.equal(reply.models,undefined)
  assert.equal(typeof reply.catalogRevision,'string')
  assert.equal(open.mock.calls.length,0)
})

test('CATAPI-05 lista os modelos do Copilot sem criar uma sessão ACP',async t=>{
  const providers={...fixtureProviders(),copilot:(cwd:string,emit:(event:ProviderEvent)=>void,permissions:Parameters<NonNullable<ProviderRegistry['copilot']>>[2])=>
    new Copilot(cwd,emit,permissions,()=>{throw Error('A listagem não abre uma sessão ACP')},(cwd,signal)=>readCopilotCatalog(cwd,signal,async()=>({
      binary:process.execPath,command:process.execPath,cwd,processCwd:cwd,fromWindows:false,
      env:{...process.env,MIRAI_TEST_INVENTORY_TRACE:join(dir,'catalog-rpc.log')},
      prefix:[resolve('apps/service/test/fixtures/inventory-cli.cjs'),'copilot','catalog'],
    })))}
  const {dir,call,first}=await fixture(t,{providers})
  const list=await call('chat.models',first,{provider:'copilot',catalogPolicy:'refresh',background:true})
  assert.deepEqual(list.models,[
    {value:'reasoning',displayName:'Reasoning',description:'',efforts:['medium','high'],defaultEffort:'medium'},
    {value:'plain',displayName:'Plain',description:'',efforts:[]},
  ])
  const methods=readFileSync(join(dir,'catalog-rpc.log'),'utf8').trim().split('\n').map(line=>JSON.parse(line).method).filter(Boolean)
  assert.deepEqual(methods,['ping','models.list'])
})

const catalogRows=[
  {value:'one',displayName:'One',description:''},
  {value:'two',displayName:'Two',description:''},
]

async function observedCatalog(t:TestContext){
  const {call,first,create}=await fixture(t)
  let now=Date.now()
  t.mock.method(Date,'now',()=>now)
  const list=t.mock.method(Claude.prototype,'models',async()=>catalogRows)
  const read=(catalogPolicy:'snapshot'|'refresh'|'retry'='refresh',target=first)=>call('chat.models',target,{provider:'claude',catalogPolicy})
  return {list,read,create,advance:(time:number)=>{now+=time},now:()=>now}
}

test('CAT-04 faz zero sondagens para lista com menos de trinta minutos',async t=>{
  const {list,read,advance}=await observedCatalog(t)
  await read()
  advance(30*60_000-1)
  assert.deepEqual((await read('snapshot')).models,catalogRows)
  assert.deepEqual((await read()).models,catalogRows)
  assert.equal(list.mock.calls.length,1)
})

test('CAT-07 compartilha uma sondagem de listagem entre demandas equivalentes',async t=>{
  const {list,read,create}=await observedCatalog(t)
  const second=await create({provider:'claude'})
  let start!:()=>void,release!:()=>void
  const ready=new Promise<void>(resolve=>{start=resolve})
  const blocked=new Promise<void>(resolve=>{release=resolve})
  list.mock.mockImplementation(async()=>{start();await blocked;return catalogRows})
  const a=read()
  await ready
  const b=read('refresh',second)
  await new Promise<void>(resolve=>setImmediate(resolve))
  release()
  const responses=await Promise.all([a,b])
  assert.equal(list.mock.calls.length,1)
  assert.deepEqual(responses.map(row=>row.models),[catalogRows,catalogRows])
})

test('CAT-09 inicia a atualização sob demanda no limite de trinta minutos',async t=>{
  const {list,read,advance,now}=await observedCatalog(t)
  const old=await read()
  advance(30*60_000)
  let start!:()=>void,release!:()=>void
  const ready=new Promise<void>(resolve=>{start=resolve})
  const blocked=new Promise<void>(resolve=>{release=resolve})
  list.mock.mockImplementation(async()=>{start();await blocked;return catalogRows.slice(1)})
  const pending=read()
  await ready
  assert.deepEqual(await read('snapshot'),old)
  release()
  const latest=await pending
  assert.equal(latest.catalogConfirmedAt,now())
  assert.deepEqual(latest.models,catalogRows.slice(1))
})

test('CAT-10 mantém zero sondagens após vencer o prazo sem demanda',async t=>{
  const {list,read,advance}=await observedCatalog(t)
  const old=await read()
  advance(24*60*60_000)
  await new Promise<void>(resolve=>setImmediate(resolve))
  assert.deepEqual(await read('snapshot'),old)
  assert.equal(list.mock.calls.length,1)
})

function acpCatalogFixture(t:TestContext,Adapter:typeof OpenCode|typeof Copilot){
  const state=new WeakMap<object,string>()
  t.mock.method(Adapter.prototype,'open',async()=> 'probe')
  t.mock.method(Adapter.prototype,'close',async()=>{})
  let efforts:Array<'low'|'high'>=['low']
  const choose=t.mock.method(Adapter.prototype,'setModel',async function(this:object,id:string){state.set(this,id)})
  t.mock.method(Adapter.prototype,'models',async function(this:object){
    return catalogRows.map(row=>state.get(this)===row.value?{...row,efforts}:row)
  })
  return {choose,select:(provider:object,model:string)=>state.set(provider,model),announce:(levels:Array<'low'|'high'>)=>{efforts=levels}}
}

test('EFF-02 consulta só o modelo ACP selecionado com esforço desconhecido',async t=>{
  const openCode=acpCatalogFixture(t,OpenCode)
  const copilot=acpCatalogFixture(t,Copilot)
  const {call,first}=await fixture(t,{providers:{...fixtureProviders(),
    copilot:(cwd,emit,permissions)=>new Copilot(cwd,emit,permissions,()=>{throw Error('A abertura está simulada')}),
  }})
  for(const [provider,adapter] of [['opencode',openCode],['copilot',copilot]] as const){
    await call('chat.models',first,{provider,catalogPolicy:'refresh'})
    const result=await call('chat.models',first,{provider,model:'two',catalogPolicy:'refresh'})
    assert.deepEqual(adapter.choose.mock.calls.map(call=>call.arguments),[['two']])
    assert.deepEqual(result.models,[catalogRows[0],{...catalogRows[1],efforts:['low']}])
  }
})

test('EFF-03 compartilha uma sondagem de esforço para duas demandas do mesmo modelo',async t=>{
  const {choose,select}=acpCatalogFixture(t,OpenCode)
  const {call,first}=await fixture(t)
  await call('chat.models',first,{provider:'opencode',catalogPolicy:'refresh'})
  let start!:()=>void,release!:()=>void
  const ready=new Promise<void>(resolve=>{start=resolve})
  const blocked=new Promise<void>(resolve=>{release=resolve})
  choose.mock.mockImplementationOnce(async function(this:object,model:string){
    assert.equal(model,'two')
    start()
    await blocked
    select(this,model)
  })
  const read=()=>call('chat.models',first,{provider:'opencode',model:'two',catalogPolicy:'refresh'})
  const firstRead=read()
  await ready
  const secondRead=read()
  await new Promise<void>(resolve=>setImmediate(resolve))
  release()
  const results=await Promise.all([firstRead,secondRead])
  const models=[catalogRows[0],{...catalogRows[1],efforts:['low']}]
  assert.deepEqual(results.map(result=>result.models),[models,models])
  assert.equal(choose.mock.calls.length,1)
})

test('EFF-04 conserva a idade do esforço ausente na nova lista',async t=>{
  acpCatalogFixture(t,OpenCode)
  const {call,first}=await fixture(t)
  let now=Date.now()
  t.mock.method(Date,'now',()=>now)
  const read=(model?:string)=>call('chat.models',first,{provider:'opencode',catalogPolicy:'refresh',model})
  await read()
  const effort=await read('one')
  const effortTime=(effort.effortConfirmedAt as Data).one
  assert.equal(effortTime,now)
  now+=30*60_000
  const latest=await read()
  assert.equal(latest.catalogConfirmedAt,now)
  assert.equal((latest.effortConfirmedAt as Data).one,effortTime)
  assert.deepEqual(latest.models,[{...catalogRows[0],efforts:['low']},catalogRows[1]])
})

test('EFF-05 revalida esforço do modelo ao selecionar após trinta minutos',async t=>{
  const {choose,announce}=acpCatalogFixture(t,OpenCode)
  const {call,first}=await fixture(t)
  let now=Date.now()
  t.mock.method(Date,'now',()=>now)
  await call('chat.models',first,{provider:'opencode',catalogPolicy:'refresh'})
  const read=()=>call('chat.models',first,{provider:'opencode',model:'one',catalogPolicy:'refresh'})
  await read()
  now+=30*60_000-1
  announce(['high'])
  assert.deepEqual((await read()).models,[{...catalogRows[0],efforts:['low']},catalogRows[1]])
  assert.equal(choose.mock.calls.length,1)
  now++
  const result=await read()
  assert.equal((result.effortConfirmedAt as Data).one,now)
  assert.deepEqual(result.models,[{...catalogRows[0],efforts:['high']},catalogRows[1]])
  assert.equal(choose.mock.calls.length,2)
})

test('EFF-11 considera completo o modelo com zero níveis anunciados',async t=>{
  const {choose,announce}=acpCatalogFixture(t,OpenCode)
  const {call,first}=await fixture(t)
  await call('chat.models',first,{provider:'opencode',catalogPolicy:'refresh'})
  announce([])
  const read=()=>call('chat.models',first,{provider:'opencode',model:'one',catalogPolicy:'refresh'})
  assert.deepEqual((await read()).models,[{...catalogRows[0],efforts:[]},catalogRows[1]])
  assert.deepEqual((await read()).models,[{...catalogRows[0],efforts:[]},catalogRows[1]])
  assert.equal(choose.mock.calls.length,1)
})

test('VAL-01 exige confirmação atual para modelo ou esforço vencido',async t=>{
  let now=Date.now()
  t.mock.method(Date,'now',()=>now)
  const one={value:'one',displayName:'One',description:''}
  const other={value:'other',displayName:'Other',description:''}
  const list=t.mock.method(Claude.prototype,'models',async()=>[{...one,efforts:['high' as const]},other])
  t.mock.method(Claude.prototype,'setModel',async()=>{})
  const {call,first,chats}=await fixture(t)
  const primed=await call('chat.models',first,{provider:'claude',catalogPolicy:'refresh'})
  await call('chat.configure',first,{provider:'claude',model:'other',catalogRevision:primed.catalogRevision})
  now+=30*60_000
  list.mock.mockImplementation(async()=>[one,other])
  const refreshed=await call('chat.models',first,{provider:'claude',catalogPolicy:'refresh'})
  assert.equal(refreshed.catalogConfirmedAt,now)
  assert.equal((refreshed.effortConfirmedAt as Data).one,primed.catalogConfirmedAt)
  list.mock.mockImplementation(async()=>[{...one,efforts:['low']},other])
  await assert.rejects(call('chat.configure',first,{provider:'claude',model:'one',effort:'high',catalogRevision:primed.catalogRevision}),{issue:{code:'invalidEffort',args:[]}})
  assert.equal(chats.session(first).model,'other')
  now+=30*60_000
  list.mock.mockImplementation(async()=>[other])
  await assert.rejects(call('chat.configure',first,{provider:'claude',model:'one',catalogRevision:primed.catalogRevision}),{issue:{code:'invalidModel',args:[]}})
  assert.deepEqual([chats.session(first).model,chats.session(first).effort],['other',null])
})

test('VAL-02 preserva configuração após rejeição do modelo ou esforço',async t=>{
  const list=t.mock.method(Claude.prototype,'models',async()=>[{value:'before',displayName:'Before',description:'',efforts:['low' as const]}])
  t.mock.method(Claude.prototype,'setModel',async()=>{})
  const {call,first,chats}=await fixture(t)
  await call('chat.configure',first,{provider:'claude',model:'before',effort:'low'})
  await assert.rejects(call('chat.configure',first,{provider:'claude',model:'gone'}),{issue:{code:'invalidModel',args:[]}})
  assert.deepEqual([chats.session(first).model,chats.session(first).effort],['before','low'])
  list.mock.mockImplementation(async()=>[{value:'before',displayName:'Before',description:'',efforts:['low']}])
  await assert.rejects(call('chat.configure',first,{provider:'claude',model:'before',effort:'high'}),{issue:{code:'invalidEffort',args:[]}})
  assert.deepEqual([chats.session(first).model,chats.session(first).effort],['before','low'])
})

test('CATCONF-01 preserva esforço confirmado quando o adaptador recusa a delegação',async t=>{
  t.mock.method(Claude.prototype,'models',async()=>[{value:'one',displayName:'One',description:'',efforts:['high' as const]}])
  t.mock.method(Claude.prototype,'setModel',async()=>{})
  t.mock.method(Claude.prototype,'setEffort',async (value?:string)=>{if(value===undefined)throw Error('padrão indisponível')})
  const {call,first,chats}=await fixture(t)
  await call('chat.configure',first,{provider:'claude',model:'one',effort:'high'})
  await chats.connect(chats.session(first))
  await assert.rejects(call('chat.configure',first,{provider:'claude',model:'one'}),/padrão indisponível/)
  assert.equal(chats.session(first).effort,'high')
})

test('CATCONF-02 compartilha confirmação de listagem equivalente ainda em andamento',async t=>{
  let start!:()=>void,release!:()=>void
  const ready=new Promise<void>(resolve=>{start=resolve})
  const blocked=new Promise<void>(resolve=>{release=resolve})
  const list=t.mock.method(Claude.prototype,'models',async()=>{start();await blocked;return [{value:'one',displayName:'One',description:''}]})
  const {call,first,chats}=await fixture(t)
  const refresh=call('chat.models',first,{provider:'claude',catalogPolicy:'refresh'})
  await ready
  const confirm=call('chat.configure',first,{provider:'claude',model:'one'})
  await new Promise<void>(resolve=>setImmediate(resolve))
  release()
  await Promise.all([refresh,confirm])
  assert.equal(list.mock.calls.length,1)
  assert.equal(chats.session(first).model,'one')
})

test('CATCONF-03 confirma delegação sem enviar um nível ao abrir a primeira sessão',async t=>{
  t.mock.method(Claude.prototype,'models',async()=>[{value:'one',displayName:'One',description:'',efforts:['low' as const]}])
  const {call,first,chats,open}=await fixture(t)
  await call('chat.configure',first,{provider:'claude',model:'one'})
  await call('chat.send',first,{text:'começar'})
  assert.equal(chats.session(first).effort,null)
  const used=open.mock.calls.find(item=>item.arguments[3]?.summary!==true)
  assert.equal(used?.arguments[3]?.model,'one')
  assert.equal(used?.arguments[3]?.effort,undefined)
})

test('CATCONF-04 delega esforço no ACP somente quando o agente aceita e descarta a sonda',async t=>{
  let mode='accept'
  const {dir,create,call,chats}=await fixture(t,{providers:{...fixtureProviders(),
    opencode:(cwd,emit,permissions)=>new OpenCode(cwd,emit,permissions,(cwd,_tools,options)=>{
      const trace=join(dir,options.catalogProbe?'probe-rpc.log':'active-rpc.log')
      return {cwd,child:spawn(process.execPath,[resolve('apps/service/test/fixtures/agent-cli.mjs'),'opencode','1.19.6','acp-effort',trace],{
        cwd,stdio:'pipe',env:{...process.env,MIRAI_FIXTURE_ACP_DEFAULT:mode},
      })}
    }),
  }})
  const readTrace=(name:string)=>readFileSync(join(dir,name+'-rpc.log'),'utf8').trim().split('\n').map(line=>JSON.parse(line))
  const target=await create({provider:'opencode'})
  const list=await call('chat.models',target,{provider:'opencode',catalogPolicy:'refresh'})
  const reasoning=(list.models as Data[]).find(row=>row.value==='reasoning')
  assert.deepEqual(reasoning?.efforts,['low','high','default'])
  assert.equal(reasoning?.defaultEffort,undefined)
  const selected=()=>chats.session(target)
  const configure=(target:Target,effort?:string)=>call('chat.configure',target,{provider:'opencode',model:'reasoning',effort,
    useAgentDefault:effort===undefined,catalogRevision:list.catalogRevision})
  await configure(target,'high')
  await chats.connect(selected())
  await configure(target)
  assert.equal(selected().effort,null)
  assert.ok(readTrace('active').some(row=>row.method==='session/set_config_option'&&row.params.value==='default'))
  assert.equal(readTrace('active').some(row=>row.method==='session/delete'),false)
  assert.ok(readTrace('probe').some(row=>row.method==='session/delete'))
  mode='reject'
  const refused=await create({provider:'opencode'})
  await configure(refused,'high')
  await chats.connect(chats.session(refused))
  await assert.rejects(configure(refused),/Padrão recusado/)
  assert.deepEqual([chats.session(refused).model,chats.session(refused).effort],['reasoning','high'])
})

test('CATAPI-06 resposta nativa incompleta conserva o último catálogo confirmado',async t=>{
  let behavior='effort'
  const {create,call}=await fixture(t,{providers:{...fixtureProviders(),codex:(cwd,emit,permissions)=>new Codex(cwd,emit,permissions,()=>{
    return {cwd,child:spawn(process.execPath,[resolve('apps/service/test/fixtures/agent-cli.mjs'),'codex','0.98.0',behavior],{cwd,stdio:'pipe'})}
  })}})
  const target=await create({provider:'codex'})
  const read=(catalogPolicy:'snapshot'|'refresh'|'retry')=>call('chat.models',target,{provider:'codex',catalogPolicy})
  const first=await read('refresh')
  assert.deepEqual((first.models as Data[]).map(row=>row.value),['alpha','beta'])
  behavior='catalog-incomplete'
  await assert.rejects(read('retry'),{issue:{code:'agentInvalidReply',args:['Codex']}})
  assert.deepEqual(await read('snapshot'),first)
})

function pickerModels(t:TestContext,reject=false){
  t.mock.method(Claude.prototype,'models',async()=>[
    {value:'depth',displayName:'Depth',description:'',efforts:['low','high']},
    {value:'plain',displayName:'Plain',description:''},
  ])
  const model=t.mock.method(Claude.prototype,'setModel',async()=>{})
  const effort=t.mock.method(Claude.prototype,'setEffort',async(value?:string)=>{
    if(reject&&value==='high')throw Error('nível recusado')
  })
  return {model,effort}
}

test('PICKER-C05 Primeiro turno usa a configuração do rascunho',async t=>{
  pickerModels(t)
  const providers=fixtureProviders()
  const factory=providers.claude
  assert.ok(factory)
  const codex=t.mock.fn(factory)
  providers.codex=codex
  providers.claude=()=>assert.fail('O primeiro envio deve abrir o Codex')
  const {first,call,open,sent}=await fixture(t,{providers})
  await call('chat.configure',first,{provider:'codex',model:'depth',effort:'high'})
  await call('chat.send',first,{text:'primeiro turno'})
  const launch=open.mock.calls.find(call=>call.arguments[3]?.summary!==true)
  assert.equal(launch?.arguments[3]?.model,'depth')
  assert.equal(launch.arguments[3]?.effort,'high')
  assert.equal(codex.mock.calls.length,2)
  assert.equal(sent.at(-1)?.text,'primeiro turno')
})

test('PICKER-C06 Próximo turno mantém conversa e usa a escolha local',async t=>{
  const {model,effort}=pickerModels(t)
  const {first,chats,call,sent}=await fixture(t)
  const previous=await chats.connect(chats.session(first))
  const thread=chats.session(first).thread_id
  await call('chat.send',first,{text:'primeiro turno'})
  await call('chat.configure',first,{provider:'claude',model:'depth',effort:'low'})
  await call('chat.send',first,{text:'segundo turno'})
  assert.equal(model.mock.calls.at(-1)?.this,previous)
  assert.deepEqual(model.mock.calls.at(-1)?.arguments,['depth'])
  assert.deepEqual(effort.mock.calls.at(-1)?.arguments,['low'])
  assert.equal(sent.at(-1)?.thread,thread)
})

test('PICKER-C33 Rejeição de esforço mantém a configuração confirmada',async t=>{
  pickerModels(t,true)
  const {first,chats,call}=await fixture(t)
  await chats.connect(chats.session(first))
  await call('chat.configure',first,{provider:'claude',model:'depth',effort:'low'})
  await assert.rejects(call('chat.configure',first,{provider:'claude',model:'depth',effort:'high'}),/recusado/)
  assert.deepEqual([chats.session(first).model,chats.session(first).effort],['depth','low'])
  await call('chat.configure',first,{provider:'claude',model:'plain'})
  assert.equal(chats.session(first).model,'plain')
  assert.equal(chats.session(first).effort,null)
})

test('PICKER-C34 Reabre a conversa com o modelo e esforço gravados',async t=>{
  pickerModels(t)
  const {first,call,chats,open}=await fixture(t)
  await call('chat.configure',first,{provider:'claude',model:'depth',effort:'high'})
  await chats.connect(chats.session(first))
  const thread=chats.session(first).thread_id
  await chats.disconnectSession(first.sessionId!)
  await chats.connect(chats.session(first))
  assert.equal(open.mock.calls.at(-1)?.arguments[0],thread)
  assert.deepEqual([open.mock.calls.at(-1)?.arguments[3]?.model,open.mock.calls.at(-1)?.arguments[3]?.effort],['depth','high'])
})

test('PICKER-C64 Configuração indisponível conserva a seleção confirmada',async t=>{
  pickerModels(t)
  const {first,call,chats}=await fixture(t)
  await call('chat.configure',first,{provider:'claude',model:'depth',effort:'low'})
  const reply=await call('chat.models',first,{provider:'claude'})
  assert.ok((reply.models as Data[]).some(model=>model.value==='plain'))
  t.mock.method(Claude.prototype,'models',async()=>[{value:'depth',displayName:'Depth',description:'',efforts:['low']}])
  await assert.rejects(call('chat.configure',first,{provider:'claude',model:'plain'}),/modelo|model/i)
  assert.deepEqual([chats.session(first).model,chats.session(first).effort],['depth','low'])
})

test('PKT07 não escolhe outro agente em conversa iniciada sem handoff',async t=>{
  pickerModels(t)
  const {first,call,chats}=await fixture(t)
  await call('chat.send',first,{text:'iniciada'})
  await assert.rejects(call('chat.configure',first,{provider:'codex',model:'depth'}),/passagem|handoff/i)
  assert.equal(chats.session(first).provider,'claude')
})

test('PKT08 projeção restaura effort confirmado da conversa exibida',async t=>{
  const {store,first}=await fixture(t)
  store.append(command('chat.configure',first),'chat.model',{provider:'claude',model:'depth',effort:'high'})
  store.append(command('chat.configure',{...first,conversationId:'previous'}),'chat.model',{model:'outro'})
  const session=projectSessions(store.events(0)).find(s=>s.key===sessionKey(first))
  assert.deepEqual([session?.model,session?.effort],['depth','high'])
})

test('PKT08 evento legado de modelo preserva o nome e remove effort anterior',async t=>{
  const {store,first}=await fixture(t)
  store.append(command('chat.configure',first),'chat.model',{provider:'claude',model:'depth',effort:'high'})
  store.append(command('chat.setModel',first),'chat.model',{model:'legado'})
  const session=projectSessions(store.events(0)).find(s=>s.key===sessionKey(first))
  assert.deepEqual([session?.model,session?.effort],['legado',undefined])
})

test('PICKER-C45 Histórico usa a conversa ativa em ordem respeitando os recuos',async t=>{
  const {store,chats,first,create,call,inputs}=await configuredTransfer(t)
  const other=await create()
  const add=(target:Target,kind:string,payload:Data)=>store.append(command('test.event',target),kind,payload)
  add(first,'chat.message',{role:'user',text:'mensagem válida'})
  add({...first,turnId:'first'},'turn.started',{})
  add({...first,turnId:'first'},'chat.item',{itemId:'response',kind:'text',text:'parcial',provider:'claude',streaming:true})
  add({...first,turnId:'first'},'chat.item',{itemId:'agent',kind:'tool',name:'Agent',state:'running'})
  add(first,'chat.item',{itemId:'read',parentId:'agent',kind:'tool',name:'Read',state:'completed',output:'achado do subagente'})
  add({...first,turnId:'first'},'chat.item',{itemId:'agent',kind:'tool',name:'Agent',state:'completed',output:'resultado do agente'})
  add({...first,turnId:'first'},'chat.item',{itemId:'response',kind:'text',text:'resposta válida',provider:'claude',streaming:false})
  add({...first,turnId:'first'},'turn.completed',{status:'completed'})
  add(first,'chat.message',{role:'session',text:'mensagem entre sessões revertida'})
  add({...first,turnId:'reverted'},'turn.started',{})
  add({...first,turnId:'reverted'},'chat.item',{kind:'text',text:'resposta revertida',streaming:false})
  add({...first,turnId:'reverted'},'turn.completed',{status:'completed'})
  add(first,'chat.rewound',{fromTurnId:'reverted'})
  add(other,'chat.message',{role:'user',text:'outra sessão'})
  add(first,'chat.message',{role:'user',text:'continuação'})
  const context=handoffHistory(store,chats.session(first),store.events(0).at(-1)!.sequence)
  const reviewed=await call('handoff.prepare',first,{provider:'codex',model:'depth',effort:'high'})
  assert.equal((await call('handoff.confirm',first,{id:reviewed.id,mode:'history'})).state,'delivered')
  assert.equal(inputs[0].text.slice(inputs[0].text.indexOf('[')),context.text)
  const entries=(JSON.parse(context.text) as Data[]).slice(1)
  assert.deepEqual(entries.map(row=>[row.role,row.itemId,row.parentId]),[
    ['user',undefined,undefined],['claude','response',undefined],['claude','agent',undefined],['claude','read','agent'],['user',undefined,undefined],
  ])
  assert.deepEqual(entries.map(row=>row.text),['mensagem válida','resposta válida',
    JSON.stringify({tool:'Agent',result:'resultado do agente',state:'completed'}),
    JSON.stringify({tool:'Read',result:'achado do subagente',state:'completed'}),'continuação'])
  assert.doesNotMatch(context.text,/parcial|revertid|outra sessão/)
})

test('PKT09 inclui os anexos persistidos da conversa e respeita o corte confirmado',async t=>{
  const {store,chats,first}=await fixture(t)
  const data='iVBORw0KGgo='
  const attachments=saveImages(store,first.sessionId!,readImages([{name:'captura.png',data}]))
  const cut=store.append(command('chat.send',first),'chat.message',{role:'user',text:'Veja a imagem',attachments}).sequence
  store.append(command('chat.send',first),'chat.message',{role:'user',text:'posterior ao corte'})
  const context=handoffHistory(store,chats.session(first),cut)
  assert.deepEqual(context.images,[{mediaType:'image/png',data}])
  assert.equal(JSON.parse(context.text)[0].attachments[0].name,'captura.png')
  assert.equal(JSON.parse(context.text).length,1)
})

test('PKT10 preparação registra configuração e destino de retomada sem enviar',async t=>{
  const {store,chats,first,call,sent}=await fixture(t)
  const message=store.append(command('chat.send',first),'chat.message',{role:'user',text:'Começar'})
  store.sql.prepare('INSERT INTO native_conversations VALUES(?,?,?,?,?)').run(first.sessionId!,first.conversationId!,'codex','destino',message.sequence)
  const summarize=t.mock.method(chats,'summarize',async()=>assert.fail('O preparo não resume'))
  const prepared=await call('handoff.prepare',first,{provider:'codex',model:'depth',effort:'high'})
  assert.deepEqual([prepared.resume,prepared.threadId,prepared.configuration,prepared.cut],
    [true,'destino',{provider:'codex',model:'depth',effort:'high'},message.sequence])
  assert.equal(sent.length,0)
  assert.equal(summarize.mock.calls.length,0)
  assert.equal(chats.session(first).provider,'claude')
})

test('PKT10 novo destino usa uma revisão idempotente da mesma operação',async t=>{
  const {first,call}=await fixture(t)
  const choice={provider:'codex',model:'depth'}
  const initial=await call('handoff.prepare',first,choice,'prepare-picker-test')
  assert.equal(initial.resume,false)
  assert.deepEqual(await call('handoff.prepare',first,choice,'prepare-picker-test'),initial)
})

test('PICKER-C62 Bloqueios da sessão impedem o handoff e mostram razão',async t=>{
  const {store,first,call}=await fixture(t)
  const req=command('test.event',{...first,turnId:'active'})
  async function blocks(reason:RegExp){
    await assert.rejects(call('handoff.prepare',first,{provider:'codex',model:'depth'}),reason)
    assert.equal(store.sql.prepare('SELECT COUNT(*) AS count FROM agent_handoffs').get()?.count,0)
  }
  store.append(req,'turn.started',{at:0});await blocks(/turno em andamento/)
  store.append(req,'turn.completed',{status:'completed'})
  store.append(req,'chat.task',{taskId:'running',state:'running'});await blocks(/tarefa/)
  store.append(req,'chat.task',{taskId:'running',state:'completed'})
  for(const [kind,reason] of [['approval',/aprovação/],['question',/pergunta/]] as const){
    store.append(req,'chat.request',{requestId:kind,kind,state:'pending'});await blocks(reason)
    store.append(req,'chat.request',{requestId:kind,kind,state:'answered'})
  }
  store.sql.prepare("INSERT INTO chat_queue VALUES('q',?,?,'op','esperar','[]',0,1,1)").run(first.sessionId!,first.conversationId!)
  await blocks(/fila/)
})

test('PICKER-C66 Bloqueia ações proibidas pelo estado da sessão',async t=>{
  const {first,call,create,scope}=await fixture(t)
  await call('session.end',first)
  await assert.rejects(call('handoff.prepare',first,{provider:'codex',model:'depth'}),/encerrada/)
  const active=await create()
  await call('workspace.archive',scope)
  await assert.rejects(call('handoff.prepare',active,{provider:'codex',model:'depth'}),/arquivada/i)
  await assert.rejects(call('chat.configure',active,{provider:'codex',model:'depth'}),/arquivada/i)
})

test('PKT11 prepara destino novo com modelo e effort sem trocar a origem',async t=>{
  const providers=fixtureProviders()
  providers.codex=providers.claude
  const {chats,first,open}=await fixture(t,{providers})
  const current=chats.session(first), app=await chats.connect(current)
  const destination={...chats.session(first),provider:'codex' as const,thread_id:null,model:'depth',effort:'high' as const}
  const staged=await chats.stageDestination(destination,()=>{})
  assert.equal(open.mock.calls.at(-1)?.arguments[3]?.model,'depth')
  assert.equal(open.mock.calls.at(-1)?.arguments[3]?.effort,'high')
  assert.equal(await chats.connect(chats.session(first)),app)
  assert.equal(chats.session(first).provider,'claude')
  staged.discard()
})

test('PKT11 prepara a retomada com o identificador nativo do destino',async t=>{
  const {chats,first,open}=await fixture(t)
  const destination={...chats.session(first),thread_id:'destino-existente',model:'depth',effort:'low' as const}
  const staged=await chats.stageDestination(destination,()=>{})
  assert.equal(open.mock.calls.at(-1)?.arguments[0],'destino-existente')
  assert.equal(open.mock.calls.at(-1)?.arguments[3]?.strictResume,true)
  assert.equal(destination.thread_id,'destino-existente')
  assert.equal(chats.session(first).thread_id,null)
  staged.discard()
})

test('PKT11 promoção usa a instância preparada após salvar a configuração',async t=>{
  const {chats,first,store}=await fixture(t)
  const source=await chats.connect(chats.session(first))
  const destination={...chats.session(first),thread_id:null,model:'depth',effort:'low' as const}
  const staged=await chats.stageDestination(destination,()=>{})
  assert.notEqual(staged.app,source)
  store.sql.prepare('UPDATE chat_sessions SET model=?,effort=?,thread_id=? WHERE id=?').run('depth','low',destination.thread_id,first.sessionId!)
  staged.promote()
  assert.equal(await chats.connect(chats.session(first)),staged.app)
  assert.equal(chats.session(first).thread_id,destination.thread_id)
})

async function configuredTransfer(t:TestContext,rejection?:'context'|'other'|'disconnect',resume=false){
  const opened:{id:string;options:import('../src/providers/provider').OpenOptions}[]=[]
  const inputs:{thread:string;text:string;model?:string;effort?:string}[]=[]
  let receipt:string|undefined
  const providers=fixtureProviders()
  providers.codex=(_cwd,receive)=>{
    let config:import('../src/providers/provider').OpenOptions={}
    return {
    running:false,async open(id,_tools,_instructions,options={}){
      const thread=id??'novo-codex'
      config=options
      opened.push({id:thread,options})
      return thread
    },
    async send(thread,content){
      inputs.push({thread,text:content.text,model:config.model,effort:config.effort})
      const turnId='transfer-turn'
      receive({kind:'started',threadId:thread,turnId,at:0})
      if(rejection==='disconnect')receive({kind:'disconnected',threadId:thread,text:'transport'})
      else receive({kind:'completed',threadId:thread,turnId,status:rejection?'failed':'completed',
        durationMs:1,at:1,text:rejection?'Rejeição retornada':undefined,rejection})
      return turnId
    },
    history:async()=>[],interrupt:async()=>{},close:()=>{},setAccess:()=>{},toolResult:()=>{},
    findHandoffReceipt:async(_thread,marker)=>receipt&&inputs[0]?.text.startsWith(marker)?receipt:undefined,
    models:async()=>[{value:'depth',displayName:'Depth',description:'',efforts:['low','high']}],
    commands:async()=>[],setModel:async()=>{},
    }
  }
  const f=await fixture(t,{providers})
  const summary=t.mock.method(f.chats,'summarize',async()=> 'Síntese da origem')
  f.store.append(command('chat.send',f.first),'chat.message',{role:'user',text:'Contexto gravado'})
  if(resume)f.store.sql.prepare('INSERT INTO native_conversations VALUES(?,?,?,?,?)').run(f.first.sessionId!,f.first.conversationId!,'codex','retomar-codex',0)
  const prepared=await f.call('handoff.prepare',f.first,{provider:'codex',model:'depth',effort:'high'})
  const confirm=(mode:'summary'|'history'='history')=>f.call('handoff.confirm',f.first,{id:prepared.id,mode})
  return {...f,summary,inputs,opened,confirm,prepared,providers,receiveReceipt:(id:string)=>{receipt=id}}
}

test('PICKER-C43 Confirmação por resumo gera síntese para o destino',async t=>{
  const f=await configuredTransfer(t)
  assert.equal(f.summary.mock.calls.length,0)
  assert.equal((await f.confirm('summary')).state,'delivered')
  assert.equal(f.summary.mock.calls.length,1)
  assert.ok(f.inputs[0].text.endsWith('Síntese da origem'))
  assert.ok(f.store.events(0).some(event=>event.kind==='chat.message'&&event.payload.text==='Síntese da origem'))
})

test('PICKER-C46 Histórico independe da origem ao preparar contexto',async t=>{
  const f=await configuredTransfer(t)
  f.providers.claude=()=>assert.fail('Histórico deve funcionar sem conectar a origem')
  assert.equal((await f.confirm()).state,'delivered')
  assert.equal(f.summary.mock.calls.length,0)
  assert.match(f.inputs[0].text,/Contexto gravado/)
})

test('PICKER-C47 Conversa nova recebe a seleção desde a primeira ação',async t=>{
  const f=await configuredTransfer(t)
  await f.confirm()
  assert.deepEqual([f.inputs[0].thread,f.inputs[0].model,f.inputs[0].effort],['novo-codex','depth','high'])
})

test('PICKER-C48 Retomada recebe a seleção atual desde a primeira ação',async t=>{
  const f=await configuredTransfer(t,undefined,true)
  await f.confirm()
  assert.deepEqual([f.inputs[0].thread,f.inputs[0].model,f.inputs[0].effort],['retomar-codex','depth','high'])
})

test('PICKER-C56 Erro genérico não vira limite ou falta de cota',async t=>{
  const f=await configuredTransfer(t,'other')
  assert.equal((await f.confirm()).state,'rejected')
  const rejected=f.store.events(0).find(event=>event.kind==='handoff.rejected')
  assert.deepEqual([rejected?.payload.phase,rejected?.payload.reason,rejected?.payload.text],['delivery','other','Rejeição retornada'])
  const summary=await configuredTransfer(t)
  summary.summary.mock.mockImplementationOnce(async()=>{throw Error('Falha de origem')})
  assert.equal((await summary.confirm('summary')).state,'rejected')
  const sourceFailure=summary.store.events(0).find(event=>event.kind==='handoff.rejected')
  assert.deepEqual([sourceFailure?.payload.phase,sourceFailure?.payload.reason,sourceFailure?.payload.text],['summary','other','Falha de origem'])
})

test('PICKER-C57 Rejeição demonstrada preserva a configuração da origem',async t=>{
  const f=await configuredTransfer(t,'context')
  for(const mode of ['history','summary'] as const){
    const setup=mode==='history'?f:await configuredTransfer(t)
    if(mode==='summary')setup.summary.mock.mockImplementationOnce(async()=>{throw Error('Falha de origem')})
    setup.store.sql.prepare('UPDATE chat_sessions SET model=?,effort=? WHERE id=?').run('origin-model','medium',setup.first.sessionId!)
    const before=setup.chats.session(setup.first)
    assert.equal((await setup.confirm(mode)).state,'rejected')
    const after=setup.chats.session(setup.first)
    assert.deepEqual([after.provider,after.thread_id,after.model,after.effort],['claude',before.thread_id,'origin-model','medium'])
  }
})

test('PICKER-C59 Confirmações repetidas produzem uma única entrega',async t=>{
  const f=await configuredTransfer(t)
  const outcomes=await Promise.all([f.confirm(),f.confirm()])
  assert.deepEqual(outcomes.map(result=>result.state),['delivered','delivered'])
  assert.equal(f.inputs.length,1)
  assert.equal(f.store.events(0).filter(event=>event.kind==='handoff.delivered').length,1)
})

test('PICKER-C60 Mudança da conversa ou acesso exige nova confirmação',async t=>{
  for(const change of ['message','access']){
    const f=await configuredTransfer(t)
    if(change==='message')f.store.append(command('chat.send',f.first),'chat.message',{role:'user',text:'Novo contexto após revisão'})
    else await f.call('session.setAccessMode',f.first,{accessMode:'ask-for-approval'})
    await assert.rejects(f.confirm(),/nova prévia/)
    assert.equal(f.inputs.length,0)
    const fresh=await f.call('handoff.prepare',f.first,{provider:'codex',model:'depth',effort:'high'})
    assert.notEqual(fresh.id,f.prepared.id)
    assert.equal((await f.call('handoff.confirm',f.first,{id:fresh.id,mode:'history'})).state,'delivered')
    assert.deepEqual(f.inputs.map(input=>input.thread),['novo-codex'])
  }
})

test('PICKER-C60 revisão inclui o modo agendado para o próximo turno',async t=>{
  const f=await configuredTransfer(t)
  await f.call('handoff.cancel',f.first,{id:f.prepared.id})
  f.store.sql.prepare("UPDATE chat_sessions SET next_access_mode='ask-for-approval' WHERE id=?").run(f.first.sessionId!)
  const prepared=await f.call('handoff.prepare',f.first,{provider:'codex',model:'depth'})
  assert.equal(f.chats.session(f.first).accessMode,'ask-for-approval')
  assert.equal((await f.call('handoff.confirm',f.first,{id:prepared.id,mode:'history'})).state,'delivered')
  assert.equal(f.inputs.length,1)
})

test('PKT15 queda durante o envio não promove destino nem declara rejeição',async t=>{
  const f=await configuredTransfer(t,'disconnect')
  assert.equal((await f.confirm()).state,'uncertain')
  assert.equal(f.chats.session(f.first).provider,'claude')
  assert.equal(f.store.events(0).filter(event=>event.kind==='handoff.rejected').length,0)
})

test('PICKER-C58 Conferência após restart impede repetição incerta',async t=>{
  const f=await configuredTransfer(t,'disconnect')
  assert.equal((await f.confirm()).state,'uncertain')
  const reopened=new Store(f.db,env.environmentId)
  const chats=chatsFor(reopened,f.providers)
  try {
    const check=()=>dispatch(reopened,command('handoff.check',f.first,{id:f.prepared.id}))
    assert.equal((await check()).state,'uncertain')
    assert.equal(f.inputs.length,1)
    await assert.rejects(dispatch(reopened,command('handoff.prepare',f.first,{provider:'codex',model:'depth'})),/Confira/)
    f.receiveReceipt('turn-transfer-confirmed')
    assert.equal((await check()).state,'delivered')
    assert.deepEqual([chats.session(f.first).provider,chats.session(f.first).model,chats.session(f.first).effort],['codex','depth','high'])
    assert.equal(f.inputs.length,1)
  } finally {
    chats.close()
    reopened.close()
  }
})

test('PKT16 reabertura distingue preparo interrompido de envio indeterminado',async t=>{
  const f=await configuredTransfer(t)
  f.store.sql.prepare("UPDATE agent_handoffs SET state='preparing',mode='summary' WHERE id=?").run(String(f.prepared.id))
  const reopened=new Store(f.db,env.environmentId)
  const chats=chatsFor(reopened,f.providers)
  try{
    assert.equal(reopened.sql.prepare('SELECT state FROM agent_handoffs WHERE id=?').get(String(f.prepared.id))?.state,'rejected')
    assert.equal(chats.session(f.first).provider,'claude')
    assert.equal(f.inputs.length,0)
  }finally{chats.close();reopened.close()}
})

test('prévia delimita as novidades por conversa e consulta só a origem, com composição manual e bloqueios',async t=>{
  const {store,chats,first,call,create}=await fixture(t)
  const other=await create()
  for(const [target,text] of [[first,'já conhecido'],[other,'secreto de outra sessão'],[first,'arquivo novo.csv']] as const)
    store.append(command('chat.send',target),'chat.message',{role:'user',text})
  const known=store.events(0).find(e=>e.payload.text==='já conhecido')!.sequence
  store.sql.prepare('INSERT INTO native_conversations VALUES(?,?,?,?,?)').run(first.sessionId!,first.conversationId!,'codex','retomar',known)
  const summaries:string[]=[]
  t.mock.method(chats,'summarize',async(_session:unknown,entries:{text:string}[])=>{summaries.push(entries.map(e=>e.text).join('\n'));return 'Objetivo e decisões: criar novo.csv'})
  const preview=await call('handoff.preview',first,{provider:'codex'})
  assert.equal(preview.source,'claude');assert.equal(preview.destination,'codex')
  assert.equal(preview.resume,true);assert.equal(preview.resumeThread,'retomar');assert.equal(preview.from,known)
  assert.deepEqual(summaries,['arquivo novo.csv'])
  assert.equal(preview.text,'Objetivo e decisões: criar novo.csv')
  assert.deepEqual((preview.messages as Data[]).map(e=>e.text),['arquivo novo.csv'])
  t.mock.method(chats,'summarize',async()=>{throw Error('origem sem login')})
  const manual=await call('handoff.preview',first,{provider:'copilot'})
  assert.equal(manual.manual,true)
  assert.deepEqual((manual.messages as Data[]).map(e=>e.text),['já conhecido','arquivo novo.csv'])
  await call('handoff.cancel',first,{id:manual.id})
  assert.equal((await call('handoff.confirm',first,{id:manual.id,text:'não enviar'})).state,'cancelled')
  assert.equal(chats.session(first).provider,'claude')
  assert.equal(store.events(0).filter(e=>e.kind==='handoff.pending').length,0)
  let req=command('chat.test',{...first,turnId:'ocupado'})
  store.append(req,'turn.started',{})
  await assert.rejects(()=>call('handoff.preview',first,{provider:'codex'}),/turno em andamento/)
  store.append(req,'turn.completed',{status:'completed'})
  req=command('chat.test',first)
  store.append(req,'chat.request',{requestId:'pergunta',state:'pending',kind:'question'})
  await assert.rejects(()=>call('handoff.preview',first,{provider:'codex'}),/solicitação|pedido|resposta|pergunta/)
})

test('Ramificar daqui é recusado e deixa a sessão e a conversa intactas', async t => {
  const {call,chats,store,first}=await fixture(t)
  await call('chat.send',first,{text:'Mensagem original'})
  const before=store.events(0),session=chats.session(first)
  await assert.rejects(call('chat.fork',first,{turnId:randomUUID()}),
    {issue:{code:'unknownCommand',args:['chat.fork']}})
  assert.deepEqual(store.events(0),before)
  assert.deepEqual(chats.session(first),session)
})

test('Voltar até aqui é recusado e preserva o histórico e as novidades da passagem',async t=>{
  const {store,chats,first,call}=await fixture(t)
  const append=(kind:string,payload:Data,turnId?:string)=>store.append(command('chat.test',turnId?{...first,turnId}:first),kind,payload)
  function turn(id:string){
    append('chat.message',{role:'user',text:id}) // Persisted prompts precede turn.started without a turn ID.
    const start=append('turn.started',{},id)
    append('chat.item',{kind:'text',itemId:id,text:'resposta '+id,streaming:false},id)
    append('turn.completed',{status:'completed'},id)
    return start.sequence
  }
  t.mock.method(chats,'summarize',async(_session:unknown,entries:{text:string}[])=>entries.map(e=>e.text).join('\n'))
  const preview=(provider:string)=>call('handoff.preview',first,{provider})
  turn('primeiro')
  const known=turn('já recebido')
  store.sql.prepare('INSERT INTO native_conversations VALUES(?,?,?,?,?)').run(first.sessionId!,first.conversationId!,'codex','retomar',known)
  turn('posterior')
  const before=store.events(0)
  await assert.rejects(call('chat.rewind',first,{turnId:'já recebido',restoreFiles:true}),
    {issue:{code:'unknownCommand',args:['chat.rewind']}})
  assert.deepEqual(store.events(0),before)
  const full=await preview('opencode'),delta=await preview('codex')
  const retained=['primeiro','resposta primeiro','já recebido','resposta já recebido','posterior','resposta posterior']
  assert.deepEqual((full.messages as Data[]).map(m=>m.text),retained)
  assert.equal(full.text,retained.join('\n'))
  assert.deepEqual((delta.messages as Data[]).map(m=>m.text),retained.slice(3))
  assert.equal(delta.text,retained.slice(3).join('\n'))
})

test('SESSION-04 confirmação repetida entrega o texto revisado exatamente uma vez',async t=>{
  const log:string[]=[],threads:(string|undefined)[]=[]
  let failResume=false,failSend=false,received=false
  let duringOpen:(()=>void)|undefined
  const providers:ProviderRegistry={codex:(_cwd,_emit,permissions)=>({
    running:false,open:async id=>{threads.push(id);duringOpen?.();duringOpen=undefined;if(id&&failResume)throw Error('retomada falhou');assert.equal(permissions.mode,'full-access');return id??'nova'},
    history:async()=>received?[{id:'n',items:[{type:'userMessage',content:[{type:'text',text:'sem recibo'}]}]}]:[],
    send:async(_thread,{text})=>{log.push(text);if(failSend)throw Error('transporte caiu');return 'recibo'},
    close(){},interrupt:async()=>{},models:async()=>[],commands:async()=>[],toolResult(){},setAccess(){},async setModel(){}
  })}
  const {call,chats,store,first,create}=await fixture(t,{providers})
  t.mock.method(chats,'summarize',async()=>'rascunho')
  const preview=async(target:Target,payload:Data={})=>call('handoff.preview',target,{provider:'codex',...payload})
  const p=await preview(first),submit=()=>call('handoff.confirm',first,{id:p.id,text:'  só este trecho  '})
  const pair=await Promise.all([submit(),submit()])
  assert.deepEqual(pair.map(r=>r.state),['delivered','delivered'])
  assert.deepEqual(log,['  só este trecho  '])
  assert.equal(chats.session(first).provider,'codex')
  assert.equal(chats.session(first).thread_id,'nova')
  assert.equal(store.events(0).filter(e=>e.kind==='handoff.delivered').length,1)
  const second=await create(),old=await preview(second)
  store.append(command('chat.test',second),'chat.message',{role:'user',text:'novidade'})
  await assert.rejects(()=>call('handoff.confirm',second,{id:old.id,text:'antes'}),/nova prévia/)
  const pending=await preview(second)
  await call('session.setAccessMode',second,{accessMode:'ask-for-approval'})
  await assert.rejects(()=>call('handoff.confirm',second,{id:pending.id,text:'antes'}),/nova prévia/)
  assert.deepEqual(log,['  só este trecho  '])
  const changing=await create(),during=await preview(changing)
  duringOpen=()=>{store.append(command('chat.test',changing),'chat.message',{role:'user',text:'durante a abertura do destino'})}
  await assert.rejects(()=>call('handoff.confirm',changing,{id:during.id,text:'conferido antes da abertura'}),/nova prévia/)
  assert.equal(chats.session(changing).provider,'claude')
  assert.deepEqual(log,['  só este trecho  '])
  const third=await create()
  store.sql.prepare('INSERT INTO native_conversations VALUES(?,?,?,?,?)').run(third.sessionId!,third.conversationId!,'codex','antiga',0)
  failResume=true
  const resume=await preview(third)
  const failed=await call('handoff.confirm',third,{id:resume.id,text:'tentativa'})
  assert.equal(failed.state,'resume_failed');assert.equal(chats.session(third).provider,'claude')
  assert.equal(threads.at(-1),'antiga');assert.equal(log.length,1)
  const fresh=await preview(third,{replace:resume.id})
  assert.equal(fresh.resume,false);assert.equal(fresh.resumeThread,undefined)
  failSend=true
  const lost=await call('handoff.confirm',third,{id:fresh.id,text:'sem recibo'})
  assert.equal(lost.state,'uncertain')
  assert.equal((await call('handoff.confirm',third,{id:fresh.id,text:'sem recibo'})).state,'uncertain')
  assert.deepEqual(log,['  só este trecho  ','sem recibo'])
  received=true
  assert.equal((await call('handoff.check',third,{id:fresh.id})).state,'delivered')
  const linked=store.events(0).filter(e=>e.payload.id===fresh.id || e.payload.handoffId===fresh.id)
  assert.deepEqual(linked.filter(e=>e.kind.startsWith('handoff.')).map(e=>e.kind),['handoff.pending','handoff.uncertain','handoff.delivered'])
  assert.deepEqual(linked.filter(e=>e.kind==='chat.message').map(e=>e.payload.text),['sem recibo'])
  assert.equal(log.length,2)
})

test('reinício conserva prévia anterior ao envio e interrompe repetição após envio sem comprovante',async t=>{
  const {store,db,first,call}=await fixture(t)
  const ready=await call('handoff.preview',first,{provider:'codex'})
  const sent=await call('handoff.preview',first,{provider:'opencode'})
  store.sql.prepare("UPDATE agent_handoffs SET state='sending',reviewed='texto da troca',thread='ref' WHERE id=?").run(String(sent.id))
  const reopened=new Store(db,'test'),restored=chatsFor(reopened)
  try{
    assert.equal(reopened.sql.prepare('SELECT state FROM agent_handoffs WHERE id=?').get(String(ready.id))?.state,'ready')
    const result=await dispatch(reopened,command('handoff.confirm',first,{id:sent.id,text:'texto da troca'}))
    assert.equal(result.state,'uncertain')
    assert.equal(reopened.events(0).filter(e=>e.kind==='handoff.uncertain'&&e.payload.id===sent.id).length,1)
    assert.equal(restored.session(first).provider,'claude')
  }finally{restored.close();reopened.close()}
})

test('PACK-003 Renomear preserva o ID e atualiza o título', async t => {
  const runtime = packProviders()
  const { store, call, create, scope, first, chats } = await fixture(t, { providers: runtime.providers })
  const target = await create()
  const key = sessionKey(target)
  await call('chat.reconnect', first)
  const thread = chats.session(first).thread_id!
  const listing = async () => (await runtime.result(thread, 'mirai_list_sessions')).sessions as Data[]
  assert.equal(activitySessionTitles(store, scope.workspaceId!, 'en').get(key), 'Session 2')
  const entry = { id: target.sessionId, title: 'Session 2', available: true }
  assert.deepEqual((await listing()).find(e => e.id === entry.id), entry)
  assert.deepEqual((await call('session.rename', target, { title: 'Sessão 42' })).target, target)
  assert.deepEqual((await listing()).find(e => e.id === entry.id), { ...entry, title: 'Sessão 42' })
  await call('chat.send', first, { text: 'Consulte o título', displayLocale: 'pt-BR' })
  assert.deepEqual((await listing()).find(e => e.id === entry.id), { ...entry, title: 'Sessão 42' })
  for (const language of ['pt-BR', 'en'] as const) {
    assert.equal(activitySessionTitles(store, scope.workspaceId!, language).get(key), 'Sessão 42')
    assert.equal(projectSessions(store.events(0), language).find(session => session.key === key)?.title, 'Sessão 42')
  }
})

test('PACK título numerado acompanha o idioma da interface',async t=>{
  const {first,create,store}=await fixture(t)
  const second=await create()
  for(const [locale,name] of [['pt-BR','Sessão'],['en','Session']] as const){
    const titles=projectSessions(store.events(0),locale)
    assert.deepEqual(titles.map(s=>[s.target.sessionId,s.title]),[[first.sessionId,name+' 1'],[second.sessionId,name+' 2']])
  }
})

function packTask(threadId: string, description: string, state: 'running' | 'completed' = 'running'): ProviderEvent {
  return { kind: 'task', threadId, turnId: 'parent-turn', task: {
    taskId: 'arbitrary/provider/id', description, background: true, state, at: 100, startedAt: 100,
  } }
}

test('PACK-001 Lista só a atividade da conexão', async t => {
  const { call, first, create, tool, chats } = await fixture(t)
  const peer = await create()
  const foreign = (await call('workspace.create', env, { title: 'Outra', selection: [] })).target as Target
  const hidden = ((await call('tabs.read', foreign)).tabs as WorkspaceTab[])[0].target
  const result = JSON.parse(await tool(first, 'mirai_list_sessions'))
  assert.deepEqual(result.sessions.map((entry: Data) => entry.id), [first.sessionId, peer.sessionId])
  assert.ok(!JSON.stringify(result).includes(hidden.sessionId!))
  assert.throws(() => activityDirectory(chats, { ...first, environmentId: 'other' }))
  await assert.rejects(tool(first, 'mirai_list_sessions', { workspaceId: foreign.workspaceId }))
})

test('Autoriza somente recursos mencionados no turno humano e pede aprovação ao escrever',async t=>{
  const runtime=packProviders()
  const {call,first,scope,chats,store,create}=await fixture(t,{providers:runtime.providers,accessMode:'ask-for-approval'})
  const peer=await create()
  const foreign=(await call('workspace.create',env,{title:'Outra atividade',selection:[]})).target as Target
  const {id}=await call('terminal.create',scope)
  const {id:foreignId}=await call('terminal.create',foreign)
  const text=[resourceMention('session',peer.sessionId!,'Sessão 2'),resourceMention('terminal',String(id),'Terminal 1'),
    resourceMention('terminal',String(foreignId),'Outro terminal')].join(' ')
  await call('chat.send',first,{text})
  const thread=chats.session(first).thread_id!
  await packWait(()=>!!runtime.connections.get(thread)?.turn)
  await call('chat.send',peer,{text:'Trabalho em andamento'})
  const otherThread=chats.session(peer).thread_id!
  await packWait(()=>!!runtime.connections.get(otherThread)?.turn)
  const status=await runtime.result(thread,'mirai_session_status',{id:peer.sessionId})
  assert.equal(status.running,true)
  assert.equal(status.untrusted,true)
  assert.equal((await runtime.invoke(thread,'mirai_terminal',{id:foreignId,operation:'read'})).success,false)
  assert.equal((await runtime.invoke(thread,'mirai_session_status',{id:first.sessionId})).success,false)
  const read=await runtime.result(thread,'mirai_terminal',{id,operation:'read',limit:16})
  assert.equal(read.untrusted,true)
  for(const decision of ['deny','allow']){
    const write=runtime.invoke(thread,'mirai_terminal',{id,operation:'write',input:'teste'})
    let card:MiraiEvent|undefined
    await packWait(()=>{
      card=store.events(0).findLast(event=>event.kind==='chat.request')
      return card?.payload.state==='pending'
    })
    await call('chat.respond',first,{requestId:card?.payload.requestId,decision})
    assert.equal((await write).success,decision==='allow')
  }
  runtime.finish(thread)
  await call('chat.send',first,{text,composed:true})
  await packWait(()=>!!runtime.connections.get(thread)?.turn)
  assert.equal((await runtime.invoke(thread,'mirai_terminal',{id,operation:'read'})).success,false)
})

test('PACK-002 Inclui sessões abertas sem aba', async t => {
  const { call, scope, first, create, tool } = await fixture(t)
  const peer = await create()
  const peerTab: WorkspaceTab = { kind: 'session', target: peer }
  const firstTab: WorkspaceTab = { kind: 'session', target: first }
  const opened = await call('tabs.save', scope, { revision: 0, tabs: [firstTab, peerTab], selected: tabKey(peerTab) })
  await call('tabs.save', scope, { revision: opened.revision, tabs: [firstTab], selected: tabKey(firstTab) })
  assert.deepEqual((await call('tabs.read', scope)).tabs, [firstTab])
  await call('chat.send', first, { text: 'Consulte as sessões', displayLocale: 'pt-BR' })
  assert.deepEqual(JSON.parse(await tool(first, 'mirai_list_sessions')).sessions.find((e: Data) => e.id === peer.sessionId), {
    id: peer.sessionId, title: 'Sessão 2', available: true,
  })
  await call('session.rename', peer, { title: 'Pronta para revisão' })
  assert.deepEqual(JSON.parse(await tool(first, 'mirai_list_sessions')).sessions.find((e: Data) => e.id === peer.sessionId), {
    id: peer.sessionId, title: 'Pronta para revisão', available: true,
  })
})

test('PACK-018 Diretório lista apenas sessões comuns com ID título e disponibilidade', async t => {
  const runtime=packProviders()
  const {call,first,create,chats}=await fixture(t,{providers:runtime.providers})
  const ended=await create()
  await call('session.end',ended)
  await call('chat.send',first,{text:'Abrir o diretório'})
  const thread=chats.session(first).thread_id!
  runtime.connections.get(thread)!.receive(packTask(thread,'Subagente'))
  assert.deepEqual((await runtime.result(thread,'mirai_list_sessions')).sessions,[
    {id:first.sessionId,title:'Session 1',available:true},
    {id:ended.sessionId,title:'Session 2',available:false},
  ])
  assert.equal((await runtime.result(thread,'mirai_list_sessions',{name:'Subagente'})).status,'missing')
})

test('PACK-006 Sessão 2 ignora homônima externa', async t => {
  const { call, first, create, tool, sent } = await fixture(t)
  const unique = await create()
  const outside = (await call('workspace.create', env, { title: 'Outra', selection: [] })).target as Target
  await call('session.create', outside)
  await call('chat.send', first, { text: 'Localize', displayLocale: 'pt-BR' })
  sent.length = 0
  const result = JSON.parse(await tool(first, 'mirai_list_sessions', { name: '  sessa\u0303o 2 ' }))
  assert.equal(result.status, 'unique')
  assert.equal(result.destination.id, unique.sessionId)
  assert.deepEqual(sent, [])
})

test('PACK-007 Duas candidatas devolvem os IDs e zero envios', async t => {
  const { call, first, create, tool, sent, open } = await fixture(t)
  const a = await create(), b = await create()
  await call('session.rename', a, { title: 'Revisão' })
  await call('session.rename', b, { title: 'Revisão' })
  await call('session.end', b)
  const result = JSON.parse(await tool(first, 'mirai_list_sessions', { name: 'REVISÃO' }))
  assert.equal(result.status, 'ambiguous')
  assert.deepEqual(result.candidates.map((entry: Data) => [entry.id, entry.available]), [[a.sessionId, true], [b.sessionId, false]])
  assert.deepEqual(sent, [])
  assert.equal(open.mock.callCount(), 0)
})

test('PACK-008 Nome ausente gera zero tentativas', async t => {
  const runtime = packProviders()
  const { call, first, create, chats } = await fixture(t, { providers: runtime.providers })
  const peer = await create()
  await call('session.rename', peer, { title: 'Relatório contábil' })
  await call('chat.reconnect', first)
  const thread = chats.session(first).thread_id!
  for (const name of ['Relatório', 'relatorio-contabil', 'Relatório contabil', 'Relatório  contábil', 'Outro']) {
    const result = await runtime.result(thread, 'mirai_list_sessions', { name })
    assert.equal(result.status, 'missing')
    assert.ok(!JSON.stringify(result).includes(peer.sessionId!))
    assert.deepEqual(await runtime.invoke(thread, 'mirai_send_message', { name, text: 'Não entregar', operationId: name }), {
      success: false, text: appError('sessionDestinationNotFound').message,
    })
  }
  assert.deepEqual(runtime.sends, [])
  assert.deepEqual(runtime.opens, [thread])
})

function packProviders() {
  type ToolReply = { text: string; success: boolean }
  type Active = { receive: (event: ProviderEvent) => void; turn?: string; closed: boolean; tools: string[]; replies: Map<string, ToolReply> }
  const connections = new Map<string, Active>()
  const opens: string[] = []
  const sends: { thread: string; text: string; priority?: string; sessionMessage?: Content['sessionMessage'] }[] = []
  const providers: ProviderRegistry = { claude: (cwd, receive) => {
    const state: Active = { receive, closed: false, tools: [], replies: new Map() }
    return {
      get running() { return !!state.turn },
      open: async (thread, tools = []) => {
        const id = thread ?? randomUUID()
        opens.push(id)
        state.tools = tools.map(tool => String(tool.name))
        connections.set(id, state)
        return id
      },
      send: async (thread, { text, sessionMessage }, options) => {
        sends.push({ thread, text, priority: options?.priority, ...(sessionMessage && {sessionMessage}) })
        if (state.turn) throw Error('Turn already running')
        state.turn = randomUUID()
        receive({ kind: 'started', threadId: thread, turnId: state.turn, at: Date.now() })
        return state.turn
      },
      history: async () => [], models: async () => [], commands: async () => [], setModel: async () => {},
      setAccess: () => {},
      toolResult: (id, text, success) => { state.replies.set(String(id), { text, success }) },
      interrupt: async () => assert.fail('interrupted an active turn'), close: () => { state.closed = true },
    }
  } }
  function finish(thread: string, status: 'completed' | 'interrupted' = 'completed', lastAssistantUuid?: string) {
    const state = connections.get(thread)
    assert.ok(state?.turn && !state.closed)
    const turnId = state.turn
    state.turn = undefined
    state.receive({ kind: 'completed', threadId: thread, turnId, status, durationMs: 1, at: Date.now(), lastAssistantUuid })
  }
  async function invoke(thread: string, tool: string, args: Data = {}) {
    const state = connections.get(thread)
    assert.ok(state && !state.closed)
    assert.ok(state.tools.includes(tool), `expected published tool ${tool}`)
    const requestId = randomUUID()
    state.receive({ kind: 'tool', threadId: thread, turnId: state.turn, requestId, callId: requestId, tool, args })
    await packWait(() => state.replies.has(requestId))
    const reply = state.replies.get(requestId)!
    state.replies.delete(requestId)
    return reply
  }
  async function result(thread: string, tool: string, args?: Data) {
    const response = await invoke(thread, tool, args)
    assert.equal(response.success, true, response.text)
    return JSON.parse(response.text)
  }
  return { providers, opens, sends, finish, connections, invoke, result }
}

async function packWait(predicate: () => boolean) {
  for (let i = 0; i < 100 && !predicate(); i++) await new Promise(resolve => setTimeout(resolve, 10))
  assert.ok(predicate(), 'expected queue progress')
}

test('SESS-04 Destino ocupado recebe mensagens em ordem com o remetente correto', async t => {
  const runtime = packProviders()
  const { call, store, create, first, chats, tool } = await fixture(t, { providers: runtime.providers })
  const recipient = await create()
  await call('session.rename', first, { title: 'Pesquisa' })
  await call('chat.send', recipient, { text: 'Trabalho em andamento' })
  const thread = chats.session(recipient).thread_id!
  for (const [index, text] of ['Primeira', 'Segunda'].entries())
    await tool(first,'mirai_send_message',{id:recipient.sessionId,text,operationId:String(index)})
  const history = () => store.events(0).filter(e => e.kind === 'chat.message' && e.target.sessionId === recipient.sessionId)
  const sender = { sessionId: first.sessionId, title: 'Pesquisa' }
  assert.deepEqual(queued(store, recipient).map(item => [item.text, item.sender]), [['Primeira', sender], ['Segunda', sender]])
  assert.deepEqual(runtime.sends.map(s => [s.thread, s.text, s.priority]), [[thread, 'Trabalho em andamento', undefined]])
  runtime.finish(thread)
  await packWait(() => runtime.sends.length === 2)
  assert.deepEqual(queued(store, recipient).map(item => item.text), ['Segunda'])
  runtime.finish(thread)
  await packWait(() => runtime.sends.length === 3)
  assert.deepEqual(runtime.sends.map(s => [s.thread, s.text, s.priority, s.sessionMessage?.sender]), [
    [thread, 'Trabalho em andamento', undefined, undefined], [thread, 'Primeira', undefined, sender], [thread, 'Segunda', undefined, sender],
  ])
  assert.deepEqual(history().map(e => [e.payload.role, e.payload.text, e.payload.sender]), [
    ['user', 'Trabalho em andamento', undefined], ['session', 'Primeira', sender], ['session', 'Segunda', sender],
  ])
})

test('PACK-015 Repetir a operação após reconexão entrega uma vez', async t => {
  const runtime = packProviders()
  const { call, store, create, first, chats, db } = await fixture(t, { providers: runtime.providers })
  const recipient = await create()
  await call('chat.reconnect', first)
  const originThread = chats.session(first).thread_id!
  const originConnection = runtime.connections.get(originThread)!
  await call('chat.send', recipient, { text: 'Aguarde' })
  const thread = chats.session(recipient).thread_id!
  const request = { id: recipient.sessionId, text: 'Da sessão', operationId: 'same-call' }
  const send = () => runtime.result(originThread, 'mirai_send_message', request)
  const firstResult = await send()
  assert.deepEqual(firstResult, { accepted: true, queued: true, sessionId: recipient.sessionId })
  const waiting = queued(store, recipient)
  assert.equal(waiting.length, 1)
  const operation = waiting[0].operation
  chats.close()
  const reopened = new Store(db, env.environmentId)
  const restored = chatsFor(reopened, runtime.providers)
  try {
    await dispatch(reopened, command('chat.reconnect', first))
    assert.equal(originConnection.closed, true)
    assert.notEqual(runtime.connections.get(originThread), originConnection)
    assert.deepEqual(await send(), firstResult)
    assert.deepEqual(queued(reopened, recipient).map(row => [row.text, row.paused, row.sender?.sessionId]), [['Da sessão', true, first.sessionId]])
    await dispatch(reopened, command('chat.queue.resume', recipient))
    await packWait(() => runtime.sends.length === 2)
    await packWait(() => reopened.events(0).some(e =>
      e.operationId === operation && e.kind === 'chat.messageDelivery' && e.payload.state === 'delivered'))
    assert.deepEqual(await send(), { ...firstResult, delivery: 'delivered' })
    assert.deepEqual(runtime.sends.map(s => [s.thread, s.text]), [[thread, 'Aguarde'], [thread, 'Da sessão']])
    assert.equal(reopened.events(0).filter(e => e.kind === 'chat.message' && e.operationId === operation).length, 1)
    assert.deepEqual(queued(reopened, recipient), [])
  } finally { restored.close(); reopened.close() }
})

test('PACK-009 Revalida o alvo após mudança de conversa', async t => {
  const runtime = packProviders()
  const { call, store, create, first, chats, tool } = await fixture(t, { providers: runtime.providers })
  const recipient = await create()
  await call('chat.send', recipient, { text: 'Original' })
  const oldThread = chats.session(recipient).thread_id!
  await tool(first, 'mirai_send_message', { id: recipient.sessionId, text: 'Só na conversa original', operationId: 'pending' })
  const turn = runtime.connections.get(oldThread)?.turn
  assert.ok(turn)
  runtime.finish(oldThread, 'interrupted')
  chats.disconnectSession(recipient.sessionId!)
  store.sql.prepare('UPDATE chat_sessions SET thread_id=? WHERE id=?').run('conversa-substituída',recipient.sessionId!)
  assert.notEqual(chats.session(recipient).thread_id, oldThread)
  const homonym = await create()
  await call('session.rename', homonym, { title: chats.session(recipient).title })
  await call('chat.queue.resume', recipient)
  await packWait(() => queued(store, recipient).length === 0)
  assert.deepEqual(runtime.sends.map(s => [s.thread, s.text]), [[oldThread, 'Original']])
  assert.equal(store.events(0).findLast(e => e.kind === 'chat.messageDelivery')?.payload.state, 'unavailable')
})

test('PACK-010 Recusa ID externo e escopo global com acesso total', async t => {
  const { first, call, sent, tool, open } = await fixture(t, { accessMode: 'full-access' })
  const outside = (await call('workspace.create', env, { title: 'Sigilosa', selection: [] })).target as Target
  const foreign = (await call('session.create', outside)).target as Target
  await assert.rejects(tool(first, 'mirai_list_sessions', { scope: 'global' }), { issue: { code: 'sessionCommunicationActivityOnly', args: [] } })
  await assert.rejects(tool(first, 'mirai_send_message', { id: foreign.sessionId, text: 'fora', scope: 'global' }),
    { issue: { code: 'sessionCommunicationActivityOnly', args: [] } })
  for (const id of [foreign.sessionId, randomUUID()])
    await assert.rejects(tool(first, 'mirai_send_message', { id, text: 'fora' }), { issue: { code: 'sessionDestinationNotFound', args: [] } })
  assert.deepEqual(sent, [])
  assert.equal(open.mock.callCount(), 0)
})

test('SESS-07 Pedido e resultado chegam por mensagem e ambas as sessões continuam disponíveis', async t => {
  const {first,tool,store,chats}=await fixture(t)
  const {target:peer}=JSON.parse(await tool(first,'mirai_create_session',{title:'Revisora',operationId:'criar revisora'})) as {target:Target}
  await tool(first,'mirai_send_message',{id:peer.sessionId,text:'Revise este arquivo',operationId:'pedido'})
  await tool(peer,'mirai_send_message',{id:first.sessionId,text:'Revisão concluída',operationId:'resultado'})
  const delivered=()=>store.events(0,512).filter(event=>event.kind==='chat.message'&&event.payload.role==='session')
  await t.waitFor(()=>assert.equal(delivered().length,2))
  assert.deepEqual(delivered().map(event=>[event.target.sessionId,event.payload.text]),[
    [peer.sessionId,'Revise este arquivo'],[first.sessionId,'Revisão concluída'],
  ])
  const directory=JSON.parse(await tool(first,'mirai_list_sessions')).sessions as Data[]
  assert.deepEqual(directory.map(session=>[session.id,session.available]),[[first.sessionId,true],[peer.sessionId,true]])
  assert.equal(chats.session(first).ended_at,null)
  assert.equal(chats.session(peer).ended_at,null)
  assert.ok(!store.events(0).some(event=>/^(assignment|delegation)\./.test(event.kind) ||
    event.kind.startsWith('session.') && (event.payload.status==='completed' || 'delegationId' in event.payload)))
})

test('SESS-02 Nova sessão copia o modo efetivo e escolhe seus modos seguintes independentemente',async t=>{
  const runtime=packProviders()
  const {first,chats,call,path}=await fixture(t,{accessMode:'ask-for-approval',providers:runtime.providers})
  await call('chat.send',first,{text:'Turno em Pedir aprovação'})
  const thread=chats.session(first).thread_id!
  await call('session.setAccessMode',first,{accessMode:'full-access'})
  assert.equal(chats.session(first).next_access_mode,'full-access')
  const {target}=await runtime.result(thread,'mirai_create_session',{title:'Revisão',operationId:'revisao'}) as {target:Target}
  assert.notEqual(target.sessionId,first.sessionId)
  assert.equal(chats.session(target).cwd,path)
  assert.equal(chats.session(target).title,'Revisão')
  assert.equal(chats.session(target).provider,chats.session(first).provider)
  assert.equal(chats.session(target).accessMode,'ask-for-approval')
  runtime.finish(thread)
  await call('chat.send',first,{text:'Turno em Acesso total'})
  assert.equal(chats.session(first).accessMode,'full-access')
  assert.equal(chats.session(target).accessMode,'ask-for-approval')
  await call('session.setAccessMode',target,{accessMode:'full-access'})
  runtime.finish(thread)
  await call('session.setAccessMode',first,{accessMode:'ask-for-approval'})
  assert.equal(chats.session(target).accessMode,'full-access')
  assert.equal(chats.session(first).accessMode,'ask-for-approval')
})

test('SESS-03 Ferramentas de sessão listam criam e enviam apenas na atividade de origem',async t=>{
  const {first,tool,chats,call}=await fixture(t)
  const foreign=(await call('workspace.create',env,{title:'Outra',selection:[]})).target as Target
  const other=(await call('session.create',foreign)).target as Target
  await assert.rejects(tool(first,'mirai_create_session',{workspaceId:foreign.workspaceId,operationId:'foreign'}),
    {issue:{code:'sessionCommunicationActivityOnly',args:[]}})
  const {target}=JSON.parse(await tool(first,'mirai_create_session',{scope:'activity',operationId:'local'})) as {target:Target}
  assert.equal(chats.session(target).workspace,first.workspaceId)
  const sessions=JSON.parse(await tool(first,'mirai_list_sessions')).sessions as Data[]
  assert.deepEqual(sessions.map(session=>session.id),[first.sessionId,target.sessionId])
  await assert.rejects(tool(first,'mirai_send_message',{id:other.sessionId,text:'Fora',operationId:'foreign'}),
    {issue:{code:'sessionDestinationNotFound',args:[]}})
})

test('SESS-08 Repetir operações cria uma sessão e entrega uma mensagem',async t=>{
  const runtime=packProviders()
  const {first,tool,store,call,chats}=await fixture(t,{providers:runtime.providers})
  const create={title:'Criada uma vez',operationId:'idempotencia'}
  const firstResult=JSON.parse(await tool(first,'mirai_create_session',create)) as {target:Target}
  await call('session.setAccessMode',first,{accessMode:'ask-for-approval'})
  assert.deepEqual(JSON.parse(await tool(first,'mirai_create_session',create)),firstResult)
  await assert.rejects(tool(first,'mirai_create_session',{...create,title:'Outro conteúdo'}),
    {issue:{code:'operationKeyAlreadyUsedForADifferentRequest',args:[]}})
  await call('session.setAccessMode',first,{accessMode:'full-access'})
  const destination=firstResult.target
  await call('chat.send',destination,{text:'Bloqueia a fila enquanto a origem repete'})
  const thread=chats.session(destination).thread_id!
  const message={id:destination.sessionId,text:'entregar uma vez',operationId:'mensagem'}
  const send=()=>tool(first,'mirai_send_message',message)
  await Promise.all([send(),send(),send()])
  assert.deepEqual(queued(store,destination).map(item=>item.text),[message.text])
  runtime.finish(thread)
  await packWait(()=>store.events(0).some(e=>e.kind==='chat.messageDelivery'&&e.payload.state==='delivered'))
  runtime.finish(thread)
  assert.equal(JSON.parse(await send()).delivery,'delivered')
  assert.deepEqual(queued(store,destination),[])
  assert.equal(runtime.sends.filter(entry=>entry.thread===thread&&entry.text===message.text).length,1)
  assert.equal(store.events(0).filter(e=>e.kind==='chat.message'&&e.payload.text===message.text).length,1)
  assert.equal(store.events(0).filter(e=>e.kind==='session.opened').length,2)
})

test('PACK-012 Nome único entrega uma vez sem confirmação', async t => {
  const { first, call, create, chats, sent, tool } = await fixture(t)
  const target = await create()
  await call('session.rename', target, { title: 'Revisora' })
  const request = { name: 'revisora', text: 'O plano está pronto', operationId: 'one-delivery' }
  const result = JSON.parse(await tool(first, 'mirai_send_message', request))
  assert.equal(result.sessionId, target.sessionId)
  assert.equal(result.accepted, true)
  await packWait(() => sent.length === 1)
  await call('session.rename', target, { title: 'Outra revisora' })
  await tool(first, 'mirai_send_message', request)
  assert.deepEqual(sent, [{ thread: chats.session(target).thread_id, text: request.text }])
})

test('PACK-016 Alvo encerrado ou sem canal não recebe', async t => {
  const { first, call, chats, create, sent, tool } = await fixture(t)
  const target = await create()
  await call('session.end', target)
  const parent = chats.session(first)
  const app = await chats.connect(parent)
  chats['onEvent'](parent, app, packTask(parent.thread_id!, 'Pesquisa nativa'))
  assert.equal(JSON.parse(await tool(first, 'mirai_list_sessions', { name: 'Pesquisa nativa' })).status,'missing')
  const blocked = await create()
  t.mock.method(Claude.prototype, 'open', async () => { throw Error('no channel') })
  for (const id of [target.sessionId, blocked.sessionId])
    await assert.rejects(tool(first, 'mirai_send_message', { id, text: 'Não entregar' }),
      { issue: { code: 'sessionDestinationUnavailable', args: [] } })
  assert.deepEqual(sent, [])
})

test('PACK-017 Desempate envia apenas ao ID escolhido', async t => {
  const runtime = packProviders()
  const { first, call, create, chats, store } = await fixture(t, { providers: runtime.providers })
  const a = await create(), b = await create()
  await call('session.rename', a, { title: 'Destino' })
  await call('session.rename', b, { title: 'Destino' })
  await call('chat.reconnect', first)
  const thread = chats.session(first).thread_id!
  const request = { text: 'Só a escolhida', operationId: 'chosen' }
  const ambiguous = await runtime.result(thread, 'mirai_send_message', { ...request, name: 'Destino' })
  assert.deepEqual(ambiguous.candidates.map((candidate: Data) => candidate.id), [a.sessionId, b.sessionId])
  assert.deepEqual([...runtime.sends], [])
  const result = await runtime.result(thread, 'mirai_send_message', { ...request, id: b.sessionId })
  assert.equal(result.sessionId, b.sessionId)
  await packWait(() => runtime.sends.length === 1)
  assert.equal(chats.session(a).thread_id, null)
  const delivered = [[chats.session(b).thread_id, request.text]]
  assert.deepEqual(runtime.sends.map(send => [send.thread, send.text]), delivered)

  const retry = { text: 'O alvo precisa continuar na atividade', operationId: 'scope-changed' }
  const choices = await runtime.result(thread, 'mirai_send_message', { ...retry, name: 'Destino' })
  assert.equal(choices.status, 'ambiguous')
  assert.deepEqual(choices.candidates.map((candidate: Data) => candidate.id), [a.sessionId, b.sessionId])
  const outside = (await call('workspace.create', env, { title: 'Outra atividade', selection: [] })).target as Target
  // Simulate the scope changing after the tool returned its choices.
  assert.equal(store.sql.prepare('UPDATE chat_sessions SET workspace=? WHERE id=?')
    .run(outside.workspaceId!, a.sessionId!).changes, 1)
  const moved = { ...a, workspaceId: outside.workspaceId }
  assert.deepEqual(await runtime.invoke(thread, 'mirai_send_message', { ...retry, id: a.sessionId }), {
    success: false, text: appError('sessionDestinationNotFound').message,
  })
  assert.deepEqual(runtime.opens, [thread, chats.session(b).thread_id])
  assert.equal(chats.session(moved).thread_id, null)
  assert.deepEqual(queued(store, moved), [])
  assert.deepEqual(queued(store, b), [])
  assert.deepEqual(runtime.sends.map(send => [send.thread, send.text]), delivered)
})

test('PACK confirmação perdida consulta o histórico antes de confirmar a entrega', async t => {
  const { first, create, chats, store, tool } = await fixture(t)
  const recipient = await create()
  const pool: string[] = []
  const prompt = 'Confirmação perdida'
  let proof = false
  t.mock.method(Claude.prototype, 'send', async (_thread: string, content: Parameters<Claude['send']>[1]) => {
    pool.push(providerMessageText(content))
    throw Error('lost confirmation')
  })
  t.mock.method(Claude.prototype, 'history', async () => proof ? [{
    id: 'turn', status: 'completed', items: [{ type: 'userMessage', content: [{ type: 'text', text: pool[0] }] }],
  }] : [])
  const request = { id: recipient.sessionId, text: prompt, operationId: 'lost' }
  await tool(first, 'mirai_send_message', request)
  const status = () => store.events(0).findLast(e => e.kind === 'chat.messageDelivery')?.payload.state
  await packWait(() => status() === 'uncertain')
  assert.equal(JSON.parse(await tool(first, 'mirai_send_message', request)).delivery, 'uncertain')
  proof = true
  await chats.reconnect(recipient)
  assert.equal(status(), 'delivered')
  assert.equal(pool.length, 1)
  assert.match(pool[0], /Confirmação perdida$/)
})

function approvalCard(store: Store, target: Target) {
  const card = store.events(0).findLast(event => event.kind === 'chat.request' && event.target.sessionId === target.sessionId)
  assert.ok(card && card.payload.state === 'pending')
  return card.payload.requestId
}

test('APROV-03 Permitir uma vez executa a chamada e a repetição pede aprovação',async t=>{
  const {store,call,first,path,tool}=await fixture(t,{accessMode:'ask-for-approval'})
  const file = join(path,'dados.csv')
  writeFileSync(file,'original')
  const args = {operation:'write',path:'dados.csv',content:'editado'}
  const firstCall = tool(first,'mirai_file',args)
  const firstCard=approvalCard(store,first)
  assert.equal(readFileSync(file,'utf8'),'original')
  await call('chat.respond',first,{requestId:firstCard,decision:'allow'})
  await firstCall
  assert.equal(readFileSync(file,'utf8'),'editado')
  const repeat=assert.rejects(tool(first,'mirai_file',{...args,content:'recusado'}),/Aprovação negada/)
  const secondCard=approvalCard(store,first)
  assert.notEqual(secondCard,firstCard)
  await call('chat.respond',first,{requestId:secondCard,decision:'deny'})
  await repeat
  assert.equal(readFileSync(file,'utf8'),'editado')
})

test('APROV-06 Permitir terminal na sessão aceita executáveis e argumentos diferentes',async t=>{
  const {store,call,first,tool,path}=await fixture(t,{accessMode:'ask-for-approval'})
  const windows=process.platform==='win32'
  const pending=tool(first,'mirai_exec',{command:windows?'echo inicial':"printf '%s' inicial"})
  await call('chat.respond',first,{requestId:approvalCard(store,first),decision:'allowSession'})
  assert.equal(JSON.parse(await pending).stdout.trim(),'inicial')
  assert.equal(JSON.parse(await tool(first,'mirai_exec',{command:windows?'echo segundo':"printf '%s' segundo"})).stdout.trim(),'segundo')
  assert.equal(JSON.parse(await tool(first,'mirai_exec',{command:windows?'cd':'pwd'})).stdout.trim(),path)
  assert.equal(store.events(0).filter(event=>event.kind==='chat.request' && event.payload.state==='pending').length,1)
})

test('Ferramenta local lê lista e busca conteúdo fora da atividade sem cartão',async t=>{
  const {store,first,dir,tool}=await fixture(t,{accessMode:'ask-for-approval'})
  const path=join(dir,'externo.txt')
  writeFileSync(path,'primeira linha\ntexto a localizar\n')
  assert.match(JSON.parse(await tool(first,'mirai_file',{operation:'read',path})).content,/primeira linha/)
  assert.ok(JSON.parse(await tool(first,'mirai_file',{operation:'list',path:dir})).entries.some((entry:Data)=>entry.name==='externo.txt'))
  assert.deepEqual(JSON.parse(await tool(first,'mirai_file',{operation:'search',path,query:'localizar'})).matches,
    [{line:2,text:'texto a localizar'}])
  assert.ok(!store.events(0).some(event=>event.kind==='chat.request'))
})

test('APROV-07 Permitir ferramenta na sessão não aprova outra ferramenta',async t=>{
  const {store,chats,call,first,create}=await fixture(t,{accessMode:'ask-for-approval'})
  const peer=await create({accessMode:'ask-for-approval'})
  const edit=(target:Target,tool:string,path:string)=>chats.requests.authorize(target,{kind:'approval',tool,input:{path}})
  const prompt=edit(first,'Edit','um.txt')
  await call('chat.respond',first,{requestId:approvalCard(store,first),decision:'allowSession'})
  assert.equal((await prompt).decision,'allowSession')
  assert.equal((await edit(first,'Edit','outro.txt')).decision,'allow')
  for(const [target,tool] of [[first,'Bash'],[peer,'Edit']] as const){
    const waiting=edit(target,tool,'outro.txt')
    await call('chat.respond',target,{requestId:approvalCard(store,target),decision:'deny'})
    assert.equal((await waiting).decision,'deny')
  }
})

test('APROV-08 Concessão sobrevive a fechar a aba e reiniciar o Mirai',async t=>{
  const {store,db,chats,call,scope,first}=await fixture(t,{accessMode:'ask-for-approval'})
  const ask={kind:'approval',tool:'Write',input:{path:'dados.csv'}} as const
  const waiting=chats.requests.authorize(first,ask)
  await call('chat.respond',first,{requestId:approvalCard(store,first),decision:'allowSession'})
  assert.equal((await waiting).decision,'allowSession')
  const tabs=await call('tabs.read',scope)
  await call('tabs.save',scope,{revision:tabs.revision,tabs:[],selected:null})
  assert.deepEqual((await call('tabs.read',scope)).tabs,[])
  const reopened=new Store(db,env.environmentId)
  const reloaded=chatsFor(reopened,fixtureProviders())
  try{
    assert.equal((await reloaded.requests.authorize(first,ask)).decision,'allow')
  }finally{reloaded.close();reopened.close()}
})

test('APROV-09 Encerrar ou efetivar outro modo limpa concessões da sessão',async t=>{
  const runtime=packProviders()
  const {store,chats,call,first}=await fixture(t,{accessMode:'ask-for-approval',providers:runtime.providers})
  const ask={kind:'approval',tool:'Write',input:{}} as const
  const choose=async(decision:'allowSession'|'deny')=>{
    const waiting=chats.requests.authorize(first,ask)
    await call('chat.respond',first,{requestId:approvalCard(store,first),decision})
    assert.equal((await waiting).decision,decision)
  }
  await choose('allowSession')
  await call('chat.send',first,{text:'Primeiro turno'})
  const thread=chats.session(first).thread_id!
  await packWait(()=>!!runtime.connections.get(thread)?.turn)
  await call('session.setAccessMode',first,{accessMode:'full-access'})
  assert.equal((await chats.requests.authorize(first,ask)).decision,'allow')
  assert.equal(store.sql.prepare('SELECT COUNT(*) AS total FROM session_tool_grants').get()?.total,1)
  runtime.finish(thread)
  await call('chat.send',first,{text:'Mudança efetiva'})
  await packWait(()=>!!runtime.connections.get(thread)?.turn)
  assert.equal(chats.session(first).accessMode,'full-access')
  assert.equal(store.sql.prepare('SELECT COUNT(*) AS total FROM session_tool_grants').get()?.total,0)
  runtime.finish(thread)
  await call('session.setAccessMode',first,{accessMode:'ask-for-approval'})
  await choose('allowSession')
  await call('session.end',first)
  await call('session.resume',first)
  await choose('deny')
})

test('APROV-10 Cancelar antes da decisão impede a execução e a concessão tardia',async t=>{
  const {store,chats,call,first,path,tool}=await fixture(t,{accessMode:'ask-for-approval'})
  const waiting=assert.rejects(tool(first,'mirai_file',{operation:'write',path:'cancelado.txt',content:'cancele'}),/Aprovação negada/)
  const requestId=approvalCard(store,first)
  await call('chat.stop',first)
  await waiting
  assert.throws(()=>readFileSync(join(path,'cancelado.txt')),{code:'ENOENT'})
  await assert.rejects(call('chat.respond',first,{requestId,decision:'allowSession'}),/respondid/)
  const signal=AbortSignal.abort()
  assert.equal((await chats.requests.authorize(first,{kind:'approval',tool:'Bash',access:'terminal',input:{},signal})).decision,'expired')
  assert.equal(store.sql.prepare('SELECT COUNT(*) AS total FROM session_tool_grants').get()?.total,0)
})

test('SESS-05 Destino em Acesso total aguarda aprovação inclusive após troca de modo na fila', async t=>{
  const runtime=packProviders()
  const {call,store,chats,first,create,tool}=await fixture(t,{accessMode:'ask-for-approval',providers:runtime.providers})
  const full=await create({title:'Destino total',accessMode:'full-access'})
  const peer=await create({accessMode:'ask-for-approval'})
  await call('session.rename',peer,{title:'Destino na fila'})
  const message=(target:Target,text:string)=>tool(first,'mirai_send_message',{id:target.sessionId,text,operationId:text})
  const pending = () => store.events(0).findLast(e=>e.kind==='chat.request'&&e.target.sessionId===first.sessionId)?.payload
  await message(full,'Recusar este')
  await packWait(()=>pending()?.state==='pending')
  const denial=approvalCard(store,first)
  assert.equal(runtime.sends.length,0)
  await call('chat.respond',first,{requestId:denial,decision:'deny'})
  await packWait(()=>queued(store,full).length===0)
  const rejected=JSON.parse(await message(full,'Recusar este'))
  assert.equal(rejected.delivery,'denied')
  assert.equal(runtime.sends.length,0)

  await call('chat.send',peer,{text:'Turno em andamento'})
  const thread=chats.session(peer).thread_id!
  await message(peer,'Aprovar este')
  await packWait(()=>queued(store,peer).length===1)
  assert.equal(pending()?.requestId,denial)
  await call('session.setAccessMode',peer,{accessMode:'full-access'})
  runtime.finish(thread)
  await packWait(()=>pending()?.state==='pending')
  assert.equal(runtime.sends.length,1)
  assert.deepEqual(pending()?.input,{destination:'Destino na fila',sessionId:peer.sessionId,text:'Aprovar este'})
  await call('chat.respond',first,{requestId:approvalCard(store,first),decision:'allow'})
  await packWait(()=>runtime.sends.length===2)
  assert.equal(chats.session(peer).accessMode,'full-access')
  assert.deepEqual(runtime.sends.map(entry=>entry.text),['Turno em andamento','Aprovar este'])
  assert.equal(queued(store,peer).length,0)
})

test('SESS-06 Envio entre modos iguais ou para Pedir aprovação segue direto',async t=>{
  const runtime=packProviders()
  const {store,first,create,tool}=await fixture(t,{accessMode:'ask-for-approval',providers:runtime.providers})
  const ask=await create({accessMode:'ask-for-approval'})
  const full=await create({accessMode:'full-access'})
  const anotherFull=await create({accessMode:'full-access'})
  for(const [origin,destination,text] of [[first,ask,'Pergunta'],[full,first,'Resultado'],[full,anotherFull,'Entre totais']] as const){
    await tool(origin,'mirai_send_message',{id:destination.sessionId,text,operationId:text})
  }
  await packWait(()=>runtime.sends.length===3)
  assert.deepEqual(runtime.sends.map(entry=>entry.text),['Pergunta','Resultado','Entre totais'])
  assert.ok(!store.events(0).some(event=>event.kind==='chat.request'))
})

function favoriteStorage(){
  const values=new Map<string,string>()
  return {getItem:(key:string)=>values.get(key)??null,setItem:(key:string,value:string)=>{values.set(key,value)}}
}

test('PKT18 favoritos persistem no perfil e não se confundem entre agentes',()=>{
  const profile=favoriteStorage(),other=favoriteStorage()
  const model={provider:'codex' as const,value:'shared',displayName:'Shared',description:''}
  saveModelFavorite(profile,model)
  assert.deepEqual([...readModelFavorites(profile)],[modelKey(model)])
  assert.equal(readModelFavorites(other).size,0)
  saveModelFavorite(profile,{...model,provider:'claude'})
  saveModelFavorite(profile,model)
  assert.deepEqual([...readModelFavorites(profile)],[modelKey({...model,provider:'claude'})])
})

test('PKT18 catálogo indisponível conserva o favorito e abre Todos até voltar',()=>{
  const profile=favoriteStorage(),model={provider:'codex' as const,value:'favorite',displayName:'Favorite',description:''}
  saveModelFavorite(profile,model)
  const favorites=readModelFavorites(profile)
  assert.equal(initialPickerFilter([],favorites),'all')
  assert.equal(initialPickerFilter([{...model,provider:'claude'}],favorites),'all')
  assert.equal(initialPickerFilter([model],readModelFavorites(profile)),'favorites')
})

test('MIRAI-SESSION-VIEW T20 projeta sessões por ambiente e atividade',async t=>{
  const {store,first,create,call,scope}=await fixture(t)
  const closed=await create()
  const task=(target:Target,taskId:string,state:string,description:string)=>{
    store.append(command('provider.event',target),'chat.task',{taskId,state,description,at:1,startedAt:1})
  }
  task(first,'finish','running','Terminando')
  task(first,'finish','completed','Terminou')
  task(first,'active','running','Em execução')
  task(closed,'old','completed','Histórico encerrado')
  await call('session.end',closed)
  const original=store.events(0)
  const copy=original.filter(event=>event.target.sessionId===first.sessionId).map(event=>({...event,
    target:{...event.target,environmentId:'secondary'},
    payload:event.kind==='chat.task'?{...event.payload,description:'Outro ambiente'}:event.payload}))
  const secondary={...scope,environmentId:'secondary'}
  const groups=(events=original)=>projectActivitySessionGroups(
    [...projectSessions(events),...projectSessions(copy)],[...events,...copy])

  await t.test('isola o mesmo ID de atividade e sessão em outro ambiente',()=>{
    const result=groups()
    assert.equal(result.size,2)
    assert.deepEqual(result.get(stripKey(secondary))?.open.map(session=>session.target.environmentId),['secondary'])
    assert.equal(result.get(stripKey(secondary))?.tasks.get(sessionKey({...first,environmentId:'secondary'}))?.[0]?.description,'Outro ambiente')
    assert.equal(result.get(stripKey(scope))?.tasks.get(sessionKey(first))?.[0]?.description,'Terminou')
  })

  await t.test('separa encerradas e conserva seu histórico de subagentes',()=>{
    const group=groups().get(stripKey(scope))
    assert.deepEqual(group?.open.map(session=>session.target.sessionId),[first.sessionId])
    assert.deepEqual(group?.ended.map(session=>session.target.sessionId),[closed.sessionId])
    assert.deepEqual(group?.tasks.get(sessionKey(closed))?.map(task=>[task.description,task.state]),[['Histórico encerrado','completed']])
    assert.equal(group?.running,1)
  })

  await t.test('navegação de aba independe de sessões agrupadas e trabalho em execução',()=>{
    const before=groups()
    store.append(command('tabs.select',scope),'tabs.changed',{selected:tabKey({kind:'session',target:first})})
    assert.deepEqual(groups(store.events(0)),before)
  })
})

test('MIRAI-SESSION-VIEW CMD-06 retira os três atalhos próprios',async t=>{
  const {call,scope,first,create,store,chats,catalogues,sent}=await nativeCommandFixture(t)
  const ended=await create()
  await call('chat.send',ended,{text:'Conversa anterior da atividade'})
  await call('session.end',ended)
  const names=['new','clear','resume']
  catalogues.claude=async()=>[]
  assert.deepEqual((await call('chat.commands',first,{connect:false})).commands,[])
  assert.deepEqual((await call('chat.commands',first)).commands,[])
  await call('chat.send',first,{text:'Conversa em andamento'})
  const thread=chats.session(first).thread_id
  assert.ok(thread)
  const endedAt=chats.session(ended,true).ended_at
  const endedThread=chats.session(ended,true).thread_id
  assert.ok(endedAt&&endedThread)
  const originalHistory=store.events(0).filter(event=>event.kind==='chat.message')
  const tabs=await call('tabs.read',scope)
  const resets=store.events(0).filter(event=>event.kind==='session.reset')
  const originalSends=sent.length

  await call('chat.send',first,{text:'/new'})
  for(const name of ['clear','resume']){
    assert.deepEqual(await call('chat.send',first,{text:'/'+name}),{
      route:'terminal',confirmation:{target:first,provider:'claude'},
    })
  }
  assert.deepEqual(sent.slice(originalSends),[{provider:'claude',thread,text:'/new',route:'text'}])
  assert.deepEqual(store.events(0).filter(event=>event.kind==='chat.message').map(event=>event.payload.text),
    [...originalHistory.map(event=>event.payload.text),'/new'])
  assert.equal(liveTerminalCount(store),0)

  catalogues.claude=async()=>names.map(name=>({name,description:'Nativo '+name,argumentHint:''}))
  assert.deepEqual((await call('chat.commands',first)).commands,await catalogues.claude())
  for(const name of names)await call('chat.send',first,{text:'/'+name})
  assert.deepEqual(sent.slice(originalSends+1),names.map(name=>({provider:'claude',thread,text:'/'+name,route:'native'})))
  assert.equal(chats.session(first).thread_id,thread)
  assert.equal(chats.session(first).conversation,first.conversationId)
  assert.equal(chats.session(ended,true).thread_id,endedThread)
  assert.equal(chats.session(ended,true).ended_at,endedAt)
  assert.deepEqual(await call('tabs.read',scope),tabs)
  assert.deepEqual(store.events(0).filter(event=>event.kind==='session.reset'),resets)
  assert.deepEqual(store.events(0).filter(event=>event.kind==='chat.message').slice(0,originalHistory.length),originalHistory)
})

test('MIRAI-SESSION-VIEW T26 lê catálogo enquanto a conexão reserva o primeiro ID',async t=>{
  const {call,first}=await nativeCommandFixture(t)
  let reserve!:()=>void
  const reserved=new Promise<void>(resolve=>{reserve=resolve})
  t.mock.method(Claude.prototype,'open',async()=>{
    await reserved
    return 'first-native-command-thread'
  })
  const firstRead=call('chat.commands',first)
  const duplicate=call('chat.commands',first)
  reserve()
  const [original,current]=await Promise.all([firstRead,duplicate])
  assert.equal((original.context as Data).threadId,'first-native-command-thread')
  assert.deepEqual(current.context,original.context)
  assert.deepEqual(current.commands,original.commands)
})

async function acpxContinuity(t:TestContext){
  const profiles=mkdtempSync(join(tmpdir(),'mirai-acpx-profiles-'))
  t.after(()=>rm(profiles,{recursive:true,force:true,maxRetries:5,retryDelay:100}))
  const terminalMessages=[{id:'terminal-prompt',role:'user' as const,text:'Pergunta no terminal',at:10},
    {id:'terminal-answer',role:'assistant' as const,text:'Resposta no terminal',at:20}]
  const profile=(provider:string)=>join(profiles,provider+'.jsonl')
  const terminalProfile=(provider:string)=>join(profiles,provider+'-terminal.json')
  const lateReceipts=new Map<string,{id:string;text:string}>()
  const sent=(provider:string):string[]=>existsSync(profile(provider))?
    readFileSync(profile(provider),'utf8').trim().split('\n').filter(Boolean).map(line=>JSON.parse(line)):[]
  const ready=(provider:string)=>writeFileSync(profile(provider),'')
  const providers:ProviderRegistry={terminalProviders:['claude']}
  for(const provider of ['claude','copilot'] as const){
    providers[provider]=(cwd,emit,permissions)=>{
      const program={binary:process.execPath,command:process.execPath,prefix:[],cwd,processCwd:cwd,env:process.env,fromWindows:false}
      const app=new AcpxConversation(cwd,provider,emit,()=>({
        cwd,program,argv:[process.execPath,resolve('apps/service/test/fixtures/acpx-agent.mjs')],
        env:{MIRAI_FIXTURE_ACPX_ID:'saved-'+provider,MIRAI_FIXTURE_ACPX_LOG:profile(provider)},
      }),permissions)
      const history=app.history.bind(app)
      return Object.assign(app,{
        history:async(thread:string)=>{
          const recorded=await history(thread), receipt=lateReceipts.get(thread)
          return receipt?[...recorded,{id:receipt.id,status:'completed',items:[{type:'userMessage',
            content:[{type:'text',text:receipt.text}]}]}]:recorded
        },
        prepareTerminal:async({threadId}:SessionTerminalContext)=>{
          const origin={provider,threadId,profile:profile(provider),cwd,checkpoint:null}
          const script=[
            'process.stdout.write("\\x1b[?2004h❯");process.stdin.resume()',
            'process.stdin.on("data",()=>{require("node:fs").writeFileSync(process.argv[1],process.argv[2]);process.exit(0)})',
          ].join(';')
          return {origin,args:['-e',script,terminalProfile(provider),JSON.stringify(terminalMessages)],program}
        },
        readTerminalHistory:async(origin:SessionViewOrigin)=>{
          assert.deepEqual([origin.profile,origin.threadId,origin.cwd],[profile(provider),'saved-'+provider,cwd])
          const messages=existsSync(terminalProfile(provider))?JSON.parse(readFileSync(terminalProfile(provider),'utf8')):[]
          return {...origin,since:origin.checkpoint,complete:true,messages,checkpoint:messages.length?{id:messages.at(-1).id}:null}
        },
      })
    }
  }
  const f=await fixture(t,{providers})
  const reopen=async(...targets:Target[])=>{
    for(const target of targets)await f.chats.disconnectSession(target.sessionId!)
    await f.chats.close()
    closeTerminals(f.store)
    f.store.close()
    const store=new Store(f.db,env.environmentId),chats=chatsFor(store,providers)
    const close=async()=>{
      for(const target of targets)await chats.disconnectSession(target.sessionId!)
      await chats.close()
      store.close()
    }
    return {store,chats,close,call:(action:string,target:Target,payload:Data={})=>dispatch(store,command(action,target,payload))}
  }
  const history=(target=f.first)=>f.store.events(0).filter(event=>event.target.conversationId===target.conversationId)
  const send=async(text:string,target=f.first)=>{
    const count=history(target).filter(event=>event.kind==='turn.completed').length
    await f.call('chat.send',target,{text})
    await t.waitFor(()=>assert.equal(history(target).filter(event=>event.kind==='turn.completed').length,count+1),{timeout:20000})
  }
  const enter=async()=>{
    const result=await f.call('session.viewTerminal',f.first,{confirmedPolicy:true,confirmation:{target:f.first,provider:'claude'}})
    assert.equal(result.view,'terminal')
    assert.equal(readSessionView(f.store,f.first.sessionId!)?.profile,profile('claude'))
    return String(result.terminalId)
  }
  return {...f,send,history,enter,sent,ready,providers,reopen,lateReceipts}
}

function acpxAnswers(store:Store,target:Target){
  return store.events(0).filter(event=>event.target.conversationId===target.conversationId&&event.kind==='chat.item'&&
    event.payload.kind==='text'&&event.payload.streaming===false).map(event=>event.payload)
}

test('ACPX-05 serviço injeta a mensagem escolhida e drena a fila em ordem',{timeout:50000},async t=>{
  const f=await acpxContinuity(t)
  await f.call('chat.send',f.first,{text:'hold'})
  await t.waitFor(()=>assert.ok(f.history().some(event=>event.kind==='chat.item'&&event.payload.text==='held')),{timeout:10000})
  const active=f.history().find(event=>event.kind==='turn.started')?.target.turnId
  for(const text of ['fila A','agora','fila B'])await f.call('chat.send',f.first,{text})
  const waiting=queued(f.store,f.first)
  assert.deepEqual(waiting.map(item=>item.text),['fila A','agora','fila B'])
  assert.deepEqual(f.sent('claude'),['hold'])
  await f.call('chat.queue.sendNow',f.first,{id:waiting[1].id})
  await t.waitFor(()=>assert.equal(f.history().filter(event=>event.kind==='turn.completed').length,3),{timeout:20000})
  const steered=f.history().filter(event=>event.kind==='chat.item'&&String(event.payload.text).includes('steered: agora'))
  assert.ok(steered.length>0&&steered.every(event=>event.target.turnId===active))
  assert.deepEqual(f.sent('claude'),['hold','fila A','fila B'])
  assert.deepEqual(queued(f.store,f.first),[])
})

test('ACPX-06 serviço recupera a última configuração após reiniciar',{timeout:50000},async t=>{
  const f=await acpxContinuity(t)
  await f.send('Antes da escolha')
  const choice={provider:'claude',model:'model-b',effort:'high'}
  assert.deepEqual(await f.call('chat.configure',f.first,choice),choice)
  const reopened=await f.reopen(f.first)
  try{
    await reopened.call('chat.send',f.first,{text:'choices'})
    await t.waitFor(()=>assert.deepEqual(acpxAnswers(reopened.store,f.first).map(item=>item.text),
      ['fixture: Antes da escolha','model-b high']),{timeout:15000})
    assert.equal(reopened.chats.session(f.first).thread_id,'saved-claude')
  }finally{await reopened.close()}
})

test('ACPX-POL-02 serviço devolve respostas distintas e omite o opcional vazio',{timeout:50000},async t=>{
  const f=await acpxContinuity(t),second=await f.create({provider:'copilot'})
  const targets=[f.first,second]
  for(const target of targets)await f.call('chat.send',target,{text:'form-optional'})
  const pending=(target:Target)=>f.history(target).find(event=>event.kind==='chat.request'&&event.payload.state==='pending')
  await t.waitFor(()=>assert.ok(targets.every(pending)),{timeout:12000})
  const requests=targets.map(target=>pending(target)!.payload.requestId)
  assert.notEqual(requests[0],requests[1])
  await assert.rejects(f.call('chat.respond',second,{requestId:requests[0],answers:{format:'json'}}))
  await assert.rejects(f.call('chat.respond',f.first,{requestId:requests[0],answers:{suffix:'csv'}}))
  await f.call('chat.respond',second,{requestId:requests[1],answers:{format:'text',suffix:'log'}})
  await f.call('chat.respond',f.first,{requestId:requests[0],answers:{format:'json',suffix:[]}})
  await t.waitFor(()=>assert.deepEqual(targets.map(target=>acpxAnswers(f.store,target).map(item=>JSON.parse(String(item.text)))),
    [[{action:'accept',content:{format:'json'}}],[{action:'accept',content:{format:'text',suffix:'log'}}]]),{timeout:15000})
})

test('ACPX-POL-03 serviço autoriza a atividade de origem e recusa outro worktree',{timeout:50000},async t=>{
  const f=await acpxContinuity(t)
  await f.call('session.setAccessMode',f.first,{accessMode:'ask-for-approval'})
  const other=await f.call('workspace.create',env,{title:'Outra atividade',selection:[]})
  const local=f.checkout(),outside=f.checkout('Pronta',(other.target as Target).workspaceId!,String(other.path))
  const insideFile=join(local.cwd,'proof.txt'),outsideFile=join(outside.cwd,'proof.txt')
  writeFileSync(insideFile,'origem')
  writeFileSync(outsideFile,'outra atividade')
  await f.call('chat.send',f.first,{text:`scoped-file ${local.tree} ${outside.tree}`})
  const pending=()=>f.history().filter(event=>event.kind==='chat.request'&&event.payload.state==='pending')
  await t.waitFor(()=>assert.equal(pending().length,1),{timeout:15000})
  assert.equal((pending()[0].payload.input as Data).path,insideFile)
  assert.equal(readFileSync(insideFile,'utf8'),'origem')
  await f.call('chat.respond',f.first,{requestId:pending()[0].payload.requestId,decision:'allow'})
  await t.waitFor(()=>assert.equal(acpxAnswers(f.store,f.first).length,1),{timeout:15000})
  const result=JSON.parse(String(acpxAnswers(f.store,f.first)[0].text))
  assert.match(result.outside.content[0].text,/atividade/i)
  assert.equal(result.outside.isError,true)
  assert.equal(result.inside.isError,false)
  assert.equal(readFileSync(insideFile,'utf8'),'escrita autorizada')
  assert.equal(readFileSync(outsideFile,'utf8'),'outra atividade')
})

function seedAcpxConversation(f:Awaited<ReturnType<typeof acpxContinuity>>){
  f.store.sql.prepare('UPDATE chat_sessions SET thread_id=? WHERE id=?').run('saved-claude',f.first.sessionId!)
  f.store.append(command('chat.send',f.first),'chat.message',{role:'user',text:'Antes da atualização'})
}

test('ACPX-HIS-01 reabre perfil anterior com histórico e ID original',{timeout:65000},async t=>{
  const f=await acpxContinuity(t)
  seedAcpxConversation(f)
  f.ready('claude')
  const reopened=new Store(f.db,env.environmentId)
  const service=chatsFor(reopened,f.providers)
  try {
    assert.ok(reopened.events(0).some(event=>event.payload.text==='Antes da atualização'))
    assert.equal((await dispatch(reopened,command('chat.reconnect',f.first))).connected,true)
    await dispatch(reopened,command('chat.send',f.first,{text:'Depois da atualização'}))
    await t.waitFor(()=>assert.ok(reopened.events(0).some(event=>event.kind==='turn.completed'&&event.payload.status==='completed')),
      {timeout:20000})
    assert.equal(service.session(f.first).thread_id,'saved-claude')
    assert.equal(f.sent('claude').filter(text=>text.endsWith('Depois da atualização')).length,1)
  } finally {await service.close();reopened.close()}
})

test('ACPX-HIS-02 preserva histórico quando o vínculo não retoma',{timeout:50000},async t=>{
  const f=await acpxContinuity(t)
  seedAcpxConversation(f)
  await assert.rejects(f.call('chat.reconnect',f.first))
  assert.equal(f.chats.session(f.first).thread_id,'saved-claude')
  assert.ok(f.history().some(event=>event.kind==='provider.intervention'))
  assert.ok(f.history().some(event=>event.payload.text==='Antes da atualização'))
  assert.equal(f.sent('claude').length,0)
})

test('ACPX-HIS-03 entrega a passagem confirmada com recibo na mesma conversa',{timeout:65000},async t=>{
  const f=await acpxContinuity(t)
  await f.send('Pergunta inicial')
  const handoff=await f.call('handoff.prepare',f.first,{provider:'copilot',model:'model-a'})
  const confirm=await f.call('handoff.confirm',f.first,{id:handoff.id,mode:'history'})
  assert.equal(confirm.state,'delivered')
  assert.equal(f.chats.session(f.first).thread_id,'saved-copilot')
  const record=f.store.sql.prepare('SELECT turn_id,receipt FROM agent_handoffs WHERE id=?').get(String(handoff.id))
  assert.equal(typeof record?.turn_id,'string')
  assert.equal(record?.receipt,`turn:${record?.turn_id}`)
  const passage=f.sent('copilot').filter(text=>text.startsWith(`Mirai handoff ${handoff.id}\n`))
  assert.equal(passage.length,1)
  assert.deepEqual(JSON.parse(passage[0].split('\n').at(-1)!).map((item:Data)=>[item.role,item.text]),
    [['user','Pergunta inicial'],['claude','fixture: Pergunta inicial']])
  const connection=await f.chats.connectedProvider(f.first.sessionId!)
  assert.ok(connection)
  const turns=await connection.history('saved-copilot')
  assert.deepEqual(turns.find(turn=>turn.id===record?.turn_id)?.items,
    [{type:'userMessage',content:[{type:'text',text:passage[0]}]}])
  await f.send('Continuação da conversa')
  assert.deepEqual(acpxAnswers(f.store,f.first).map(item=>[item.provider,item.text]),
    [['claude','fixture: Pergunta inicial'],['copilot','fixture: Continuação da conversa']])
  assert.equal(f.sent('copilot').filter(text=>text.startsWith(`Mirai handoff ${handoff.id}`)).length,1)
})

test('ACPX-HIS-04 incorpora a volta do terminal uma vez',{timeout:85000},async t=>{
  const f=await acpxContinuity(t)
  await f.send('Mensagem no chat')
  const id=await f.enter()
  await f.call('terminal.write',f.first,{id,input:'exit\r'})
  await t.waitFor(()=>assert.equal(managedTerminalStatus(f.store,f.first,id)?.exitCode,0),{timeout:12000})
  const result=await Promise.all([f.call('session.viewChat',f.first),f.call('session.viewChat',f.first)])
  assert.ok(result.every(state=>state.view==='chat'))
  assert.equal(f.chats.session(f.first).thread_id,'saved-claude')
  assert.deepEqual(f.history().filter(event=>event.payload.source==='terminal').map(event=>event.payload.text),
    ['Pergunta no terminal','Resposta no terminal'])
  const reopened=await f.reopen(f.first)
  try{
    assert.equal((await reopened.call('session.viewChat',f.first)).view,'chat')
    assert.equal(reopened.chats.session(f.first).thread_id,'saved-claude')
    assert.deepEqual(reopened.store.events(0).filter(event=>event.target.conversationId===f.first.conversationId&&
      event.payload.source==='terminal').map(event=>event.payload.text),['Pergunta no terminal','Resposta no terminal'])
  }finally{await reopened.close()}
})

test('ACPX-HIS-05 impede envio concorrente enquanto o terminal detém a sessão',{timeout:65000},async t=>{
  const f=await acpxContinuity(t)
  await f.send('Mensagem no chat')
  const id=await f.enter()
  try{
    await assert.rejects(f.call('chat.send',f.first,{text:'Envio indevido'}))
    assert.equal(f.sent('claude').length,1)
    assert.ok(f.history().every(event=>event.payload.text!=='Envio indevido'))
  }finally{
    await f.call('terminal.write',f.first,{id,input:'exit\r'})
    await t.waitFor(()=>assert.equal(managedTerminalStatus(f.store,f.first,id)?.exitCode,0),{timeout:12000})
  }
})

test('ACPX-ERR-02 mantém envio incerto recuperável e sem reenvio',{timeout:70000},async t=>{
  const f=await acpxContinuity(t)
  const destination=await f.create({provider:'copilot'})
  const image={name:'captura.png',mediaType:'image/png',data:'iVBORw0KGgo='}
  const ordinary=command('chat.send',f.first,{text:'composer-lost-receipt',images:[image]})
  assert.equal((await dispatch(f.store,ordinary)).accepted,true)
  await t.waitFor(()=>assert.ok(f.history().some(event=>event.kind==='turn.completed'&&event.payload.status==='failed')),{timeout:20000})
  const payload={id:destination.sessionId,text:'lost-receipt',operationId:'acpx-uncertain'}
  await f.tool(f.first,'mirai_send_message',payload)
  const delivery=(store:Store)=>store.events(0).filter(event=>event.target.conversationId===destination.conversationId&&
    event.kind==='chat.messageDelivery').map(event=>[event.payload.state,event.payload.turnId])
  await t.waitFor(()=>assert.deepEqual(delivery(f.store),[['uncertain',undefined]]),{timeout:20000})
  assert.equal(JSON.parse(await f.tool(f.first,'mirai_send_message',payload)).delivery,'uncertain')
  const reopened=await f.reopen(f.first,destination)
  try{
    await reopened.call('chat.reconnect',f.first)
    assert.equal((await dispatch(reopened.store,ordinary)).accepted,true)
    const history=reopened.store.events(0)
    const composer=history.filter(event=>event.operationId===ordinary.operationId&&event.kind==='chat.message')
    assert.equal(composer.length,1)
    assert.equal(composer[0].payload.text,ordinary.payload.text)
    const attachment=(composer[0].payload.attachments as Data[])[0]
    assert.deepEqual(await reopened.call('chat.attachment',f.first,{id:attachment.id}),image)
    assert.deepEqual(f.sent('claude'),[ordinary.payload.text])
    await reopened.call('chat.reconnect',destination)
    assert.deepEqual(delivery(reopened.store),[['uncertain',undefined]])
    assert.equal(history.filter(event=>event.target.conversationId===destination.conversationId&&
      event.kind==='chat.message'&&event.payload.text===payload.text).length,1)
    const sent=f.sent('copilot')
    assert.equal(sent.length,1)
    assert.ok(sent[0].endsWith(payload.text))
    f.lateReceipts.set('saved-copilot',{id:'recibo-tardio',text:sent[0]})
    await reopened.call('chat.reconnect',destination)
    await reopened.call('chat.reconnect',destination)
    assert.deepEqual(delivery(reopened.store),[['uncertain',undefined],['delivered','recibo-tardio']])
    assert.deepEqual(f.sent('copilot'),sent)
  }finally{await reopened.close()}
})

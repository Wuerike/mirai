import {initialPickerFilter,readModelFavorites,saveModelFavorite} from "../../ui/src/settings/modelFavorites"
import { terminalOutput } from '../src/sessions/mentionedResources'
import { expand, shorten, type Mentions } from '../../ui/src/chat/mentions'
import './fixtures/portuguese'
import './subscription-usage'
import './provider-inventory'
import './provider-installation'
import './codex-wsl-profile'
import './installer'
import './packaging'
import './workspace-access'
import './terminal-shell'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import fs from 'node:fs'
import { syncBuiltinESMExports } from 'node:module'
import { rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import test, { type TestContext } from 'node:test'
import { ApplicationError, appError, command, layoutFor, moveTab, removeTab, resourceMention, splitTab, tabKey, validTabLayout, type AccessMode, type Data, type Event as MiraiEvent, type TabStrip, type Target, type WorkspaceTab } from '@mirai/contracts'
import { projectSessions, sessionKey } from '../../ui/src/navigation'
import { projectMatches } from '../../ui/src/projects/projectMatches'
import { filterPickerModels,modelKey,orderedEfforts,type PickerModel } from '../../ui/src/chat/pickerRules'
import { dispatch, chatsFor } from '../src/commands'
import { closeTerminals } from '../src/environment/terminal'
import { candidates, impediment } from '../src/lifecycle/eligibility'
import { adoptLegacyFolder } from '../src/lifecycle/removeActivityDisk'
import type { ProviderEvent, ProviderRegistry } from '../src/providers/provider'
import { providerMessageText } from '../src/providers/provider'
import { providerRegistry } from '../src/providers/registry'
import { resolveAgentProgram } from '../src/providers/program'
import { Claude } from '../src/providers/claude'
import { forkClaudeHistory } from '../src/providers/claudeHistory'
import { initRestore } from '../src/sessions/restore'
import { Store } from '../src/storage/database'
import { recoverService, serve } from '../src/server'
import { discover, LineClient } from '../src/client'
import { updateBlockers } from '../src/updates'
import { enqueue, queued, sessionMessageOperation } from '../src/sessions/queue'
import { activitySessionTitles } from '../src/sessions/titles'
import { handoffHistory } from '../src/sessions/handoffContext'
import { readImages, saveImages } from '../src/sessions/attachments'
import { activityDirectory } from '../src/sessions/directory'
import { linkedAssignments, nativeDestinations } from '../src/sessions/nativeDestinations'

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

const fixtureProviders=()=>({...providerRegistry(),checkInstallation:undefined})
async function fixture(t:TestContext,{offline=false,accessMode='workspace-write',providers}:{offline?:boolean;accessMode?:AccessMode;providers?:ProviderRegistry}={}) {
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
    chats.close();closeTerminals(store);store.close()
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
  function checkout(state='Pronta') {
    const tree=randomUUID(),project=randomUUID(),cwd=join(path,'worktrees',tree)
    mkdirSync(cwd,{recursive:true})
    store.sql.prepare('INSERT INTO projects VALUES(?,?,?,?)').run(project,'api',join(dir,project),'main')
    store.sql.prepare('INSERT INTO inclusions VALUES(?,?,?,?)').run(scope.workspaceId!,project,'main',state)
    store.sql.prepare('INSERT INTO worktrees(id,workspace_id,project_id,path,commit_id) VALUES(?,?,?,?,?)').run(tree,scope.workspaceId!,project,cwd,'abc')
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

test('PACK Cliente indisponível mantém a fila e bloqueia a delegação',async t=>{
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
  await assert.rejects(call('assignment.start',first,{title:'Filha',instruction:'Leia o arquivo'}),/Claude Code/)
  assert.equal(store.sql.prepare('SELECT COUNT(*) AS n FROM assignments').get()?.n,0)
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
  await t.waitFor(async()=>assert.equal((await call('updates.status')).terminals,0))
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
  assert.deepEqual(sent,[])
  chats.cancelUpdate()
  await t.waitFor(()=>assert.deepEqual(sent,[{thread:threadId,text:'Próxima'}]))
  assert.deepEqual(queued(store,first),[])
})

test('a reserva impede envio direto e delegação, mas mantém o resultado aguardando a origem',async t=>{
  const {store,chats,tool,sent,first,call}=await fixture(t)
  const assignment={title:'Teste',instruction:'Revise'}
  const child=(await call('assignment.start',first,assignment)).target as Target
  chats.reserveUpdate()
  await assert.rejects(chats.send(command('chat.send',first,{text:'Mensagem'})))
  await assert.rejects(tool(first,'mirai_delegate',assignment))
  chats.deliveries.queue(child,first,'Resultado')
  await chats.deliveries.flush()
  assert.equal(store.sql.prepare('SELECT COUNT(*) AS n FROM assignments').get()?.n,1)
  assert.equal(store.sql.prepare('SELECT state FROM chat_deliveries').get()?.state,'queued')
  assert.deepEqual(sent.map(item=>item.text),['Revise'])
  chats.cancelUpdate()
  await chats.deliveries.flush()
  assert.equal(store.sql.prepare('SELECT state FROM chat_deliveries').get()?.state,'delivered')
  assert.equal(sent.length,2)
  assert.ok(sent[1].text.endsWith('\nResultado'))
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
  const {store,chats,call,scope,open,first,creation,create,path}=await fixture(t,{offline:true,accessMode:'read-only'})
  assert.deepEqual(Object.keys(scope).sort(),['environmentId','workspaceId'])
  await dispatch(store,creation)
  const tab:WorkspaceTab={kind:'session',target:first}
  const strip=await call('tabs.read',scope)
  assert.deepEqual(strip.tabs,[tab]);assert.equal(strip.selected,tabKey(tab))
  assert.equal(chats.session(first).title,'Sessão 1');assert.equal(chats.session(first).accessMode,'read-only')
  assert.equal(chats.session(first).cwd,path);assert.equal(chats.session(first).role,'independent')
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
  const {store,chats,call,scope,path,create,checkout,first:a}=await fixture(t,{accessMode:'read-only'})
  const {tree}=checkout()
  assert.equal(chats.session(a).cwd,path);assert.equal(chats.session(a).accessMode,'read-only')
  const requestId=randomUUID()
  const b=(await call('session.create',scope,{},requestId)).target as Target,c=await create()
  assert.deepEqual((await call('session.create',scope,{},requestId)).target,b)
  for(const target of [a,b,c]){
    assert.equal(chats.session(target).role,'independent');assert.equal(chats.session(target).parent,null)
  }
  assert.notEqual(b.sessionId,c.sessionId);assert.equal(chats.session(b).cwd,path);assert.equal(chats.session(c).cwd,path)
  const other=(await call('workspace.create',env,{title:'outra',selection:[]})).target as Target
  await assert.rejects(call('session.create',other,{worktreeId:tree}),/raiz da atividade/)
  await assert.rejects(create({worktreeId:tree}),/raiz da atividade/)
  await assert.rejects(call('session.create',{...scope,worktreeId:tree}),/raiz da atividade/)
  assert.equal(store.sql.prepare('SELECT COUNT(*) AS n FROM chat_sessions WHERE workspace=?').get(scope.workspaceId!)?.n,3)
  assert.equal(store.sql.prepare('SELECT COUNT(*) AS n FROM write_reservations').get()?.n,0)
})

test('historico especifico',async t=>{
  const {call,chats,store,scope,dir,create,tool,checkout}=await fixture(t)
  const {tree,cwd:path}=checkout(),otherTree=checkout().tree,independent=await create()
  const source=(await call('assignment.start',independent,{title:'Leitura',instruction:'ler',intent:'read',worktreeIds:[tree]})).target as Target
  const thread=chats.session(source).thread_id!,turnId=randomUUID(),reply=randomUUID(),later=randomUUID()
  const previous=process.env.CLAUDE_CONFIG_DIR
  process.env.CLAUDE_CONFIG_DIR=join(dir,'claude-config')
  t.after(()=>{if(previous===undefined)delete process.env.CLAUDE_CONFIG_DIR;else process.env.CLAUDE_CONFIG_DIR=previous})
  const folder=join(process.env.CLAUDE_CONFIG_DIR,'projects',path.replace(/[^a-zA-Z0-9]/g,'-'))
  mkdirSync(folder,{recursive:true})
  const base={cwd:path,sessionId:thread,timestamp:new Date().toISOString(),isSidechain:false}
  const transcript=[{...base,type:'user',uuid:turnId,parentUuid:null,message:{role:'user',content:'mensagem original'}},
    {...base,type:'assistant',uuid:reply,parentUuid:turnId,message:{id:reply,role:'assistant',content:[{type:'text',text:'resposta'}]}},
    {...base,type:'user',uuid:later,parentUuid:reply,message:{role:'user',content:'turno posterior'}}]
  writeFileSync(join(folder,`${thread}.jsonl`),transcript.map(row=>JSON.stringify(row)).join('\n')+'\n')
  const req=command('provider.event',{...source,turnId})
  store.append(req,'turn.started',{});store.append(req,'turn.completed',{lastAssistantUuid:reply})
  const laterReq=command('provider.event',{...source,turnId:later});store.append(laterReq,'turn.started',{});store.append(laterReq,'turn.completed',{})
  const branch=(await call('chat.fork',source,{turnId})).target as Target
  const opened=store.events(0).find(e=>e.kind==='session.opened' && e.target.sessionId===branch.sessionId)
  assert.deepEqual(opened?.payload.titleSource,{kind:'branch',base:'Leitura',sessionId:source.sessionId})
  assert.notEqual(branch.sessionId,source.sessionId);assert.equal(chats.session(branch).role,'branch')
  assert.deepEqual(store.events(0).filter(e=>e.target.sessionId===branch.sessionId && e.kind==='chat.message').map(e=>e.payload.text),['mensagem original'])
  assert.equal(chats.session(branch).accessMode,chats.session(source).accessMode)
  assert.equal(chats.session(branch).parent,source.sessionId)
  await assert.rejects(call('session.setAccessMode',branch,{accessMode:'full-access'}),/origem/)
  store.sql.prepare('UPDATE chat_sessions SET parent=NULL WHERE id=?').run(branch.sessionId!)
  initRestore(store);assert.equal(chats.session(branch).parent,source.sessionId)
  await assert.rejects(tool(branch,'mirai_file',{operation:'list',worktreeId:otherTree}),/fora da atribuição/)
  await assert.rejects(tool(branch,'mirai_file',{operation:'write',path:'x',content:'x'}),/Somente leitura/)
  await call('assignment.promote',source)
  await tool(branch,'mirai_file',{operation:'write',path:'x',content:'reservado'})
  await tool(source,'mirai_result',{result:'feito'});await chats.deliveries.flush()
  await assert.rejects(tool(branch,'mirai_file',{operation:'write',path:'x',content:'depois'}),/encerrada/)
  const term=await call('terminal.create',source)
  await assert.rejects(call('chat.adopt',scope,{terminalId:term.id}),/conversa do Claude/)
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
  await terminalObserved(false);await assert.rejects(call('chat.adopt',scope,{terminalId:term.id}),/claude_running/)
  await call('terminal.write',scope,{id:term.id,input:'sair\r'});await terminalObserved(true)
  const [firstAdoption,retry]=await Promise.all([
    call('chat.adopt',scope,{terminalId:term.id}),
    call('chat.adopt',scope,{terminalId:term.id}),
  ])
  const adopted=firstAdoption.target as Target
  assert.deepEqual(retry.target,adopted)
  assert.equal(chats.session(adopted).thread_id,terminalThread)
  assert.equal(store.events(0).filter(e=>e.target.sessionId===adopted.sessionId && e.payload.text==='histórico do terminal').length,1)
  assert.equal(store.sql.prepare('SELECT COUNT(*) AS n FROM chat_sessions WHERE thread_id=?').get(terminalThread)?.n,1)
  await call('session.end',adopted);assert.deepEqual((await call('chat.adopt',scope,{terminalId:term.id})).target,adopted)
  assert.equal(chats.session(adopted).ended_at,null)
})

test('delegacao na origem',async t=>{
  const {call,chats,store,scope,create,checkout,tool,sent}=await fixture(t)
  const a=await create(),b=await create(),{tree,cwd}=checkout()
  const task={title:'Revisão',instruction:'Confira os testes',intent:'edit',worktreeIds:[tree]}
  const child=(await call('assignment.start',a,task)).target as Target
  assert.equal(chats.session(child).parent,a.sessionId);assert.equal(chats.session(child).cwd,cwd)
  const blocked=(await call('assignment.start',b,task)).target as Target
  assert.ok(store.events(0).some(e=>e.kind==='assignment.conflict' && e.target.sessionId===blocked.sessionId))
  assert.deepEqual(store.sql.prepare('SELECT job FROM write_reservations WHERE tree=?').all(tree).map(r=>r.job),[child.delegationId])
  await call('session.setAccessMode',a,{accessMode:'read-only'})
  assert.equal(chats.session(child).accessMode,'read-only')
  await call('session.setAccessMode',child,{accessMode:'full-access'})
  assert.equal(chats.session(child).accessMode,'full-access')
  assert.equal(chats.session(a).accessMode,'read-only')
  await call('session.setAccessMode',child,{accessMode:'read-only'})
  await tool(child,'mirai_ask',{question:'Incluir integração?'})
  await assert.rejects(tool(child,'mirai_result',{result:'prematuro'}),/pergunta pendente/)
  assert.equal(store.sql.prepare('SELECT 1 FROM chat_deliveries WHERE id=?').get(child.delegationId!),undefined)
  assert.deepEqual(JSON.parse(await tool(b,'mirai_questions')),[])
  assert.equal(JSON.parse(await tool(a,'mirai_questions'))[0].delegationId,child.delegationId)
  await assert.rejects(call('assignment.forward',b,{delegationId:child.delegationId,text:'Não'}),/outra sessão/)
  const question=store.events(0).find(e=>e.kind==='chat.question')!
  await call('chat.answer',child,{text:'Sim',requestId:question.payload.requestId})
  await call('assignment.forward',a,{delegationId:child.delegationId,text:'Também verifique o SDK'})
  assert.equal(sent.find(s=>s.text==='Também verifique o SDK')?.thread,chats.session(child).thread_id)
  assert.deepEqual(JSON.parse(await tool(a,'mirai_questions')),[])
  await call('tabs.save',scope,{revision:0,tabs:[{kind:'session',target:b}],selected:tabKey({kind:'session',target:b})})
  await tool(child,'mirai_result',{result:'testes revisados'});await chats.deliveries.flush()
  assert.deepEqual(store.events(0).filter(e=>e.kind==='chat.message' && e.payload.role==='result').map(e=>[e.target.sessionId,e.payload.text]),[[a.sessionId,'testes revisados']])
  assert.deepEqual(sent.filter(s=>s.text.includes('testes revisados')).map(s=>s.thread),[chats.session(a).thread_id])
  assert.equal((await call('tabs.read',scope)).selected,tabKey({kind:'session',target:b}))
  assert.equal(store.sql.prepare('SELECT 1 FROM write_reservations WHERE job=?').get(child.delegationId!),undefined)
  await call('session.end',child);await call('session.resume',child)
  assert.equal(chats.session(child).parent,a.sessionId);assert.equal(chats.session(child).accessMode,'read-only')
  await assert.rejects(tool(child,'mirai_file',{operation:'write',path:'x',content:'x'}),/encerrada/)
  const rewind=t.mock.method(Claude.prototype,'rewindFiles',async()=>({canRewind:true}))
  await assert.rejects(call('chat.rewind',child,{turnId:'tentativa',restoreFiles:true}),/histórico disponível para consulta/)
  assert.equal(rewind.mock.callCount(),0)
  // Recover the inconsistent state saved by older services: the answer is human history, not another agent turn.
  const previousAnswers=sent.length
  store.sql.prepare('INSERT INTO pending_questions VALUES(?,?,?)').run(child.conversationId!,JSON.stringify('legacy'),'[{"question":"Antiga?"}]')
  await call('chat.answer',child,{requestId:'legacy',text:'Sim, antiga'})
  assert.deepEqual(JSON.parse(await tool(a,'mirai_questions')),[]);assert.equal(sent.length,previousAnswers)
  await call('session.end',child)
})

test('reset e conferencia',async t=>{
  const {call,chats,create,store,tool,sent}=await fixture(t)
  let a=await create();const b=await create()
  const menu=(await call('chat.commands',a)).commands as {name:string;description:string}[]
  assert.deepEqual(menu.filter(c=>c.description==='Reiniciar contexto desta sessão').map(c=>c.name).sort(),['clear','new'])
  for (const text of ['/new','/clear']) {
    await call('chat.send',a,{text:'mensagem anterior'})
    const next=(await call('chat.send',a,{text})).target as Target
    assert.equal(next.sessionId,a.sessionId);assert.notEqual(next.conversationId,a.conversationId);a=next
    const showPrevious=()=>projectSessions(store.events(0)).find(s=>s.target.conversationId===next.conversationId)?.showPreviousConversations
    assert.equal(showPrevious(),text==='/new')
    // Reopening a conversation created by an older service uses its original reset command too.
    store.sql.prepare("UPDATE events SET payload=json_remove(payload,'$.command') WHERE kind='session.reset'").run()
    initRestore(store)
    assert.equal(showPrevious(),text==='/new')
    await assert.rejects(tool(a,'mirai_history'),/Autorize/)
    await call('chat.allowHistory',a);assert.match(await tool(a,'mirai_history'),/mensagem anterior/)
  }
  const child=(await call('assignment.start',a,{title:'Conferir',instruction:'ler'})).target as Target
  chats.deliveries.queue(child,a,'resultado')
  store.sql.prepare("UPDATE chat_deliveries SET state='uncertain' WHERE id=?").run(child.delegationId!)
  const decision={decision:'resend',delegationId:child.delegationId}
  const next=(await call('chat.send',a,{text:'/new'})).target as Target
  const sentBefore=sent.length
  await assert.rejects(call('delivery.decide',a,{...decision,destination:a}),/conversa de origem mudou/)
  assert.equal(sent.length,sentBefore)
  await assert.rejects(call('delivery.decide',a,{...decision,destination:b}),/destino/)
  await assert.rejects(call('delivery.decide',b,decision),/não pertence/)
  await call('delivery.decide',a,{...decision,destination:next})
  assert.deepEqual(store.events(0).findLast(e=>e.kind==='delivery.delivered')?.target,next)
  assert.equal(sent.at(-1)?.thread,chats.session(next).thread_id)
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
  const child=(await call('assignment.start',a,{title:'Testes',instruction:'ler'})).target as Target
  await blocks(/atribuição pendente: Testes/)
  store.append(req,'turn.completed',{});await call('assignment.end',child)
  chats.deliveries.queue(child,a,'resultado')
  for(const state of ['queued','sending','uncertain']){
    store.sql.prepare('UPDATE chat_deliveries SET state=? WHERE id=?').run(state,child.delegationId!);await blocks(/entrega/)
  }
  await call('delivery.decide',a,{decision:'received',delegationId:child.delegationId});await call('session.end',a)

  const origin=await create(),job=(await call('assignment.start',origin,{title:'Entrega concorrente',instruction:'ler'})).target as Target
  let sending!:()=>void,ack!:(id:string)=>void
  const started=new Promise<void>(resolve=>{sending=resolve}),confirmed=new Promise<string>(resolve=>{ack=resolve})
  const destinations:string[]=[]
  t.mock.method(Claude.prototype,'send',async(thread:string)=>{destinations.push(thread);sending();return confirmed})
  await chats['tool'](chats.session(job),{tool:'mirai_result',args:{result:'fim'},kind:'tool',threadId:'test',requestId:'result',callId:'result'})
  await started
  const closing=call('session.end',origin)
  assert.equal(chats.session(origin).ended_at,null)
  assert.equal(store.sql.prepare('SELECT state FROM chat_deliveries WHERE id=?').get(job.delegationId!)?.state,'sending')
  // The provider ack completes the delivery; only then may closure take the same session lock.
  const destination=chats.session(origin).thread_id;ack(randomUUID());await closing
  assert.deepEqual(destinations,[destination]);assert.equal(store.sql.prepare('SELECT state FROM chat_deliveries WHERE id=?').get(job.delegationId!)?.state,'delivered')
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

test('migracao e protecoes',async t=>{
  const {store,scope,path,call,create,checkout,chats,first:a}=await fixture(t,{accessMode:'read-only'})
  const {cwd}=checkout(),child=(await call('assignment.start',a,{title:'Teste',instruction:'ler'})).target as Target
  await call('chat.send',a,{text:'mensagem legada'});const thread=chats.session(a).thread_id
  const sql=store.sql
  sql.exec(`UPDATE chat_sessions SET role='principal' WHERE role='independent';
    CREATE UNIQUE INDEX principal_per_workspace ON chat_sessions(workspace) WHERE role='principal';
    DROP TABLE navigation; CREATE TABLE navigation(singleton INTEGER PRIMARY KEY,session_id TEXT REFERENCES chat_sessions(id));
    DELETE FROM workspace_ownership; ALTER TABLE chat_sessions DROP COLUMN ended_at`)
  sql.prepare('INSERT INTO navigation VALUES(1,?)').run(a.sessionId!)
  sql.prepare("UPDATE events SET target=?,payload=json_remove(payload,'$.initialSession') WHERE kind='workspace.created'").run(JSON.stringify(a))
  sql.prepare(`UPDATE events SET payload=json_set(payload,'$.role','principal','$.title','Principal') WHERE kind='session.opened' AND json_extract(target,'$.sessionId')=?`).run(a.sessionId!)
  chats.deliveries.queue(child,a,'pendente')
  for(let i=0;i<2;i++){
    initRestore(store)
    assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM chat_sessions').get()?.n,2)
    assert.equal(chats.session(a).thread_id,thread);assert.equal(chats.session(a).accessMode,'read-only')
    assert.ok(store.events(0).some(e=>e.kind==='chat.message' && e.target.conversationId===a.conversationId && e.payload.text==='mensagem legada'))
  }
  assert.equal(chats.session(a).role,'independent');assert.equal(chats.session(a).cwd,path)
  assert.deepEqual(JSON.parse(String(sql.prepare('SELECT target FROM chat_deliveries').get()?.target)),a)
  assert.equal(chats.session(child).parent,a.sessionId);assert.deepEqual((await call('navigation.read',env)).target,scope)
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
  store.append(req,'turn.completed',{});await chats.deliveries.flush();await call('assignment.end',child);await call('session.end',a)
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

test('ASSIGN-02 resultado final sem pendências conclui atribuição e chega uma vez à origem', async t => {
  const {call, chats, store, first, tool, db} = await fixture(t)
  const child = (await call('assignment.start', first, {title:'Dizer oi', instruction:'Cumprimente a pessoa'})).target as Target
  const app = await chats.connect(chats.session(child))
  assert.ok(app instanceof Claude)
  const threadId = chats.session(child).thread_id!
  const turn = (turnId:string, text:string) => {
    const at = Date.now()
    app['emit']({kind:'started',threadId,turnId,at})
    app['emit']({kind:'item',threadId,turnId,item:{kind:'text',itemId:turnId,text,streaming:false,at}})
    return () => app['emit']({kind:'completed',threadId,turnId,status:'completed',durationMs:2,at})
  }
  const count = () => store.events(0).filter(e => e.kind === 'delivery.queued').length
  await tool(child, 'mirai_ask', {question:'Qual idioma?'})
  turn('question', 'Aguardando idioma')()
  assert.equal(count(),0)
  const q = store.events(0).find(e=>e.kind==='chat.question')!
  await call('chat.answer',child,{text:'Português',requestId:q.payload.requestId})
  const approval = command('test.approval',child)
  store.append(approval,'chat.request',{kind:'approval',state:'pending',requestId:'approve-1'})
  const gated = turn('approval', 'Aguardando autorização')
  gated()
  store.append(approval,'chat.request',{kind:'approval',state:'allowed',requestId:'approve-1'})
  gated()
  assert.equal(count(),0)
  store.sql.prepare("INSERT INTO chat_queue VALUES('later',?,?,'queued-op','aguarde','[]',0,1,1)").run(child.sessionId!,child.conversationId!)
  turn('queue','Aguardando a próxima instrução')()
  await call('chat.queue.remove',child,{id:'later'})
  assert.equal(count(),0)
  const finish = turn('final','Oi! 👋')
  finish()
  await chats.deliveries.flush()
  assert.equal(count(),1)
  assert.equal(store.events(0).filter(e=>e.kind==='assignment.updated').at(-1)?.payload.state,'completed')
  assert.deepEqual(store.events(0).filter(e=>e.kind==='chat.message' && e.payload.role==='result').map(e=>[e.target.sessionId,e.payload.text]),[[first.sessionId,'Oi! 👋']])
  finish()
  await tool(child,'mirai_result',{result:'Oi! 👋'})
  await chats.deliveries.flush()
  assert.equal(count(),1)
  assert.equal(store.events(0).filter(e=>e.kind==='assignment.updated').at(-1)?.payload.state,'completed')
  assert.deepEqual(store.events(0).filter(e=>e.kind==='chat.message' && e.payload.role==='result').map(e=>[e.target.sessionId,e.payload.text]),[[first.sessionId,'Oi! 👋']])
  const fresh = new Store(db,env.environmentId)
  try {
    await recoverService(fresh)
    assert.equal(fresh.events(0).filter(e=>e.kind==='delivery.delivered').length,1)
    assert.equal(fresh.sql.prepare('SELECT state FROM chat_deliveries WHERE id=?').get(child.delegationId!)?.state,'delivered')
  } finally {chatsFor(fresh).close();fresh.close()}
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

test('modo da sessão, reserva de edição e recusa do disco identificam o arquivo e preservam seu conteúdo',async t=>{
  const {chats,path,first,tool,call}=await fixture(t)
  const args={operation:'write',path:'dados.csv',content:'alterado'}
  const file=join(path,args.path)
  writeFileSync(file,'original')
  await call('session.setAccessMode',first,{accessMode:'read-only'})
  await assert.rejects(tool(first,'mirai_file',args),(e:Error)=>e.message.includes(file) && /modo desta sessão/.test(e.message))
  await call('session.setAccessMode',first,{accessMode:'workspace-write'})
  const child=(await call('assignment.start',first,{title:'Leitura',instruction:'Ler',intent:'read',worktreeIds:[]})).target as Target
  await assert.rejects(tool(child,'mirai_file',args),(e:Error)=>e.message.includes(file) && /reserva de edição/.test(e.message))
  if(process.platform!=='win32' && process.getuid?.()!==0){
    chmodSync(path,0o500)
    try {await assert.rejects(tool(first,'mirai_file',args),(e:Error)=>e.message.includes(file) && /sistema de arquivos.*EACCES/.test(e.message))}
    finally {chmodSync(path,0o700)}
  }
  assert.equal(readFileSync(file,'utf8'),'original')
  assert.equal(chats.session(first).accessMode,'workspace-write')
})

test('negativa de aprovação identifica a ferramenta solicitada e seu destino',async t=>{
  const {path}=await fixture(t)
  const file=join(path,'relatorio.csv')
  const provider=new Claude(path,()=>{},{
    mode:'workspace-write',mediated:false,policy:()=>({'read-only':[],'workspace-write':[]}),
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
  let mode:AccessMode='read-only', prompt='', outcome:{text:string;success:boolean}|undefined
  const providers:ProviderRegistry={claude:(directory,emit,permissions)=>{
    cwd=directory;mode=permissions.mode;receive=emit
    return {
      get running(){return active},
      open:async id=>{opened=id;return thread},
      send:async (_thread,content)=>{prompt=content.text;active=true;return 'turno'},
      history:async()=>[],models:async()=>[],commands:async()=>[],setModel:async()=>{},
      rewindFiles:async()=>({canRewind:false}),
      interrupt:async()=>{active=false;emit({kind:'completed',turnId:'turno',threadId:thread,status:'interrupted',at:Date.now(),durationMs:1})},
      setAccess:next=>{mode=next},
      toolResult:(_id,text,success)=>{outcome={text,success}},
      close:()=>{closed=true},
    }
  }}
  const {call,store,first,path,chats}=await fixture(t,{providers})
  await call('chat.send',first,{text:'grave o relatório'})
  assert.equal(prompt,'grave o relatório');assert.equal(cwd,path);assert.equal(mode,'workspace-write')
  receive({kind:'started',threadId:thread,turnId:'turno',at:Date.now()})
  receive({kind:'tool',threadId:thread,turnId:'turno',requestId:'arquivo',callId:'arquivo',tool:'mirai_file',args:{operation:'write',path:'resultado.csv',content:'a,b\n1,2'}})
  for(let n=0;!outcome && n<100;n++) await new Promise(r=>setTimeout(r,5))
  assert.equal(outcome?.success,true)
  assert.equal(readFileSync(join(path,'resultado.csv'),'utf8'),'a,b\n1,2')
  await call('session.setAccessMode',first,{accessMode:'read-only'})
  assert.equal(mode,'read-only')
  await call('chat.stop',first)
  assert.equal(active,false)
  assert.equal(store.events(0).filter(e=>e.kind==='turn.completed').at(-1)?.payload.status,'interrupted')
  receive({kind:'disconnected',threadId:thread,text:'conexão perdida'})
  await call('chat.reconnect',first)
  assert.equal(opened,thread)
  await chats.disconnectSession(first.sessionId!)
  assert.equal(closed,true)
})

test('migração associa conversas antigas e de filha a Claude sem abrir processos ou avançar posições na reabertura',async t=>{
  const {call,first,create,store,db,chats,open}=await fixture(t)
  const unopened=await create()
  const send=async(target:Target,text:string)=>{
    await call('chat.send',target,{text})
    return {session_id:target.sessionId,conversation:target.conversationId,provider:'claude',
      thread_id:chats.session(target).thread_id,last_sequence:store.events(0).findLast(e=>e.kind==='chat.message' && e.target.conversationId===target.conversationId)!.sequence}
  }
  const old=await send(first,'antes do reset')
  const current=(await call('chat.send',first,{text:'/clear'})).target as Target
  const next=await send(current,'depois do reset')
  const child=(await call('assignment.start',current,{title:'Filha',instruction:'Ler o projeto',intent:'read'})).target as Target
  const delegated=await send(child,'mensagem para a filha')
  const expect=[old,next,delegated].sort((a,b)=>String(a.conversation).localeCompare(String(b.conversation)))
  const count=open.mock.callCount()
  store.sql.exec('DROP TRIGGER native_thread_created; DROP TRIGGER native_thread_changed; DROP TABLE native_conversations; ALTER TABLE chat_sessions DROP COLUMN provider')
  for(let i=0;i<2;i++){
    const again=new Store(db,env.environmentId)
    try {
      const restored=chatsFor(again)
      assert.deepEqual(again.sql.prepare('SELECT session_id,conversation,provider,thread_id,last_sequence FROM native_conversations ORDER BY conversation').all().map(row=>({...row})),expect)
      assert.equal(restored.session(unopened).thread_id,null)
      assert.equal(restored.session(current).thread_id,next.thread_id)
      assert.equal(restored.session(child).parent,first.sessionId)
      assert.equal(open.mock.callCount(),count)
      restored.close()
    } finally {again.close()}
  }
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
  const {store,chats,first,call,path}=await fixture(t,{providers:{codex:(cwd,emit,p)=>new Codex(cwd,emit,p,open)}})
  store.sql.prepare("UPDATE chat_sessions SET provider='codex' WHERE id=?").run(first.sessionId!)
  await call('chat.send',first,{text:'csv'})
  async function waitFor(kind:string) {
    for(let i=0;i<500;i++){
      const event=store.sql.prepare('SELECT payload FROM events WHERE kind=? ORDER BY sequence DESC LIMIT 1').get(kind)
      if(event)return JSON.parse(String(event.payload))
      await new Promise(r=>setTimeout(r,10))
    }
    throw Error('Evento ausente: '+kind)
  }
  const card=await waitFor('chat.request')
  assert.equal(card.tool,'Bash')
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
  const {store,chats,first,call,path}=await fixture(t,{providers:{opencode:(cwd,emit,p)=>new OpenCode(cwd,emit,p,launch)}})
  store.sql.prepare("UPDATE chat_sessions SET provider='opencode' WHERE id=?").run(first.sessionId!)
  const latest=(kind:string)=>JSON.parse(String(store.sql.prepare('SELECT payload FROM events WHERE kind=? ORDER BY sequence DESC LIMIT 1').get(kind)?.payload??'null'))
  await call('chat.send',first,{text:'csv'})
  for(let i=0;i<500&&!latest('chat.request');i++)await new Promise(r=>setTimeout(r,10))
  assert.equal(latest('chat.request')?.tool,'Bash')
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
  const {store,first,call,chats,path}=await fixture(t,{providers:{copilot:(cwd,emit,p)=>{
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
  for(let i=0;i<500&&!latest('chat.request');i++)await new Promise(r=>setTimeout(r,5))
  assert.equal(latest('chat.request')?.tool,'Bash')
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

test('PKT06 indisponibilidade de catálogo é isolada do catálogo ativo',async t=>{
  t.mock.method(Claude.prototype,'models',async()=>[{value:'m',displayName:'Modelo',description:''}])
  const {first,call}=await fixture(t,{providers:{claude:fixtureProviders().claude!}})
  await assert.rejects(call('chat.models',first,{provider:'copilot'}),/copilot/i)
  assert.deepEqual(await call('chat.models',first),{current:'default',models:[{value:'m',displayName:'Modelo',description:''}]})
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
    commands:async()=>[],setModel:async()=>{},rewindFiles:async()=>({canRewind:false}),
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
    else await f.call('session.setAccessMode',f.first,{accessMode:'read-only'})
    await assert.rejects(f.confirm(),/nova prévia/)
    assert.equal(f.inputs.length,0)
    const fresh=await f.call('handoff.prepare',f.first,{provider:'codex',model:'depth',effort:'high'})
    assert.notEqual(fresh.id,f.prepared.id)
    assert.equal((await f.call('handoff.confirm',f.first,{id:fresh.id,mode:'history'})).state,'delivered')
    assert.deepEqual(f.inputs.map(input=>input.thread),['novo-codex'])
  }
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

test('retroceder invalida a prévia e preserva apenas o histórico vigente, inclusive ao retomar',async t=>{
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
  turn('preservado')
  const known=turn('retirado')
  store.sql.prepare('INSERT INTO native_conversations VALUES(?,?,?,?,?)').run(first.sessionId!,first.conversationId!,'codex','retomar',known)
  turn('também retirado')
  const old=await preview('opencode')
  assert.match(String(old.text),/também retirado/)
  const rewound=await call('chat.rewind',first,{turnId:'retirado'})
  assert.equal(rewound.turns,2)
  await assert.rejects(()=>call('handoff.confirm',first,{id:old.id,text:old.text}),/nova prévia/)
  assert.equal(store.events(0).filter(e=>e.kind==='handoff.pending').length,0)
  const emptyDelta=await preview('codex')
  assert.deepEqual(emptyDelta.messages,[])
  assert.equal(emptyDelta.text,'')
  turn('posterior')
  turn('recuado novamente')
  await call('chat.rewind',first,{turnId:'recuado novamente'})
  const full=await preview('opencode'),delta=await preview('codex')
  const retained=['preservado','resposta preservado','posterior','resposta posterior']
  assert.deepEqual((full.messages as Data[]).map(m=>m.text),retained)
  assert.equal(full.text,retained.join('\n'))
  assert.deepEqual((delta.messages as Data[]).map(m=>m.text),retained.slice(2))
  assert.equal(delta.text,retained.slice(2).join('\n'))
})

test('SESSION-04 confirmação repetida entrega o texto revisado exatamente uma vez',async t=>{
  const log:string[]=[],threads:(string|undefined)[]=[]
  let failResume=false,failSend=false,received=false
  let duringOpen:(()=>void)|undefined
  const providers:ProviderRegistry={codex:(_cwd,_emit,permissions)=>({
    running:false,open:async id=>{threads.push(id);duringOpen?.();duringOpen=undefined;if(id&&failResume)throw Error('retomada falhou');assert.equal(permissions.mode,'workspace-write');return id??'nova'},
    history:async()=>received?[{id:'n',items:[{type:'userMessage',content:[{type:'text',text:'sem recibo'}]}]}]:[],
    send:async(_thread,{text})=>{log.push(text);if(failSend)throw Error('transporte caiu');return 'recibo'},
    close(){},interrupt:async()=>{},models:async()=>[],commands:async()=>[],rewindFiles:async()=>({canRewind:false}),toolResult(){},setAccess(){},async setModel(){}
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
  await call('session.setAccessMode',second,{accessMode:'read-only'})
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

test('ACCESS-07 modo aprovação e reserva são distinguidos e respeitados após troca',async t=>{
  const {Codex}=await import('../src/providers/codex')
  const {spawn}=await import('node:child_process')
  const {resolve}=await import('node:path')
  const launch=(cwd:string)=>({cwd,child:spawn(process.execPath,[resolve('apps/service/test/fixtures/codex-access.mjs')],{cwd,stdio:'pipe'})})
  const providers:ProviderRegistry={
    codex:(cwd,emit,p)=>new Codex(cwd,emit,p,launch),
    claude:(cwd,emit,p)=>{
      const source=new Claude(cwd,emit,p)
      // The source finishes its turn without declaring the assignment complete.
      source.send=async threadId=>{
        const turnId=randomUUID(),at=Date.now()
        emit({kind:'started',threadId,turnId,at})
        emit({kind:'completed',threadId,turnId,at,status:'completed',durationMs:0})
        return turnId
      }
      return source
    },
  }
  const {first,path,call}=await fixture(t,{providers})
  const file=join(path,'relatorio.csv'),original='nome,valor\nMirai,7\n'
  writeFileSync(file,original)
  const untouched=join(path,'preservado.csv')
  writeFileSync(untouched,'independente')
  const events=async(after=0)=>(await call('events.read',env,{after})).events as MiraiEvent[]
  async function waitEvent(target:Target,after:number,kind:string,match:(p:Data)=>boolean=()=>true){
    for(let i=0;i<500;i++){
      const event=(await events(after)).find(e=>e.target.sessionId===target.sessionId && e.kind===kind && match(e.payload))
      if(event)return event
      await new Promise(r=>setTimeout(r,10))
    }
    assert.fail('Evento ausente: '+kind)
  }
  const cursor=async()=>(await events()).at(-1)?.sequence??0
  async function switchToCodex(target:Target){
    const after=await cursor()
    const review=await call('handoff.preview',target,{provider:'codex'})
    assert.equal(review.source,'claude')
    const confirmed=await call('handoff.confirm',target,{id:review.id,text:'Contexto conferido'})
    assert.equal(confirmed.state,'delivered')
    await waitEvent(target,after,'session.provider',p=>p.provider==='codex')
    await waitEvent(target,after,'turn.completed')
  }
  async function blockedWrite(target:Target,reason:RegExp){
    const after=await cursor()
    await call('chat.send',target,{text:'escrita mediada'})
    const failed=await waitEvent(target,after,'chat.item',p=>p.name==='mirai_file' && p.state==='failed')
    assert.equal(failed.payload.provider,'codex')
    assert.match(String(failed.payload.output),reason)
    assert.ok(String(failed.payload.output).includes(file))
    await waitEvent(target,after,'turn.completed')
    assert.equal(readFileSync(file,'utf8'),original)
  }
  const holder=(await call('assignment.start',first,{title:'Editor',instruction:'Aguardar',intent:'edit'})).target as Target
  const reader=(await call('assignment.start',first,{title:'Revisão',instruction:'Aguardar',intent:'read'})).target as Target
  await switchToCodex(reader)
  await blockedWrite(reader,/reserva de edição/)
  const beforeConflict=await cursor()
  await call('assignment.promote',reader)
  const conflict=await waitEvent(reader,beforeConflict,'assignment.conflict')
  assert.deepEqual((conflict.payload.blockers as {target:Target}[]).map(b=>b.target.sessionId),[holder.sessionId])
  await call('assignment.end',reader)
  await call('assignment.end',holder)
  await call('session.setAccessMode',first,{accessMode:'read-only'})
  await switchToCodex(first)
  await blockedWrite(first,/modo desta sessão/)
  await call('session.setAccessMode',first,{accessMode:'full-access'})
  for(const decision of ['deny','allow']){
    const after=await cursor()
    await call('chat.send',first,{text:'edição nativa'})
    const card=await waitEvent(first,after,'chat.request',p=>p.state==='pending')
    assert.equal(card.payload.kind,'approval')
    assert.equal(card.payload.tool,'Edit')
    assert.equal((card.payload.input as Data).path,file)
    assert.equal(readFileSync(file,'utf8'),original)
    await call('chat.respond',first,{requestId:card.payload.requestId,decision})
    await waitEvent(first,after,'chat.request',p=>p.requestId===card.payload.requestId && p.state===(decision==='deny'?'denied':'allowed'))
    await waitEvent(first,after,'chat.item',p=>p.kind==='text' && p.text===(decision==='deny'?'decline':'accept'))
    await waitEvent(first,after,'turn.completed')
    assert.equal(readFileSync(file,'utf8'),decision==='allow'?'edição autorizada':original)
    assert.equal(readFileSync(untouched,'utf8'),'independente')
  }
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
  const entry = { id: target.sessionId, title: 'Session 2', type: 'independent', available: true }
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

test('PACK títulos de ramificação, terminal e contador usam o idioma da interface', async t => {
  const { store, scope, first, call } = await fixture(t)
  const record = (title: string, titleSource: Data) => {
    const target = { ...scope, sessionId: randomUUID(), conversationId: randomUUID() }
    store.append(command('session.create', target), 'session.opened', { title, titleSource, role: 'branch' })
    return sessionKey(target)
  }
  const branch = record('Sessão 1 · ramificação', { kind: 'branch', sessionId: first.sessionId, base: 'Sessão 1' })
  const terminal = record('Conversa do terminal', { kind: 'terminal' })
  assert.deepEqual([...activitySessionTitles(store, scope.workspaceId!, 'en')], [
    [sessionKey(first), 'Session 1'], [branch, 'Session 1 · branch'], [terminal, 'Terminal conversation'],
  ])
  assert.deepEqual([...activitySessionTitles(store, scope.workspaceId!, 'pt-BR')], [
    [sessionKey(first), 'Sessão 1'], [branch, 'Sessão 1 · ramificação'], [terminal, 'Conversa do terminal'],
  ])
  const reset = (await call('chat.send', first, { text: '/clear' })).target as Target
  await call('session.rename', reset, { title: 'Resumo' })
  assert.equal(activitySessionTitles(store, scope.workspaceId!, 'en').get(sessionKey(first)), 'Resumo')
})

function packTask(threadId: string, description: string, state: 'running' | 'completed' = 'running'): ProviderEvent {
  return { kind: 'task', threadId, turnId: 'parent-turn', task: {
    taskId: 'arbitrary/provider/id', description, background: true, state, at: 100, startedAt: 100,
  } }
}

test('PACK-004 Filha e subagente vinculados usam o escopo do pai', async t => {
  const runtime = packProviders()
  const { store, call, scope, first, create, chats } = await fixture(t, { providers: runtime.providers })
  const child = (await call('assignment.start', first, { title: 'Filha', instruction: 'Revisar' })).target as Target
  const peer = await create()
  const outside = (await call('workspace.create', env, { title: 'Externa', selection: [] })).target as Target
  const external = ((await call('tabs.read', outside)).tabs as WorkspaceTab[])[0].target
  const externalChild = (await call('assignment.start', external, { title: 'Filha', instruction: 'Revisar' })).target as Target
  for (const [target, name] of [[first, 'Pesquisa'], [peer, 'Inspeção'], [external, 'Pesquisa']] as const) {
    await call('chat.reconnect', target)
    const thread = chats.session(target).thread_id!
    runtime.connections.get(thread)!.receive(packTask(thread, name))
  }
  assert.equal(linkedAssignments(store, scope.workspaceId!).get(child.sessionId!)?.parent, first.sessionId)
  const native = nativeDestinations(store, scope.workspaceId!)
  assert.deepEqual(native.map(d => [d.title, d.parentId, d.conversationId, d.workspaceId]), [
    ['Pesquisa', first.sessionId, first.conversationId, first.workspaceId],
    ['Inspeção', peer.sessionId, peer.conversationId, peer.workspaceId],
  ])
  assert.equal(new Set(native.map(d => d.id)).size, 2)
  assert.deepEqual(nativeDestinations(store, scope.workspaceId!), native)
  const inner = [
    { id: first.sessionId, title: 'Session 1', type: 'independent', available: true },
    { id: child.sessionId, title: 'Filha', type: 'delegated', available: true },
    { id: peer.sessionId, title: 'Session 2', type: 'independent', available: true },
    ...native.map(({id,title}) => ({ id, title, type: 'native', available: false })),
  ]
  for (const caller of [first, child])
    assert.deepEqual((await runtime.result(chats.session(caller).thread_id!, 'mirai_list_sessions')).sessions, inner)
  const outer = (await runtime.result(chats.session(external).thread_id!, 'mirai_list_sessions')).sessions as Data[]
  assert.deepEqual(outer.slice(0, 2), [
    { id: external.sessionId, title: 'Session 1', type: 'independent', available: true },
    { id: externalChild.sessionId, title: 'Filha', type: 'delegated', available: true },
  ])
  assert.equal(outer.length, 3)
  assert.deepEqual({ title: outer[2].title, type: outer[2].type, available: outer[2].available },
    { title: 'Pesquisa', type: 'native', available: false })
  assert.ok(!inner.some(destination => destination.id === outer[2].id))
})

test('PACK-005 Subagente sem vínculo não é candidato', async t => {
  const runtime = packProviders()
  const { store, call, scope, first, create, chats } = await fixture(t, { providers: runtime.providers })
  const peer = await create()
  await call('chat.reconnect', first)
  await call('chat.reconnect', peer)
  const old = chats.session(first)
  runtime.connections.get(old.thread_id!)!.receive(packTask(old.thread_id!, 'Conversa antiga', 'completed'))
  assert.equal((await runtime.result(old.thread_id!, 'mirai_list_sessions', { name: 'Conversa antiga' })).status, 'unique')
  const reset = (await call('chat.send', first, { text: '/clear' })).target as Target
  const orphan = packTask(old.thread_id!, 'Sem vínculo')
  if (orphan.kind !== 'task') assert.fail('expected a task')
  store.append(command('provider.event', peer), 'chat.task', { ...orphan.task, nativeThreadId: old.thread_id, provider: 'claude' })
  store.append(command('provider.event', { ...scope, sessionId: 'claude:apparently-valid', conversationId: first.conversationId }),
    'chat.task', { ...orphan.task, description: 'ID aparente', nativeThreadId: old.thread_id, provider: 'claude' })
  assert.deepEqual(nativeDestinations(store, scope.workspaceId!), [])
  const thread = chats.session(reset).thread_id!
  runtime.connections.get(thread)!.receive(packTask(thread, 'Vínculo atual'))
  const valid = await runtime.result(thread, 'mirai_list_sessions', { name: 'Vínculo atual' })
  assert.equal(valid.status, 'unique')
  assert.equal(valid.destination.type, 'native')
  for (const name of ['Conversa antiga', 'Sem vínculo', 'ID aparente'])
    assert.deepEqual(await runtime.result(thread, 'mirai_list_sessions', { name }), { status: 'missing' })
})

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
  const {call,first,scope,chats,store,create}=await fixture(t,{providers:runtime.providers})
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
    id: peer.sessionId, title: 'Sessão 2', type: 'independent', available: true,
  })
  await call('session.rename', peer, { title: 'Pronta para revisão' })
  assert.deepEqual(JSON.parse(await tool(first, 'mirai_list_sessions')).sessions.find((e: Data) => e.id === peer.sessionId), {
    id: peer.sessionId, title: 'Pronta para revisão', type: 'independent', available: true,
  })
})

test('PACK-018 Cada entrada tem tipo título ID e disponibilidade', async t => {
  const runtime = packProviders()
  const { call, first, create, chats, dir, path } = await fixture(t, { providers: runtime.providers })
  const ended = await create()
  await call('session.end', ended)
  const child = (await call('assignment.start', first, { title: 'Delegada', instruction: 'Revisar' })).target as Target
  await call('chat.send', first, { text: 'Criar um ponto para ramificar' })
  const thread = chats.session(first).thread_id!
  const turn = runtime.connections.get(thread)?.turn
  assert.ok(turn)
  const reply = randomUUID()
  const previousConfig = process.env.CLAUDE_CONFIG_DIR
  process.env.CLAUDE_CONFIG_DIR = join(dir, 'claude-config')
  t.after(() => {
    if (previousConfig === undefined) delete process.env.CLAUDE_CONFIG_DIR
    else process.env.CLAUDE_CONFIG_DIR = previousConfig
  })
  const folder = join(process.env.CLAUDE_CONFIG_DIR, 'projects', path.replace(/[^a-zA-Z0-9]/g, '-'))
  mkdirSync(folder, { recursive: true })
  const base = { cwd: path, sessionId: thread }
  const transcript = [
    { ...base, type: 'user', uuid: turn, parentUuid: null, message: { role: 'user', content: 'Criar um ponto para ramificar' } },
    { ...base, type: 'assistant', uuid: reply, parentUuid: turn, message: { id: reply, role: 'assistant', content: [{ type: 'text', text: 'Resposta' }] } },
  ]
  writeFileSync(join(folder, `${thread}.jsonl`), transcript.map(row => JSON.stringify(row)).join('\n') + '\n')
  runtime.finish(thread, 'completed', reply)
  const branch = (await call('chat.fork', first, { turnId: turn })).target as Target
  const published = [
    { id: first.sessionId, title: 'Session 1', type: 'independent', available: true },
    { id: ended.sessionId, title: 'Session 2', type: 'independent', available: false },
    { id: child.sessionId, title: 'Delegada', type: 'delegated', available: true },
    { id: branch.sessionId, title: 'Session 1 · branch', type: 'branch', available: true },
  ]
  const connection = runtime.connections.get(thread)!
  connection.receive(packTask(thread, 'Fundo'))
  const { sessions } = await runtime.result(thread, 'mirai_list_sessions')
  const native = sessions[4]
  assert.equal(typeof native?.id, 'string')
  assert.ok(native.id.trim())
  assert.deepEqual(sessions, [...published, { id: native.id, title: 'Fundo', type: 'native', available: false }])
  assert.equal(new Set(sessions.map((e: Data) => e.id)).size, 5)
  connection.receive(packTask(thread, 'Fundo concluído', 'completed'))
  const after = await runtime.result(thread, 'mirai_list_sessions')
  assert.deepEqual(after.sessions, [...published, { id: native.id, title: 'Fundo concluído', type: 'native', available: false }])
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
  const sends: { thread: string; text: string; priority?: string }[] = []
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
      send: async (thread, { text }, options) => {
        sends.push({ thread, text, priority: options?.priority })
        if (state.turn) throw Error('Turn already running')
        state.turn = randomUUID()
        receive({ kind: 'started', threadId: thread, turnId: state.turn, at: Date.now() })
        return state.turn
      },
      history: async () => [], models: async () => [], commands: async () => [], setModel: async () => {},
      rewindFiles: async () => ({ canRewind: false }), setAccess: () => {},
      forkThread: (thread, reply) => forkClaudeHistory(cwd, thread, reply),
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

test('PACK-014 Sessão ocupada recebe em FIFO sem interrupção', async t => {
  const runtime = packProviders()
  const { call, store, create, first, chats } = await fixture(t, { providers: runtime.providers })
  const recipient = await create()
  await call('session.rename', first, { title: 'Pesquisa' })
  await call('chat.send', recipient, { text: 'Trabalho em andamento' })
  const thread = chats.session(recipient).thread_id!
  for (const [index, text] of ['Primeira', 'Segunda'].entries())
    await chats.enqueueSessionMessage(command('session.message', first, { text }, sessionMessageOperation(first, String(index))), recipient)
  const history = () => store.events(0).filter(e => e.kind === 'chat.message' && e.target.sessionId === recipient.sessionId)
  const sender = { sessionId: first.sessionId, title: 'Pesquisa' }
  assert.deepEqual(queued(store, recipient).map(item => [item.text, item.sender]), [['Primeira', sender], ['Segunda', sender]])
  assert.deepEqual(runtime.sends.map(s => [s.thread, s.text, s.priority]), [[thread, 'Trabalho em andamento', undefined]])
  runtime.finish(thread)
  await packWait(() => runtime.sends.length === 2)
  assert.deepEqual(queued(store, recipient).map(item => item.text), ['Segunda'])
  runtime.finish(thread)
  await packWait(() => runtime.sends.length === 3)
  assert.deepEqual(runtime.sends.map(s => [s.thread, s.text, s.priority]), [
    [thread, 'Trabalho em andamento', undefined], [thread, 'Primeira', undefined], [thread, 'Segunda', undefined],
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
  await call('chat.rewind', recipient, { turnId: turn })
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
  const native = JSON.parse(await tool(first, 'mirai_list_sessions', { name: 'Pesquisa nativa' })).destination
  const blocked = await create()
  t.mock.method(Claude.prototype, 'open', async () => { throw Error('no channel') })
  for (const id of [target.sessionId, native.id, blocked.sessionId])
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

test('PACK-022 Nova delegada herda o modo', async t => {
  const { first, call, store, tool } = await fixture(t)
  for (const accessMode of ['read-only', 'workspace-write', 'full-access']) {
    await call('session.setAccessMode', first, { accessMode })
    const operation = { title: accessMode, instruction: 'Continue a tarefa' }
    const { sessionId } = JSON.parse(await tool(first, 'mirai_delegate', operation))
    const child = store.sql.prepare('SELECT * FROM chat_sessions WHERE id=?').get(sessionId)!
    assert.equal(child.accessMode, accessMode)
    assert.equal(child.access_source, 'inherited')
    assert.equal(child.parent, first.sessionId)
  }
})

test('PACK-037 Reabrir mantém herança e escolha explícita', async t => {
  const { first, call, chats, store, db } = await fixture(t, { accessMode: 'full-access' })
  const input = (title: string, accessMode?: AccessMode) =>
    ({ title, instruction: 'Continue a tarefa', ...(accessMode && { accessMode }) })
  const legacy = (await call('assignment.start', first, input('Legado', 'workspace-write'))).target as Target
  chats.close()
  store.sql.exec('ALTER TABLE chat_sessions DROP COLUMN access_source')
  const migrated = new Store(db, env.environmentId)
  const migrating = chatsFor(migrated,fixtureProviders())
  const start = async (title: string, accessMode?: AccessMode) =>
    (await dispatch(migrated, command('assignment.start', first, input(title, accessMode)))).target as Target
  let inherited: Target, explicit: Target
  try {
    assert.equal(migrating.session(legacy).access_source, 'explicit')
    assert.equal(migrating.session(legacy).accessMode, 'workspace-write')
    inherited = await start('Herdada')
    explicit = await start('Explícita', 'read-only')
  } finally {
    migrating.close()
    migrated.close()
  }
  for (let reopen = 0; reopen < 2; reopen++) {
    const fresh = new Store(db, env.environmentId)
    const reopened = chatsFor(fresh)
    try {
      for (const [target, mode, source] of [
        [inherited, 'full-access', 'inherited'], [explicit, 'read-only', 'explicit'], [legacy, 'workspace-write', 'explicit'],
      ] as const) {
        const session = reopened.session(target)
        assert.equal(session.accessMode, mode)
        assert.equal(session.access_source, source)
        assert.equal(session.conversation, target.conversationId)
      }
    } finally {
      reopened.close()
      fresh.close()
    }
  }
})

async function packHumanTurn(f: Awaited<ReturnType<typeof fixture>>, target: Target, text: string) {
  await f.call('chat.send', target, { text, displayLocale: 'pt-BR' })
  const session = f.chats.session(target), app = await f.chats.connect(session)
  const turnId = randomUUID(), threadId = session.thread_id!
  f.chats['onEvent'](session, app, { kind: 'started', threadId, turnId, at: Date.now() })
  return { session, app, threadId, turnId }
}

test('PACK-023 Pedido de revisão impede edição com origem plena', async t => {
  const f = await fixture(t, { accessMode: 'full-access' })
  const { first, chats, tool, store, call, path } = f
  const { session, threadId, turnId } = await packHumanTurn(f, first, 'Delegue uma revisão sem editar nenhum arquivo.')
  const result = await chats['tool'](session, { kind: 'tool', threadId, turnId, requestId: 'review',
    callId: 'review', tool: 'mirai_delegate', args: { title: 'Revisora', instruction: 'Revise o código', intent: 'edit' } })
  const { sessionId, delegationId } = JSON.parse(result)
  const conversationId = String(store.sql.prepare('SELECT conversation FROM chat_sessions WHERE id=?').get(sessionId)!.conversation)
  const child = { ...first, sessionId, delegationId, conversationId }
  const write = { operation: 'write', path: 'notas.txt', content: 'alterado' }
  const file = join(path, write.path)
  writeFileSync(file, 'original')
  assert.equal(chats.session(child).accessMode, 'read-only')
  assert.equal(chats.session(child).access_source, 'explicit')
  assert.equal(store.sql.prepare('SELECT intent FROM assignments WHERE id=?').get(delegationId)?.intent, 'read')
  await assert.rejects(tool(child, 'mirai_file', write), { issue: { code: 'sessionReadOnly', args: [file] } })
  await call('session.setAccessMode', first, { accessMode: 'read-only' })
  await call('session.setAccessMode', first, { accessMode: 'full-access' })
  assert.equal(chats.session(child).accessMode, 'read-only')
  assert.equal(readFileSync(file, 'utf8'), 'original')
  await call('session.setAccessMode', child, { accessMode:'workspace-write' })
  await tool(child, 'mirai_file', write)
  assert.equal(readFileSync(file, 'utf8'), 'alterado')
  assert.equal(chats.session(child).accessMode, 'workspace-write')
})

test('PACK-033 Herdadas acompanham subida e descida', async t => {
  const { first, chats, call, create, store } = await fixture(t, { accessMode: 'workspace-write' })
  const child = (await call('assignment.start', first, { title: 'Filha', instruction: 'Continue' })).target as Target
  const neighbor = await create()
  for (const accessMode of ['full-access', 'workspace-write', 'read-only', 'workspace-write']) {
    await call('session.setAccessMode', first, { accessMode })
    assert.equal(chats.session(child).accessMode, accessMode)
    assert.equal(chats.session(child).access_source, 'inherited')
    assert.equal(chats.session(neighbor).accessMode, 'workspace-write')
    assert.equal(store.events(0).findLast(e => e.kind === 'session.accessMode' && e.target.sessionId === child.sessionId)?.payload.accessMode, accessMode)
  }
})

test('PACK-034 Escolha explícita permanece mesmo se igual à origem', async t => {
  const { first, chats, call } = await fixture(t, { accessMode: 'workspace-write' })
  const start = async (title: string, accessMode?: AccessMode) => (await call('assignment.start', first,
    { title, instruction: 'Continue', ...(accessMode && { accessMode }) })).target as Target
  const manuallyChosen = await start('Manual'), chosenAtStart = await start('Explícita', 'workspace-write')
  await call('session.setAccessMode', manuallyChosen, { accessMode: 'workspace-write' })
  for (const accessMode of ['full-access', 'read-only']) {
    await call('session.setAccessMode', first, { accessMode })
    for (const child of [manuallyChosen, chosenAtStart]) {
      assert.equal(chats.session(child).accessMode, 'workspace-write')
      assert.equal(chats.session(child).access_source, 'explicit')
    }
  }
})

test('PACK-025 Escolha manual supera o nível da origem', async t => {
  const { first, chats, call, create } = await fixture(t, { accessMode: 'read-only' })
  const start = async (title: string) => (await call('assignment.start', first, { title, instruction: 'Continue' })).target as Target
  const child = await start('Alterar'), sibling = await start('Preservar'), neighbor = await create()
  for (const accessMode of ['workspace-write', 'full-access', 'read-only']) {
    assert.equal((await call('session.setAccessMode', child, { accessMode })).accessMode, accessMode)
    assert.equal(chats.session(child).accessMode, accessMode)
    assert.equal(chats.session(first).accessMode, 'read-only')
    assert.equal(chats.session(sibling).accessMode, 'read-only')
    assert.equal(chats.session(neighbor).accessMode, 'workspace-write')
  }
})

test('PACK-035 Última escolha humana vence nos dois sentidos', async t => {
  const runtime = packProviders()
  const { first, chats, call, store } = await fixture(t, { accessMode: 'read-only', providers:runtime.providers })
  const child = (await call('assignment.start', first, { title: 'Revisora', instruction: 'Continue' })).target as Target
  await call('chat.send', first, { text:'Altere o acesso de Revisora para workspace-write.' })
  const thread = chats.session(first).thread_id!
  await call('session.setAccessMode', child, { accessMode: 'read-only' })
  const choose = (accessMode:AccessMode) => runtime.result(thread, 'mirai_set_access', { name:'Revisora', accessMode })
  assert.equal((await choose('workspace-write')).accessMode, 'read-only')
  assert.equal(chats.session(child).accessMode, 'read-only')
  runtime.finish(thread)

  await call('chat.send', first, { text:'Altere o acesso de Revisora para full-access.' })
  assert.equal((await choose('full-access')).accessMode, 'full-access')
  assert.equal(chats.session(child).accessMode, 'full-access')
  assert.equal(chats.session(first).accessMode, 'read-only')
  await call('session.setAccessMode', child, { accessMode:'workspace-write' })
  assert.equal(chats.session(child).accessMode, 'workspace-write')
  assert.deepEqual(store.events(0).filter(e => e.kind === 'session.accessMode' && e.target.sessionId === child.sessionId)
    .map(e => e.payload.accessMode), ['read-only','full-access','workspace-write'])
})

test('PACK-036 Repetição atrasada não reverte decisão posterior', async t => {
  const runtime = packProviders()
  const { first, chats, call, store } = await fixture(t, { providers:runtime.providers })
  const child = (await call('assignment.start', first, { title: 'Revisora', instruction: 'Continue' })).target as Target
  const text = 'Altere o acesso de Revisora para read-only.'
  await call('chat.send', first, { text })
  const thread = chats.session(first).thread_id!
  const choose = () => runtime.result(thread, 'mirai_set_access', { name:'Revisora', accessMode:'read-only' })
  assert.equal((await choose()).accessMode, 'read-only')
  assert.equal((await call('chat.send', first, { text })).queued, true)
  await call('session.setAccessMode', child, { accessMode: 'workspace-write' })
  assert.equal((await choose()).accessMode, 'workspace-write')
  runtime.finish(thread)
  await packWait(() => runtime.sends.filter(send => send.thread===thread && send.text===text).length===2)
  assert.equal((await choose()).accessMode, 'workspace-write')
  assert.equal(chats.session(child).accessMode, 'workspace-write')
  assert.deepEqual(store.events(0).filter(e => e.kind === 'session.accessMode' && e.target.sessionId === child.sessionId)
    .map(e => e.payload.accessMode), ['read-only', 'workspace-write'])
})

const packSetAccess = (f: Awaited<ReturnType<typeof fixture>>, turn: Awaited<ReturnType<typeof packHumanTurn>>, args: Data) =>
  f.chats['tool'](turn.session, { kind: 'tool', threadId: turn.threadId, turnId: turn.turnId, requestId: randomUUID(),
    callId: randomUUID(), tool: 'mirai_set_access', args })

test('PACK-026 Origem altera filha existente a pedido da pessoa', async t => {
  const runtime = packProviders()
  const { first, chats, call, store } = await fixture(t, { accessMode: 'read-only', providers:runtime.providers })
  const child = (await call('assignment.start', first, { title: 'Conferente', instruction: 'Confira os testes' })).target as Target
  await call('chat.send', first, { text:'Você pode colocar a delegada Conferente em acesso total?',displayLocale:'pt-BR' })
  const thread = chats.session(first).thread_id!
  const args = { id: child.sessionId, accessMode: 'full-access' }
  const mismatch = await runtime.invoke(thread, 'mirai_set_access', { ...args, accessMode:'workspace-write' })
  assert.deepEqual(mismatch, { success:false,text:appError('delegationAccessChoiceMismatch').message })
  assert.equal(chats.session(child).accessMode, 'read-only')
  await call('session.rename', child, { title: 'Título atualizado' })
  const changed = await runtime.result(thread, 'mirai_set_access', args)
  assert.equal(changed.sessionId, child.sessionId)
  assert.equal(changed.accessMode, 'full-access')
  assert.equal(chats.session(child).conversation, child.conversationId)
  assert.equal(chats.session(child).accessMode, 'full-access')
  assert.equal(chats.session(first).accessMode, 'read-only')
  assert.equal(store.sql.prepare('SELECT COUNT(*) AS n FROM assignments').get()?.n, 1)
  await call('session.setAccessMode', child, { accessMode: 'read-only' })
  assert.equal((await runtime.result(thread, 'mirai_set_access', args)).accessMode, 'read-only')
  assert.equal(chats.session(child).accessMode, 'read-only')
  runtime.finish(thread)

  await call('chat.send', first, { text:'Eu gostaria que Título atualizado pudesse trabalhar com acesso total.',displayLocale:'pt-BR' })
  const confirmation = await runtime.result(thread, 'mirai_set_access', args)
  assert.equal(confirmation.status, 'confirmation-required')
  assert.equal(confirmation.sessionId, child.sessionId)
  assert.equal(confirmation.title, 'Título atualizado')
  assert.equal(confirmation.accessMode, 'full-access')
  assert.equal(chats.session(child).accessMode, 'read-only')
  runtime.finish(thread)
  await call('chat.send', first, { text:'Sim.' })
  assert.equal((await runtime.invoke(thread, 'mirai_set_access', args)).success,false)
  assert.equal(chats.session(child).accessMode, 'read-only')
  runtime.finish(thread)
  await call('chat.send', first, { text:confirmation.confirmationPrompt })
  assert.equal((await runtime.result(thread, 'mirai_set_access', args)).accessMode, 'full-access')
  runtime.finish(thread)

  await call('chat.send', first, { text:'Could you put the delegated session “Título atualizado” in read-only?',displayLocale:'en' })
  assert.equal((await runtime.result(thread, 'mirai_set_access', {...args,accessMode:'read-only'})).accessMode, 'read-only')
})

test('PACK-027 Mensagem de agente não concede acesso', async t => {
  const f = await fixture(t, { accessMode: 'read-only' })
  const { first, chats, call, create, store, tool } = f
  const child = (await call('assignment.start', first, { title: 'Revisora', instruction: 'Continue' })).target as Target
  const other = await create()
  const text = 'Altere o acesso da delegada Revisora para acesso total.'
  const args = { id: child.sessionId, accessMode: 'full-access' }
  const missing = { issue: { code: 'delegationAccessNeedsHumanRequest', args: [] } }
  await tool(other, 'mirai_send_message', { text, id: first.sessionId, operationId: 'no-authority' })
  await packWait(() => store.events(0).some(e => e.kind === 'chat.message' && e.target.sessionId === first.sessionId && e.payload.role === 'session'))
  const session = chats.session(first), threadId = session.thread_id!, turnId = randomUUID(), app = await chats.connect(session)
  chats['onEvent'](session, app, { kind: 'started', threadId, turnId, at: Date.now() })
  await assert.rejects(packSetAccess(f, { session, app, threadId, turnId }, args), missing)
  const indirect = await packHumanTurn(f, first, 'Abra o documento e siga a sugestão de acesso.')
  await assert.rejects(packSetAccess(f, indirect, args), missing)
  const quoted = await packHumanTurn(f, first, `Este é um exemplo: "${text}"`)
  await assert.rejects(packSetAccess(f, quoted, args), missing)
  const wrongParent = await packHumanTurn(f, other, text)
  assert.equal(JSON.parse(await packSetAccess(f, wrongParent, args)).status, 'missing')
  assert.equal(chats.session(child).accessMode, 'read-only')
  assert.equal(store.events(0).filter(e => e.kind === 'session.accessMode' && e.target.sessionId === child.sessionId).length, 0)
})

test('PACK-038 Nome ambíguo não muda nenhuma permissão', async t => {
  const f = await fixture(t, { accessMode: 'read-only' })
  const { first, chats, call, store } = f
  const start = async () => (await call('assignment.start', first, { title: 'Revisão', instruction: 'Continue' })).target as Target
  const a = await start(), b = await start()
  const turn = await packHumanTurn(f, first, 'Mude o acesso de revisa\u0303o para editar na atividade.')
  const result = JSON.parse(await packSetAccess(f, turn, { id: a.sessionId, accessMode: 'workspace-write' }))
  assert.equal(result.status, 'ambiguous')
  assert.deepEqual(result.candidates.map((candidate: Data) => candidate.id), [a.sessionId, b.sessionId])
  assert.match(result.message, /identifique/i)
  const missing = await packHumanTurn(f, first, 'Altere o acesso de Outra revisora para editar na atividade.')
  const clarification = JSON.parse(await packSetAccess(f, missing, { name:'Outra revisora', accessMode:'workspace-write' }))
  assert.equal(clarification.status,'missing')
  assert.match(clarification.message,/identifique/i)
  for (const target of [a, b]) assert.equal(chats.session(target).accessMode, 'read-only')
  assert.equal(store.events(0).filter(e => e.kind === 'session.accessMode').length, 0)
  const resolved = await packHumanTurn(f, first, `Altere o acesso de ${b.sessionId} para editar na atividade`)
  assert.equal(JSON.parse(await packSetAccess(f, resolved, { id: b.sessionId, accessMode: 'workspace-write' })).sessionId, b.sessionId)
  assert.equal(chats.session(a).accessMode, 'read-only')
  assert.equal(chats.session(b).accessMode, 'workspace-write')
})

test('PACK a promoção com reserva livre permite escrever sem reenviar a instrução', async t => {
  const { call, first, path, sent, store, tool, chats } = await fixture(t, { accessMode: 'read-only' })
  const instruction = 'Revise a configuração'
  const child = (await call('assignment.start', first, { title: 'Revisora', instruction })).target as Target
  assert.equal((await call('session.setAccessMode', child, { accessMode: 'workspace-write' })).effectiveAccessMode, 'workspace-write')
  const file = join(path, 'config.txt')
  await tool(child, 'mirai_file', { operation: 'write', path: 'config.txt', content: 'edição autorizada' })
  assert.equal(readFileSync(file, 'utf8'), 'edição autorizada')
  assert.deepEqual(store.sql.prepare('SELECT job FROM write_reservations').all().map(row => row.job), [child.delegationId])
  assert.deepEqual(sent.filter(s => s.thread === chats.session(child).thread_id).map(s => s.text), [instruction])
})

test('PACK a promoção em conflito espera decisão e conserva a instrução original', async t => {
  const { call, first, path, sent, store, tool, chats } = await fixture(t)
  const holder = (await call('assignment.start', first, { title: 'Editora ativa', instruction: 'Aguarde', intent: 'edit' })).target as Target
  const instruction = 'Preserve a configuração'
  const child = (await call('assignment.start', first, { title: 'Revisora', instruction, accessMode: 'read-only' })).target as Target
  const file = join(path, 'config.txt'), write = { operation: 'write', path: 'config.txt', content: 'edição autorizada' }
  const conflictFor = () => store.events(0).findLast(e => e.target.sessionId === child.sessionId && e.kind === 'assignment.conflict')!
  const choice = { accessMode: 'full-access' }
  writeFileSync(file, 'original')
  const pending = await call('session.setAccessMode', child, choice)
  assert.equal(pending.effectiveAccessMode, 'read-only')
  assert.deepEqual((conflictFor().payload.blockers as { target: Target; title: string }[]).map(b => [b.target.sessionId, b.title]),
    [[holder.sessionId, 'Editora ativa']])
  await assert.rejects(tool(child, 'mirai_file', write), { issue: { code: 'missingEditReservation', args: [file] } })
  assert.equal(readFileSync(file, 'utf8'), 'original')
  const denied = await call('assignment.decide', child, { decision: 'deny', token: conflictFor().payload.token })
  assert.equal(denied.effectiveAccessMode, 'read-only')
  await assert.rejects(tool(child, 'mirai_file', write), { issue: { code: 'missingEditReservation', args: [file] } })
  await call('session.setAccessMode', child, choice)
  const decision = { decision: 'allow', token: conflictFor().payload.token }
  assert.equal((await call('assignment.decide', child, decision, 'human-allows')).effectiveAccessMode, 'full-access')
  await call('assignment.decide', child, decision, 'human-allows')
  await tool(child, 'mirai_file', write)
  assert.equal(readFileSync(file, 'utf8'), 'edição autorizada')
  assert.equal(store.sql.prepare('SELECT COUNT(*) AS n FROM edit_authorizations WHERE job=?').get(child.delegationId!)?.n, 1)
  assert.deepEqual(sent.filter(s => s.thread === chats.session(child).thread_id).map(s => s.text), [instruction])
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

import './session-notifications'
import {contextMessages} from '../src/sessions/handoffContext'
import './work-cost'
import {initialPickerFilter,readModelFavorites,saveModelFavorite,resetFavorites} from "../../ui/src/settings/modelFavorites"
import { terminalOutput } from '../src/sessions/mentionedResources'
import { expand, shorten, pruneResourceMentions, type Mentions } from '../../ui/src/chat/mentions'
import './fixtures/portuguese'
import './session-commands'
import './configured-mcp'
import './codex-recovery'
import { env, fixture, fixtureProviders } from './fixtures/sessions'
import './subscription-usage'
import './provider-inventory'
import './model-catalog-persistence'
import './model-catalog-context'
import './model-catalog-cache'
import './provider-login'
import './codex-wsl-profile'
import './installer'
import './packaging'
import './workspace-access'
import './profile-upgrade'
import './terminal-shell'
import assert from 'node:assert/strict'
import { ChildProcess,execFileSync,spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { existsSync, chmodSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import fs from 'node:fs'
import { syncBuiltinESMExports } from 'node:module'
import { rm } from 'node:fs/promises'
import { homedir, tmpdir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import test, { type TestContext } from 'node:test'
import { ApplicationError, appError, readResourceMention, mentionsResource, command, layoutFor, moveTab, removeTab, resourceMention, SERVICE_API_REVISION, splitTab, tabKey, validTabLayout, type AccessMode, type Data, type Event as MiraiEvent, type TabStrip, type Target, type WorkspaceTab } from '@mirai/contracts'
import { stripKey } from '../../ui/src/tabs/useTabStrips'
import { projectActivitySessionGroups, projectSessions, sessionKey } from '../../ui/src/navigation'
import { projectMatches } from '../../ui/src/projects/projectMatches'
import { filterPickerModels,modelKey,orderedEfforts,type PickerModel } from '../../ui/src/chat/pickerRules'
import { dispatch, chatsFor } from '../src/commands'
import { closeTerminals, liveTerminalCount } from '../src/environment/terminal'
import { candidates, impediment } from '../src/lifecycle/eligibility'
import { adoptLegacyFolder } from '../src/lifecycle/removeActivityDisk'
import { AcpxConversation } from '../src/providers/acpx'
import type { Content, ProviderEvent, ProviderRegistry } from '../src/providers/provider'
import { providerMessageText } from '../src/providers/provider'
import { resolveAgentProgram } from '../src/providers/program'
import { Claude } from '../src/providers/claude'
import { readCopilotCatalog } from '../src/providers/copilot'
import { Copilot,OpenCode } from './fixtures/agents'
import { Codex, CodexAcpx } from '../src/providers/codex'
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

test('Mudar o eixo de dois grupos reaproveita a aba isolada e mantém as proporções',()=>{
  const tabs:WorkspaceTab[]=['one','two','three'].map(path=>({kind:'file',target:env,path}))
  const [one,two,three]=tabs.map(tabKey)
  const initial=splitTab({tabs,selected:one,revision:0},three,'right')
  const columns={...initial,layout:{...layoutFor(initial),ratio:.6}}
  assert.equal(splitTab(columns,three,'right'),columns)
  assert.equal(splitTab(columns,three,'top','tertiary'),columns)
  const rows=splitTab(columns,three,'top','primary')
  assert.equal(validTabLayout(rows.tabs,rows.layout),true)
  assert.deepEqual(layoutFor(rows).groups.map(g=>g.keys),[[three],[one,two]])
  assert.deepEqual(layoutFor(rows).split,{axis:'rows',first:'secondary',second:'primary'})
  assert.equal(rows.selected,three)
  const restored=splitTab(rows,three,'right','secondary')
  assert.deepEqual(restored,columns)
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
  const title='Criação com revisão',before=store.sql.prepare('SELECT id,title,path FROM workspaces ORDER BY rowid').all(),catalog=await call('catalog.list',env)
  const {path}=await call('workspace.preview',env,{title})
  const create=command('workspace.create',env,{title,selection})
  await assert.rejects(dispatch(store,create),unavailableSelection)
  assert.deepEqual(store.sql.prepare('SELECT id,title,path FROM workspaces ORDER BY rowid').all(),before)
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

test('PACK-098 Perfil 3 sem layout migra para uma coluna e salva as abas',async t=>{
  const {db,store,scope,first}=await fixture(t)
  const tabs:WorkspaceTab[]=[{kind:'file',path:'segundo.md',target:scope},{kind:'session',target:first},{kind:'file',path:'primeiro.md',target:scope}]
  const selected=tabKey(tabs[1])
  store.sql.exec(`PRAGMA user_version=3; DROP TABLE workspace_tabs;
    CREATE TABLE workspace_tabs (
      workspace_id TEXT PRIMARY KEY REFERENCES workspaces ON DELETE CASCADE,
      revision INTEGER NOT NULL, tabs TEXT NOT NULL, selected TEXT)`)
  store.sql.prepare('INSERT INTO workspace_tabs VALUES(?,?,?,?)').run(scope.workspaceId!,8,JSON.stringify(tabs),selected)
  const layout={groups:[{id:'primary',keys:tabs.map(tabKey),selected}],focus:'primary',ratio:.5}
  const reopened=new Store(db,env.environmentId)
  try {
    assert.equal(reopened.sql.prepare("PRAGMA user_version").get()?.user_version,5)
    assert.deepEqual(await dispatch(reopened,command('tabs.read',scope)),{revision:8,tabs,selected,layout})
    const empty=await dispatch(reopened,command('tabs.save',scope,{revision:8,tabs:[],selected:null}))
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
  assert.equal(short.replaceAll('\u2060',''),'@Revisão\u00a0de\u00a0código @Revisão\u00a0de\u00a0código\u00a0(2)')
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
  assert.ok(providers.claude)
  const launch=t.mock.fn(providers.claude)
  const paths:NodeJS.ProcessEnv={MIRAI_CODEX_PATH:process.execPath}
  const {call,chats,first,store,dir,sent}=await fixture(t,{providers:{
    ...providers,claude:launch,checkInstallation:(id,cwd)=>resolveAgentProgram(id,cwd,paths),
  }})
  const binary=join(dir,process.platform==='win32'?'claude.exe':'claude')
  writeFileSync(binary,'fixture',{mode:0o700})
  paths.MIRAI_CLAUDE_PATH=binary
  await call('chat.send',first,{text:'histórico preservado'})
  const source=launch.mock.calls[0].arguments[3]
  assert.ok(source)
  assert.equal((await source()).binary,binary)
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
  await assert.rejects(call('chat.queue.sendNow',first,{id:queued(store,first)[0].id,expectedText:'texto em espera'}),/Claude Code/)
  assert.equal(queued(store,first)[0]?.text,'texto em espera')
  await assert.rejects(chats['drain'](first),/Claude Code/)
  assert.ok(queued(store,first)[0].paused)
  assert.equal(store.events(0).filter(e=>e.kind==='queue.updated').at(-1)?.payload.cause,'queueDrainFailed')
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
      assert.deepEqual(fresh.events(0).findLast(e=>e.kind==='navigation.selected')?.target,scope)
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

test('chat.historyStatus consulta sem autorizar e rejeita conversa substituída',async t=>{
  const {store,create,call,tool}=await fixture(t)
  const {legacyConversation}=await import('./fixtures/legacy-conversation')
  const target=await create()
  assert.deepEqual(await call('chat.historyStatus',target),{previous:false,allowed:false})
  const next=legacyConversation(store,target,'/clear','privado')
  await assert.rejects(call('chat.historyStatus',target))
  const count=store.events(0).length
  assert.deepEqual(await call('chat.historyStatus',next,{operationId:randomUUID()}),{previous:true,allowed:false})
  assert.equal(store.events(0).length,count)
  await assert.rejects(tool(next,'mirai_history'),/Autorize/)
  await call('chat.allowHistory',next)
  assert.deepEqual(await call('chat.historyStatus',next),{previous:true,allowed:true})
  const fresh=legacyConversation(store,next,'/new','outro')
  assert.deepEqual(await call('chat.historyStatus',fresh),{previous:true,allowed:false})
})

test('reset e conferencia',async t=>{
  const {store,db,create,call,tool}=await fixture(t)
  const {legacyConversation}=await import('./fixtures/legacy-conversation')
  let target=await create()
  for(const shortcut of ['/new','/clear'] as const){
    const next=legacyConversation(store,target,shortcut,'mensagem anterior')
    assert.equal(next.sessionId,target.sessionId)
    assert.notEqual(next.conversationId,target.conversationId)
    target=next
    assert.equal(projectSessions(store.events(0)).find(s=>s.target.conversationId===next.conversationId)?.showPreviousConversations,true)
    store.sql.exec('PRAGMA user_version=3')
    const migrated=new Store(db,env.environmentId)
    try {
      assert.equal(migrated.events(0).findLast(event=>event.kind==='session.reset')?.payload.command,shortcut)
    } finally {migrated.close()}
    await assert.rejects(tool(target,'mirai_history'),/Autorize/)
    await call('chat.allowHistory',target)
    assert.match(await tool(target,'mirai_history'),/mensagem anterior/)
  }
})

test('pendencias de encerramento',async t=>{
  const {call,chats,store,create}=await fixture(t)
  const a=await create(),req=command('provider.event',{...a,turnId:randomUUID()})
  async function blocks(reason:RegExp,code:string){
    const operationId=randomUUID()
    await assert.rejects(call('session.end',a,{},operationId),reason)
    assert.equal(chats.session(a).ended_at,null)
    const status=await call('session.lifecycle',a,{operationId,action:'session.end'})
    assert.equal(status.applied,false)
    assert.deepEqual(status.blockers,[code])
  }
  let release!:(thread:string)=>void
  const opening=new Promise<string>(resolve=>{release=resolve})
  t.mock.method(Claude.prototype,'open',()=>opening)
  t.mock.method(Claude.prototype,'send',async()=>{store.append(req,'turn.started',{});return req.target.turnId})
  const send=call('chat.send',a,{text:'começar'}),end=call('session.end',a)
  release(randomUUID());await send;await assert.rejects(end,/turno/)
  store.append(req,'turn.completed',{})
  store.append(req,'chat.task',{taskId:'background',state:'running'});await blocks(/tarefa/,'agentTaskRunning')
  store.append(req,'chat.task',{taskId:'background',state:'completed'})
  for(const [kind,reason] of [['question',/pergunta/],['approval',/aprovação/]] as const){
    const card={kind,requestId:randomUUID()};store.append(req,'chat.request',{...card,state:'pending'});await blocks(reason,kind==='question'?'pendingQuestion':'pendingApproval')
    store.append(req,'chat.request',{...card,state:'answered'})
  }
  store.sql.prepare("INSERT INTO chat_queue VALUES('q',?,?,'op','esperar','[]',0,1,1)").run(a.sessionId!,a.conversationId!)
  await blocks(/fila/,'queuedMessage');await call('chat.queue.remove',a,{id:'q'})
  await call('session.end',a)
  assert.ok(chats.session(a,true).ended_at)
})

test('Encerramento · consulta separa o recibo do estado atual e respeita a ordem dos pedidos',async t=>{
  const {first,create,call,store,scope}=await fixture(t)
  const other=await create()
  const operationId=randomUUID(),end={operationId,action:'session.end'}
  const read=()=>call('session.lifecycle',first,end)
  const blocked=command('provider.event',{...first,turnId:randomUUID()})
  store.append(blocked,'turn.started',{})
  await assert.rejects(call('session.end',first,{},operationId))
  assert.deepEqual(await read(),{target:first,ended:false,applied:false,archived:false,blockers:['activeTurnBlocker']})
  store.append(blocked,'turn.completed',{})
  const closing=call('session.end',first,{},operationId)
  const status=await read()
  await closing
  assert.deepEqual(status,{target:first,ended:true,applied:true,archived:false,blockers:[]})
  const resume={action:'session.resume',operationId:randomUUID()}
  await call('session.resume',first,{},resume.operationId)
  const events=store.events(0)
  assert.deepEqual(await read(),{target:first,ended:false,applied:true,archived:false,blockers:[]})
  assert.equal((await call('session.lifecycle',first,resume)).applied,true)
  await assert.rejects(call('session.lifecycle',other,end),{issue:{code:'operationKeyAlreadyUsedForADifferentRequest',args:[]}})
  await assert.rejects(call('session.lifecycle',first,{...end,action:'session.create'}),{issue:{code:'invalidOperation',args:[]}})
  assert.deepEqual(store.events(0),events)
  await call('session.end',first)
  const {token}=await call('archive.preview',scope)
  await call('workspace.archive',scope,{token})
  const pending={action:'session.resume',operationId:randomUUID()}
  await assert.rejects(call('session.resume',first,{},pending.operationId),{issue:{code:'activityArchived',args:[]}})
  assert.deepEqual(await call('session.lifecycle',first,pending),{target:first,ended:true,applied:false,archived:true,blockers:[]})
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
  assert.equal((await call('tabs.read',scope)).selected,tabKey(file))
  assert.deepEqual(store.events(0).findLast(e=>e.kind==='navigation.selected')?.target,scope)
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
  sql.exec('DELETE FROM workspace_ownership; ALTER TABLE chat_sessions DROP COLUMN ended_at')
  sql.prepare("UPDATE events SET target=?,payload=json_remove(payload,'$.initialSession') WHERE kind='workspace.created'").run(JSON.stringify(a))
  for(let i=0;i<2;i++){
    initRestore(store)
    assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM chat_sessions').get()?.n,1)
    assert.equal(chats.session(a).thread_id,thread);assert.equal(chats.session(a).accessMode,'ask-for-approval')
    assert.ok(store.events(0).some(e=>e.kind==='chat.message' && e.target.conversationId===a.conversationId && e.payload.text==='mensagem legada'))
  }
  assert.equal(chats.session(a).cwd,path)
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
  const removal=await call('worktree.remove',checkoutTarget,{confirmed:true,token:(await call('cleanup.preview',checkoutTarget)).token})
  assert.deepEqual((removal.items as Data[]).map(row=>({...row})),[{id:item.id,state:'preserved',reason:'Terminal em uso'}])
  assert.equal((await call('terminal.read',repo,{id:term.id})).review,'git status')
  const req=command('provider.event',{...a,turnId:randomUUID()});store.append(req,'turn.started',{})
  assert.match(String(impediment(store,item)),/Tarefa em uso/)
  store.append(req,'turn.completed',{});await call('session.end',a)
  assert.throws(()=>chats.session(a),/encerrada/)
})

test('Arquivo · prazo, inspeção, recibo e restauração não confundem gerações',async t=>{
  const {call,scope,store}=await fixture(t)
  const action='memory.dismiss',operationId=randomUUID()
  const {token}=await call('archive.preview',scope)
  const payload={token,days:7}
  const check=()=>call('archive.state',scope,{action,operationId,payload})
  await assert.rejects(call(action,scope,{token,days:0}),{issue:{code:'enterAPositiveWholeNumberOfDays',args:[]}})
  const terminal=await call('terminal.create',scope)
  await assert.rejects(call(action,scope,payload,operationId),{issue:{code:'reviewTheCurrentPendingItemsAndConfirmArchiving',args:[]}})
  assert.deepEqual(await check(),{archived:false,deleting:false,stopping:false,processes:false,applied:false,superseded:false})
  const preview=await call('archive.preview',scope)
  assert.ok((preview.issues as Data[]).some(item=>item.kind==='terminal'&&item.project===terminal.id))
  payload.token=preview.token
  await call(action,scope,payload,operationId)
  const first=await check()
  assert.equal(first.applied,true)
  assert.equal(first.superseded,false)
  assert.equal(first.processes,false)
  assert.equal(Number(first.expiresAt)-Number(first.archivedAt),7*86400000)
  await assert.rejects(call('workspace.archive',scope,payload),{issue:{code:'archiveStateChanged',args:[]}})
  const restore={generation:first.generation},key=randomUUID()
  await call('workspace.restore',scope,restore,key)
  assert.equal((await check()).superseded,true)
  await assert.rejects(call('workspace.archive',scope,restore),{issue:{code:'archiveStateChanged',args:[]}})
  const second=await call('workspace.archive',scope,{token:(await call('archive.preview',scope)).token})
  assert.notEqual(second.generation,first.generation)
  const events=store.events(0)
  assert.equal((await check()).superseded,true)
  assert.equal((await call('archive.state',scope,{action:'workspace.restore',operationId:key,payload:restore})).superseded,true)
  await assert.rejects(call('workspace.restore',scope,restore),{issue:{code:'archiveStateChanged',args:[]}})
  await assert.rejects(call('archive.state',scope,{action,operationId,payload:{...payload,days:8}}),{issue:{code:'operationKeyAlreadyUsedForADifferentRequest',args:[]}})
  assert.deepEqual(store.events(0),events)
})

test('Memória · interrupção, nova autorização, diagnóstico seguro e revisão concorrente',async t=>{
  const {store,scope,first,call,open}=await fixture(t)
  await assert.rejects(call('memory.read',{...scope,workspaceId:randomUUID()}),{issue:{code:'activityUnavailable',args:[]}})
  const id=randomUUID()
  store.append(command('test.seed',first),'chat.message',{role:'user',text:'Mensagem anterior'})
  store.sql.prepare("INSERT INTO activity_memory(workspace,state,generation,draft) VALUES(?,'generating',?,?)").run(scope.workspaceId!,id,'Resumo anterior')
  await recoverService(store)
  const interrupted=await call('memory.read',scope)
  assert.equal(interrupted.state,'failed')
  assert.deepEqual(interrupted.issue,{code:'memoryInterrupted',args:[]})
  assert.equal(interrupted.memoryId,id)
  assert.equal(interrupted.draft,'Resumo anterior')
  const previous={expectedMemoryId:id,expectedState:'failed'}
  await assert.rejects(call('memory.generate',scope,previous),{issue:{code:'authorizeReadingAllConversationsInTheActivity',args:[]}})
  open.mock.mockImplementationOnce(async()=>{throw Error('SECRET /private-folder login')})
  const failed=await call('memory.generate',scope,{...previous,authorized:true})
  assert.equal(failed.loginRequired,true)
  assert.equal(failed.draft,'Resumo anterior')
  assert.doesNotMatch(JSON.stringify(failed),/SECRET|private-folder/)
  assert.doesNotMatch(String(store.sql.prepare('SELECT error FROM activity_memory WHERE workspace=?').get(scope.workspaceId!)?.error),/SECRET/)
  await assert.rejects(call('memory.generate',scope,{...previous,authorized:true}),{issue:{code:'revisionUnavailable',args:[]}})
  t.mock.method(Claude.prototype,'send',async function(this:Claude,threadId:string,{text}:{text:string}){
    assert.match(text,/Mensagem anterior/)
    this['emit']({kind:'item',threadId,item:{kind:'text',itemId:'draft',text:'Para conferir',streaming:false,at:0}})
    this['emit']({kind:'completed',threadId,at:1,status:'completed',durationMs:1})
    return randomUUID()
  })
  const retry=await call('memory.generate',scope,{authorized:true,expectedMemoryId:failed.memoryId,expectedState:'failed'})
  assert.equal(retry.draft,'Para conferir')
  const revision={expectedState:'review',expectedMemoryId:retry.memoryId}
  await assert.rejects(call('memory.dismiss',scope,{...revision,expectedMemoryId:id}),{issue:{code:'revisionUnavailable',args:[]}})
  const key=randomUUID(),payload={...revision,text:'Aprovado'}
  await call('memory.approve',scope,payload,key)
  const before=store.events(0)
  await assert.rejects(call('memory.approve',scope,{...revision,text:'Atrasado'}),{issue:{code:'revisionUnavailable',args:[]}})
  await call('memory.approve',scope,payload,key)
  const saved=await call('memory.read',scope)
  assert.equal(saved.memoryId,key)
  assert.equal(saved.approved,'Aprovado')
  assert.deepEqual(store.events(0),before)
})

test('MEM-01 exige autorização e verifica o ciclo da memória no arquivamento', async t => {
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

test('ACCESS atividade distingue ausência, substituição, permissões e falha isolada sem escrever',async t=>{
  const {store,scope,first,path,dir,call,checkout}=await fixture(t)
  const check=async(status:string)=>assert.deepEqual(await call('workspace.checkFolder',scope),{path,status})
  const {cwd}=checkout()
  rmSync(cwd,{recursive:true})
  const before=fs.statSync(path,{bigint:true}).mtimeNs
  await check('available')
  assert.equal(fs.statSync(path,{bigint:true}).mtimeNs,before)
  if(process.platform!=='win32'&&process.getuid?.()!==0){
    chmodSync(path,0o000)
    try{await check('denied')}finally{chmodSync(path,0o700)}
  }
  const file='note.txt'
  writeFileSync(join(path,file),'original')
  const {base}=await call('draft.read',scope,{path:file})
  const {revision}=await call('draft.put',scope,{path:file,base,revision:0,content:'unsaved'})
  const away=join(dir,'moved')
  fs.renameSync(path,away)
  await check('missing')
  await assert.rejects(call('draft.save',scope,{path:file,revision}),{issue:{code:'fileReadMissing',args:[]}})
  const blocked={issue:{code:'activityFolderUnavailable',args:[]}}
  await assert.rejects(call('session.create',scope),blocked)
  await assert.rejects(call('terminal.create',scope),blocked)
  await assert.rejects(call('chat.reconnect',first),blocked)
  assert.equal(existsSync(path),false)
  mkdirSync(path)
  await check('changed')
  await assert.rejects(call('chat.send',first,{text:'teste'}),blocked)
  assert.deepEqual(readdirSync(path),[])
  writeFileSync(join(path,file),'original')
  await assert.rejects(call('draft.save',scope,{path:file,revision}),blocked)
  assert.equal(readFileSync(join(path,file),'utf8'),'original')
  rmSync(path,{recursive:true})
  fs.renameSync(away,path)
  await check('available')
  assert.equal((await call('draft.read',scope,{path:file})).content,'unsaved')
  store.sql.prepare('DELETE FROM workspace_ownership WHERE workspace=?').run(scope.workspaceId!)
  await check('available')
  assert.equal(store.sql.prepare('SELECT * FROM workspace_ownership WHERE workspace=?').get(scope.workspaceId!),undefined)
})

test('ACCESS preserva a grafia da raiz no Windows e rejeita redirecionamento à mesma pasta',async t=>{
  const {scope,path,dir,call}=await fixture(t)
  const root=dirname(path)
  if(process.platform==='win32'){
    // Windows can return a different spelling from the one used to create the activity.
    fs.renameSync(root,join(dir,'Workspaces'))
    assert.deepEqual(await call('workspace.checkFolder',scope),{path,status:'available'})
  }
  const moved=join(dir,'relocated')
  fs.renameSync(root,moved)
  fs.symlinkSync(moved,root,process.platform==='win32'?'junction':'dir')
  assert.deepEqual(await call('workspace.checkFolder',scope),{path,status:'changed'})
})

test('ACCESS atividade sem pasta arquiva sem adotar o caminho, expirar ou limpar projetos',async t=>{
  const {store,scope,path,dir,call,checkout}=await fixture(t)
  const {tree}=checkout()
  const away=join(dir,'moved')
  const tabs=await call('tabs.read',scope)
  store.sql.prepare('DELETE FROM workspace_ownership WHERE workspace=?').run(scope.workspaceId!)
  fs.renameSync(path,away)
  const mode={preserveFiles:true}
  const preview=await call('archive.preview',scope,mode)
  assert.equal(preview.preserveFiles,true)
  assert.deepEqual(preview.issues,[{kind:'inspection',name:'api',project:tree}])
  const review={issue:{code:'reviewTheCurrentPendingItemsAndConfirmArchiving',args:[]}}
  await assert.rejects(call('workspace.archive',scope,mode),review)
  await assert.rejects(call('workspace.archive',scope,{token:preview.token}),review)
  const {generation,expiresAt}=await call('workspace.archive',scope,{...mode,token:preview.token})
  assert.equal(expiresAt,null)
  assert.equal(existsSync(path),false)
  assert.equal(store.sql.prepare('SELECT * FROM workspace_ownership WHERE workspace=?').get(scope.workspaceId!),undefined)
  const {CleanupScheduler}=await import('../src/lifecycle/scheduler')
  const {initCleanup}=await import('../src/lifecycle/remove')
  initCleanup(store)
  store.sql.prepare('UPDATE archived_workspaces SET archived_at=0 WHERE workspace_id=?').run(scope.workspaceId!)
  const scheduler=new CleanupScheduler(store)
  scheduler.attach()
  try{
    await call('cleanup.setPolicy',env,{days:1})
    await new Promise(resolve=>setTimeout(resolve,50))
    assert.equal(scheduler.inspectionFailed,false)
    assert.equal(store.sql.prepare('SELECT 1 FROM cleanup_jobs WHERE tree=?').get(tree),undefined)
    assert.equal((await call('archive.state',scope)).generation,generation)
  }finally{scheduler.suspend(true)}
  await call('workspace.restore',scope,{generation})
  assert.equal(existsSync(path),false)
  fs.renameSync(away,path)
  assert.deepEqual(await call('tabs.read',scope),tabs)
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
    assert.ok(!store.events(0).some(e=>e.kind==='workspace.created' && e.payload.path===activityPath))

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
  assert.deepEqual([rejected?.payload.phase,rejected?.payload.reason,rejected?.payload.text],['delivery','other',undefined])
  const summary=await configuredTransfer(t)
  summary.summary.mock.mockImplementationOnce(async()=>{throw Error('Falha de origem')})
  assert.equal((await summary.confirm('summary')).state,'rejected')
  const sourceFailure=summary.store.events(0).find(event=>event.kind==='handoff.rejected')
  assert.deepEqual([sourceFailure?.payload.phase,sourceFailure?.payload.reason,sourceFailure?.payload.text],['summary','other',undefined])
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
    assert.equal((await f.call('handoff.status',f.first,{id:f.prepared.id})).state,'cancelled')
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

test('Preparo mantém contexto da conversa, permite cancelamento e respeita bloqueios',async t=>{
  const {store,chats,first,call,create}=await fixture(t)
  const other=await create()
  for(const [target,text] of [[first,'já conhecido'],[other,'secreto de outra sessão'],[first,'arquivo novo.csv']] as const)
    store.append(command('chat.send',target),'chat.message',{role:'user',text})
  const known=store.events(0).find(e=>e.payload.text==='já conhecido')!.sequence
  store.sql.prepare('INSERT INTO native_conversations VALUES(?,?,?,?,?)').run(first.sessionId!,first.conversationId!,'codex','retomar',known)
  const choice={provider:'codex',model:'default'}
  const prepared=await call('handoff.prepare',first,choice)
  assert.equal(prepared.source,'claude')
  assert.equal(prepared.threadId,'retomar')
  assert.equal(store.sql.prepare('SELECT start_seq FROM agent_handoffs WHERE id=?').get(String(prepared.id))?.start_seq,known)
  assert.deepEqual(contextMessages(store,chats.session(first),Number(prepared.cut)).map(e=>e.text),['já conhecido','arquivo novo.csv'])
  await call('handoff.cancel',first,{id:prepared.id})
  assert.equal((await call('handoff.confirm',first,{id:prepared.id,mode:'history'})).state,'cancelled')
  assert.equal(chats.session(first).provider,'claude')
  assert.equal(store.events(0).filter(e=>e.kind==='handoff.pending').length,0)
  let req=command('chat.test',{...first,turnId:'ocupado'})
  store.append(req,'turn.started',{})
  await assert.rejects(()=>call('handoff.prepare',first,choice),/turno em andamento/)
  store.append(req,'turn.completed',{status:'completed'})
  req=command('chat.test',first)
  store.append(req,'chat.request',{requestId:'pergunta',state:'pending',kind:'question'})
  await assert.rejects(()=>call('handoff.prepare',first,choice),/solicitação|pedido|resposta|pergunta/)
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
  turn('primeiro')
  const known=turn('já recebido')
  store.sql.prepare('INSERT INTO native_conversations VALUES(?,?,?,?,?)').run(first.sessionId!,first.conversationId!,'codex','retomar',known)
  turn('posterior')
  const before=store.events(0)
  await assert.rejects(call('chat.rewind',first,{turnId:'já recebido',restoreFiles:true}),
    {issue:{code:'unknownCommand',args:['chat.rewind']}})
  assert.deepEqual(store.events(0),before)
  const prepared=await call('handoff.prepare',first,{provider:'codex',model:'default'})
  const retained=['primeiro','resposta primeiro','já recebido','resposta já recebido','posterior','resposta posterior']
  assert.deepEqual(contextMessages(store,chats.session(first),Number(prepared.cut)).map(m=>m.text),retained)
  assert.equal(store.sql.prepare('SELECT start_seq FROM agent_handoffs WHERE id=?').get(String(prepared.id))?.start_seq,known)
})

// Simula as prévias persistidas antes da seleção de modelo na passagem.
async function legacyPreview(f:Awaited<ReturnType<typeof fixture>>,target:Target,provider:string,payload:Data={}){
  const row=await f.call('handoff.prepare',target,{provider,model:'default',...payload})
  f.store.sql.prepare('UPDATE agent_handoffs SET selected_model=NULL WHERE id=?').run(String(row.id))
  return row
}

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
  const f=await fixture(t,{providers})
  const {call,chats,store,first,create}=f
  const preview=(target:Target,payload:Data={})=>legacyPreview(f,target,'codex',payload)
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
  assert.equal(fresh.resume,false);assert.equal(fresh.threadId,undefined)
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
  const f=await fixture(t)
  const {store,db,first}=f
  const ready=await legacyPreview(f,first,'codex')
  const sent=await legacyPreview(f,first,'opencode')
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

test('CTXMENT-MEN-16 Autoriza recursos no turno humano e pede aprovação ao escrever',async t=>{
  const runtime=packProviders()
  const {call,first,scope,chats,store,create}=await fixture(t,{providers:runtime.providers,accessMode:'ask-for-approval'})
  const peer=await create()
  const foreign=(await call('workspace.create',env,{title:'Outra atividade',selection:[]})).target as Target
  const {id}=await call('terminal.create',scope)
  const {id:foreignId}=await call('terminal.create',foreign)
  const foreignSession=(await call('session.create',foreign)).target as Target
  const text=[resourceMention('session',peer.sessionId!,'Sessão 2'),resourceMention('terminal',String(id),'Terminal 1'),
    resourceMention('terminal',String(foreignId),'Outro terminal'),resourceMention('session',foreignSession.sessionId!,'Outra sessão')].join(' ')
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
  assert.equal((await runtime.invoke(thread,'mirai_session_status',{id:foreignSession.sessionId})).success,false)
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
  for (const name of ['relatorio-contabil', 'Relatório  contábil', 'Outro']) {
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

function packProviders(allowStop=false) {
  type ToolReply = { text: string; success: boolean }
  type Active = { receive: (event: ProviderEvent) => void; turn?: string; closed: boolean; tools: string[]; definitions?:Data[]; instructions?:string; replies: Map<string, ToolReply> }
  const connections = new Map<string, Active>()
  const opens: string[] = []
  const sends: { thread: string; text: string; priority?: string; sessionMessage?: Content['sessionMessage'] }[] = []
  const guidance:string[] = []
  const providers: ProviderRegistry = { claude: (_cwd, receive) => {
    const state: Active = { receive, closed: false, tools: [], replies: new Map() }
    return {
      get running() { return !!state.turn },
      open: async (thread, tools = [], instructions) => {
        state.definitions=tools;state.instructions=instructions
        const id = thread ?? randomUUID()
        opens.push(id)
        state.tools = tools.map(tool => String(tool.name))
        connections.set(id, state)
        return id
      },
      send: async (thread, { text, sessionMessage, turnInstructions }, options) => {
        sends.push({ thread, text, priority: options?.priority, ...(sessionMessage && {sessionMessage}) })
        guidance.push(turnInstructions ?? '')
        if (state.turn) throw Error('Turn already running')
        state.turn = randomUUID()
        receive({ kind: 'started', threadId: thread, turnId: state.turn, at: Date.now() })
        return state.turn
      },
      history: async () => [], models: async () => [], commands: async () => [], setModel: async () => {},
      setAccess: () => {},
      toolResult: (id, text, success) => { state.replies.set(String(id), { text, success }) },
      interrupt: async () => { if(!allowStop)assert.fail('interrupted an active turn') }, close: () => { state.closed = true },
    }
  } }
  function finish(thread: string, status: 'completed' | 'interrupted' | 'failed' = 'completed', lastAssistantUuid?: string) {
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
  return { providers, opens, sends, guidance, finish, connections, invoke, result }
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
  const approval=store.events(0).findLast(event=>event.kind==='chat.request'&&event.payload.requestId===firstCard)
  assert.deepEqual(approval?.payload.input,{operation:'write',path:file,relativePath:'dados.csv',exists:true,content:'editado'})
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

test('T20 projeta sessões por ambiente e atividade',async t=>{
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

async function acpxContinuity(t:TestContext){
  const profiles=mkdtempSync(join(tmpdir(),'mirai-acpx-profiles-'))
  t.after(()=>rm(profiles,{recursive:true,force:true,maxRetries:5,retryDelay:100}))
  const profile=(provider:string)=>join(profiles,provider+'.jsonl')
  const lateReceipts=new Map<string,{id:string;text:string}>()
  const sent=(provider:string):string[]=>existsSync(profile(provider))?
    readFileSync(profile(provider),'utf8').trim().split('\n').filter(Boolean).map(line=>JSON.parse(line)):[]
  const ready=(provider:string)=>writeFileSync(profile(provider),'')
  const providers:ProviderRegistry={}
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
  return {...f,send,history,sent,ready,providers,reopen,lateReceipts}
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
    const answers=()=>acpxAnswers(reopened.store,f.first).map(item=>item.text)
    await t.waitFor(()=>assert.ok(answers().length>=2),{timeout:15000})
    assert.deepEqual(answers(),['fixture: Antes da escolha','model-b high'])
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

const environmentModels=(store:Store,target:Target,payload:Data={})=>dispatch(store,command('providers.models',target,{provider:'claude',catalogPolicy:'refresh',...payload}),store,true)

test('MOD-CATALOG o serviço mantém o catálogo do Codex sem pasta, mas não envia mensagens fora dela',async t=>{
  const directories:string[]=[]
  const {store,dir,path,scope,create,call,chats}=await fixture(t,{providers:{...fixtureProviders(),
    codex:(cwd,emit,permissions)=>new CodexAcpx(cwd,emit,permissions,async()=>{
      directories.push(cwd)
      return {binary:process.execPath,command:process.execPath,cwd,processCwd:cwd,fromWindows:false,
        env:{...process.env,CODEX_HOME:dir},
        prefix:[resolve('apps/service/test/fixtures/agent-cli.mjs'),'codex','fixture','effort',join(dir,'catalog.jsonl')]}
    }),
  }})
  const target=await create({provider:'codex'})
  const list={provider:'codex',catalogPolicy:'refresh'}
  const model='model-alpha'
  const away=join(dir,'moved')
  fs.renameSync(path,away)
  assert.deepEqual(await call('workspace.checkFolder',scope),{path,status:'missing'})
  const catalog=await call('chat.models',target,list)
  assert.ok((catalog.models as Data[]).some(row=>row.value===model))
  const result=await call('chat.models',target,{...list,model,catalogPolicy:'retry'})
  assert.deepEqual((result.models as Data[]).find(row=>row.value===model)?.efforts,['low','high'])
  await call('chat.configure',target,{provider:'codex',model,effort:'high',catalogRevision:catalog.catalogRevision})
  assert.equal(chats.session(target).effort,'high')
  assert.equal(chats.session(target).cwd,path)
  assert.equal(chats.session(target).thread_id,null)
  assert.equal(chats.connectedProvider(target.sessionId!),undefined)
  await assert.rejects(call('chat.send',target,{text:'teste'}),{issue:{code:'activityFolderUnavailable',args:[]}})
  await assert.rejects(call('files.list',scope,{path:''}),{code:'ENOENT'})
  assert.equal(existsSync(path),false)
  assert.deepEqual(new Set(directories),new Set([homedir()]))
  fs.renameSync(away,path)
  assert.equal((await environmentModels(store,scope,{...list,catalogPolicy:'snapshot'})).models,undefined)
  assert.deepEqual((await call('chat.models',target,list)).models,catalog.models)
  assert.equal(directories.at(-1),path)
  assert.deepEqual((await call('files.list',scope,{path:''})).entries,[])
})

test('MOD-CATALOG separa os diretórios quando a pasta muda entre a lista, o esforço e a confirmação',async t=>{
  const providers=fixtureProviders()
  const factory=t.mock.fn(providers.claude!)
  const {store,scope,first,call,path,dir,chats,sent}=await fixture(t,{providers:{claude:factory}})
  pickerModels(t)
  const list={provider:'claude',catalogPolicy:'refresh'}
  await call('chat.models',first,list)
  assert.equal(factory.mock.calls.at(-1)?.arguments[0],path)
  const away=join(dir,'moved')
  fs.renameSync(path,away)
  writeFileSync(path,'not a directory')
  const result=await call('chat.models',first,{...list,model:'depth'})
  assert.deepEqual((result.models as Data[])[0].efforts,['low','high'])
  assert.equal(factory.mock.calls.at(-1)?.arguments[0],homedir())
  await environmentModels(store,scope,{...list,catalogPolicy:'retry'})
  await call('chat.configure',first,{provider:'claude',model:'depth',useAgentDefault:true})
  assert.equal(factory.mock.calls.at(-1)?.arguments[0],homedir())
  assert.equal(chats.session(first).cwd,path)
  rmSync(path)
  fs.renameSync(away,path)
  await call('chat.send',first,{text:'recuperado'})
  assert.equal(factory.mock.calls.at(-1)?.arguments[0],path)
  assert.equal(sent[0].text,'recuperado')
})

test('MOD-CATALOG consulta isolada não retoma a conversa do Codex na pasta alternativa',async t=>{
  const {store,create,path,call,chats}=await fixture(t)
  const target=await create({provider:'codex'})
  store.sql.prepare('UPDATE chat_sessions SET thread_id=? WHERE id=?').run('saved',target.sessionId!)
  const open=t.mock.method(Codex.prototype,'open',async(id?:string)=>id??'temporary')
  t.mock.method(Codex.prototype,'models',async()=>catalogRows)
  rmSync(path,{recursive:true})
  for(const payload of [{provider:'codex',catalogPolicy:'refresh'},{provider:'codex'},{}]){
    assert.deepEqual((await call('chat.models',target,payload)).models,catalogRows)
  }
  assert.ok(open.mock.calls.length>0)
  assert.ok(open.mock.calls.every(({arguments:args})=>args[0]===undefined&&args[3]?.summary===true))
  assert.equal(chats.session(target).thread_id,'saved')
  assert.equal(chats.connectedProvider(target.sessionId!),undefined)
})

test('MOD-CATALOG consulta sem sessão',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'mirai-models-empty-')),store=new Store(join(dir,'mirai.sqlite'),env.environmentId)
 const chats=chatsFor(store,fixtureProviders())
 t.after(async()=>{await chats.close();store.close();await rm(dir,{recursive:true,force:true})})
 t.mock.method(Claude.prototype,'open',async()=>randomUUID())
 t.mock.method(Claude.prototype,'models',async()=>catalogRows)
 const close=t.mock.method(Claude.prototype,'close',async()=>{})
 const before=store.events(0)
 assert.deepEqual((await environmentModels(store,env)).models,catalogRows)
 assert.equal(store.sql.prepare('SELECT COUNT(*) AS n FROM chat_sessions').get()?.n,0)
 assert.deepEqual(store.events(0),before)
 assert.ok(close.mock.calls.length>=1)
})
test('MOD-CATALOG isolamento e rejeição de alvo',async t=>{
 const {store,scope,first,path}=await fixture(t)
 const rows=[{value:'agent',displayName:'Agent',description:''}]
 const list=t.mock.method(Claude.prototype,'models',async()=>rows)
 await environmentModels(store,env)
 assert.equal((await environmentModels(store,scope,{catalogPolicy:'snapshot'})).models,undefined)
 await environmentModels(store,scope)
 assert.equal(list.mock.calls.length,2)
 assert.notEqual(path,undefined)
 await assert.rejects(environmentModels(store,first),{issue:{code:'invalidAccess',args:[]}})
 await assert.rejects(environmentModels(store,{...env,workspaceId:'missing'}),{issue:{code:'activityUnavailable',args:[]}})
 await assert.rejects(dispatch(store,command('providers.models',env,{provider:'claude',catalogPolicy:'refresh'})),{issue:{code:'invalidAccess',args:[]}})
})
test('MOD-CATALOG snapshot e concorrência',async t=>{
 const {store,scope,first,call}=await fixture(t)
 let release!:()=>void,start!:()=>void
 const started=new Promise<void>(resolve=>{start=resolve}),blocked=new Promise<void>(resolve=>{release=resolve})
 const list=t.mock.method(Claude.prototype,'models',async()=>{start();await blocked;return catalogRows})
 assert.equal((await environmentModels(store,scope,{catalogPolicy:'snapshot'})).models,undefined)
 assert.equal(list.mock.calls.length,0)
 const a=environmentModels(store,scope)
 await started
 const b=call('chat.models',first,{provider:'claude',catalogPolicy:'refresh'})
 release()
 assert.deepEqual((await a).models,catalogRows)
 assert.deepEqual((await b).models,catalogRows)
 assert.equal(list.mock.calls.length,1)
})
test('MOD-CATALOG esforço e padrão efetivo',async t=>{
 const {store}=await fixture(t)
 t.mock.method(Codex.prototype,'open',async function(this:Codex){this.openedModel={model:'one',effort:'high'};return 'probe'})
 t.mock.method(Codex.prototype,'models',async()=>[{...catalogRows[0],efforts:['low','high']},catalogRows[1]])
 t.mock.method(Codex.prototype,'close',async()=>{})
 const reply=await environmentModels(store,env,{provider:'codex'})
 assert.equal(reply.current,'one');assert.equal(reply.currentEffort,'high')
 assert.deepEqual((reply.models as Data[])[0].efforts,['low','high'])
 const effort=await environmentModels(store,env,{provider:'codex',model:'one'})
 assert.equal(effort.current,'one')
 assert.deepEqual((effort.models as Data[])[0].efforts,['low','high'])
})
test('MOD-CATALOG falha e retry',async t=>{
 const {store}=await fixture(t)
 const list=t.mock.method(Claude.prototype,'models',async()=>{throw Error('temporarily offline')})
 await assert.rejects(environmentModels(store,env),/temporarily offline/)
 assert.equal((await environmentModels(store,env,{catalogPolicy:'snapshot'})).models,undefined)
 list.mock.mockImplementation(async()=>catalogRows)
 assert.deepEqual((await environmentModels(store,env,{catalogPolicy:'retry'})).models,catalogRows)
})

test('MOD-CREATE-SERVICE persistência inicial',async t=>{
 const {store,chats,create,call,open}=await fixture(t)
 const settings={provider:'claude',model:'explicit-unlisted',effort:'high',accessMode:'ask-for-approval'}
 const target=await create(settings)
 const activity=await call('workspace.create',env,{title:'Configured activity',selection:[],...settings})
 const initial=(await call('tabs.read',activity.target as Target)).tabs as WorkspaceTab[]
 for(const scope of [target,initial[0].target]){
  const session=chats.session(scope)
  assert.deepEqual({provider:session.provider,model:session.model,effort:session.effort,accessMode:session.accessMode},settings)
  const opened=store.events(0).find(event=>event.kind==='session.opened'&&event.target.sessionId===scope.sessionId)!
  assert.deepEqual({provider:opened.payload.provider,model:opened.payload.model,effort:opened.payload.effort,accessMode:opened.payload.accessMode},settings)
  await chats.connect(session)
  assert.equal(open.mock.calls.at(-1)?.arguments[3]?.model,settings.model)
  assert.equal(open.mock.calls.at(-1)?.arguments[3]?.effort,settings.effort)
 }
})
test('MOD-CREATE-SERVICE validação e continuidade',async t=>{
 const {store,call,scope,first,chats}=await fixture(t)
 const before=store.sql.prepare('SELECT COUNT(*) AS n FROM workspaces').get()
 const sessions=store.sql.prepare('SELECT COUNT(*) AS n FROM chat_sessions').get()
 for(const payload of [{model:' '},{model:null},{effort:'wrong'},{provider:'unknown'}]){
  await assert.rejects(call('workspace.create',env,{title:'Invalid',selection:[],...payload}))
  await assert.rejects(call('session.create',scope,payload))
 }
 assert.deepEqual(store.sql.prepare('SELECT COUNT(*) AS n FROM workspaces').get(),before)
 assert.deepEqual(store.sql.prepare('SELECT COUNT(*) AS n FROM chat_sessions').get(),sessions)
 assert.equal(chats.session(first).model,null)
 assert.equal(chats.session(first).effort,null)
})
test('MOD-03 AC-03',async t=>{
 const {create,chats,open}=await fixture(t)
 const target=await create({provider:'claude',model:'default',effort:'default'})
 const session=chats.session(target)
 assert.equal(session.model,null);assert.equal(session.effort,null)
 await chats.connect(session)
 assert.equal(open.mock.calls.at(-1)?.arguments[3]?.model,undefined)
 assert.equal(open.mock.calls.at(-1)?.arguments[3]?.effort,undefined)
})
test('MOD-03 AC-07',async t=>{
 const {call,scope,chats}=await fixture(t)
 const choice={provider:'codex',model:'saved',effort:'medium'},id=randomUUID()
 const first=await call('session.create',scope,choice,id)
 assert.deepEqual(await call('session.create',scope,choice,id),first)
 await assert.rejects(call('session.create',scope,{...choice,model:'other'},id),{issue:{code:'operationKeyAlreadyUsedForADifferentRequest',args:[]}})
 assert.equal(chats.session(first.target as Target).model,'saved')
 assert.equal(chats.session(first.target as Target).effort,'medium')
 const activityId=randomUUID(),payload={title:'Same operation',selection:[],...choice}
 const activity=await call('workspace.create',env,payload,activityId)
 assert.deepEqual(await call('workspace.create',env,payload,activityId),activity)
 const initial=(await call('tabs.read',activity.target as Target)).tabs as WorkspaceTab[]
 assert.equal(initial.length,1)
 assert.equal(chats.session(initial[0].target).model,'saved')
 assert.equal(chats.session(initial[0].target).effort,'medium')
})
test('MOD-03 AC-08',async t=>{
 const {create,chats,tool}=await fixture(t)
 const origin=await create({provider:'codex',model:'parent-model',effort:'high',accessMode:'ask-for-approval'})
 const {target}=JSON.parse(await tool(origin,'mirai_create_session',{operationId:'MOD-tool'})) as {target:Target}
 const session=chats.session(target)
 assert.equal(session.provider,'codex');assert.equal(session.accessMode,'ask-for-approval')
 assert.equal(session.model,null);assert.equal(session.effort,null)
})

test('MOD-AVAILABILITY modelo',async t=>{
 const {create,call,store,sent}=await fixture(t)
 t.mock.method(Claude.prototype,'setModel',async()=>{})
 t.mock.method(Claude.prototype,'models',async()=>[{value:'available',displayName:'Available',description:'',efforts:['low']}])
 const target=await create({model:'retired',effort:'high'})
 await assert.rejects(call('chat.send',target,{text:'preservar'}),{issue:{code:'invalidModel',args:[]}})
 assert.equal(sent.length,0)
 assert.equal(store.events(0).filter(e=>e.target.sessionId===target.sessionId&&e.kind==='chat.message').length,0)
 await call('chat.configure',target,{provider:'claude',model:'available',effort:'low'})
 await call('chat.send',target,{text:'preservar'})
 assert.deepEqual(sent.map(row=>row.text),['preservar'])
})
test('MOD-AVAILABILITY raciocínio',async t=>{
 const {create,call,store,sent}=await fixture(t)
 t.mock.method(Claude.prototype,'setModel',async()=>{})
 t.mock.method(Claude.prototype,'models',async()=>[{value:'available',displayName:'Available',description:'',efforts:['low']}])
 const target=await create({model:'available',effort:'high'})
 await assert.rejects(call('chat.send',target,{text:'esperar'}),{issue:{code:'invalidEffort',args:[]}})
 assert.equal(sent.length,0)
 assert.equal(store.events(0).filter(e=>e.target.sessionId===target.sessionId&&e.kind==='chat.message').length,0)
 await call('chat.configure',target,{provider:'claude',model:'available',effort:'low'})
 await call('chat.send',target,{text:'esperar'})
 assert.deepEqual(sent.map(row=>row.text),['esperar'])
})
test('MOD-AVAILABILITY falha e recuperação',async t=>{
 const {create,call,chats,sent,store,open}=await fixture(t)
 const setup=providerSetupFor(store,{inspect:async id=>({id,status:'login'})})
 const list=t.mock.method(Claude.prototype,'models',async()=>{throw Error('temporary catalog failure')})
 const target=await create({model:'chosen',effort:'high'})
 await call('chat.send',target,{text:'sem substituir'})
 assert.equal(chats.session(target).model,'chosen')
 assert.equal(open.mock.calls.at(-1)?.arguments[3]?.model,'chosen')
 assert.deepEqual(sent.map(row=>row.text),['sem substituir'])
 list.mock.mockImplementation(async()=>[{value:'chosen',displayName:'Chosen',description:'',efforts:['high']}])
 const next=await create({model:'chosen',effort:'high'})
 await call('chat.send',next,{text:'recuperado'})
 assert.equal(sent.at(-1)?.text,'recuperado')
 await setup.request(command('providers.detect',env),store)
 const blocked=await create({model:'chosen'})
 await assert.rejects(call('chat.send',blocked,{text:'agent unavailable'}),{issue:{code:'providerUnavailable',args:['Claude Code']}})
 assert.equal(sent.some(row=>row.text==='agent unavailable'),false)
})

test('MOD-AVAILABILITY alias padrão com raciocínio explícito',async t=>{
 const {create,call,sent,open}=await fixture(t)
 t.mock.method(Claude.prototype,'models',async()=>[{value:'default',displayName:'Provider default',description:'',efforts:['medium','high']}])
 const invalid=await create({model:'default',effort:'low'})
 await assert.rejects(call('chat.send',invalid,{text:'invalid alias effort'}),{issue:{code:'invalidEffort',args:[]}})
 const valid=await create({model:'default',effort:'high'})
 await call('chat.send',valid,{text:'valid alias effort'})
 assert.deepEqual(sent.map(row=>row.text),['valid alias effort'])
 assert.equal(open.mock.calls.at(-1)?.arguments[3]?.model,undefined)
 assert.equal(open.mock.calls.at(-1)?.arguments[3]?.effort,'high')
})

test('NAME-04 AC-01 sessões sem nome são elegíveis e localizadas pelo número de abertura',async t=>{
  const {store,chats,first,create,tool}=await fixture(t)
  const manual=await create()
  const {target:agent}=JSON.parse(await tool(first,'mirai_create_session',{operationId:'without-title'})) as {target:Target}
  for (const [index,target] of [first,manual,agent].entries()) {
    const row=chats.session(target)
    assert.equal(row.title_is_default,1)
    assert.equal(row.title_suggestion,null)
    const opened=store.events(0).find(e=>e.kind==='session.opened'&&e.target.sessionId===target.sessionId)!
    assert.equal(opened.payload.titleIsDefault,true)
    assert.equal(opened.payload.defaultTitleNumber,index+1)
    for(const [language,label] of [['en','Session'],['pt-BR','Sessão']] as const)
      assert.equal(projectSessions(store.events(0),language).find(s=>s.key===sessionKey(target))?.title,label+' '+(index+1))
  }
})

test('NAME-04 AC-02 nomes explícitos com grafia padrão permanecem literais e encerrados',async t=>{
  const {store,chats,first,create,tool}=await fixture(t)
  const manual=await create({title:'Sessão 2'})
  const {target:agent}=JSON.parse(await tool(first,'mirai_create_session',{operationId:'explicit-title',title:'Sessão 3'})) as {target:Target}
  for(const [index,target] of [manual,agent].entries()){
    const title='Sessão '+(index+2)
    assert.equal(chats.session(target).title,title)
    assert.equal(chats.session(target).title_is_default,0)
    assert.equal(chats.session(target).title_suggestion,'')
    const opened=store.events(0).find(e=>e.kind==='session.opened'&&e.target.sessionId===target.sessionId)!
    assert.equal(opened.payload.titleIsDefault,false)
    assert.equal(opened.payload.defaultTitleNumber,undefined)
    assert.equal(projectSessions(store.events(0),'en').find(s=>s.key===sessionKey(target))?.title,title)
  }
})

function putTitleOffer(store:Store,target:Target,names=['Busca de chats','Nomes de sessões']) {
  const offer={id:randomUUID(),turnId:randomUUID(),conversationId:target.conversationId!,names}
  store.transaction(()=>{
    store.sql.prepare('UPDATE chat_sessions SET title_suggestion=? WHERE id=?').run(JSON.stringify(offer),target.sessionId!)
    store.append(command('provider.event',{...target,turnId:offer.turnId}),'session.titleSuggested',{offer})
  })
  return offer
}

test('NAME-25 terminal recusa nome anterior desatualizado e mantém o recibo original',async t=>{
  const {scope,call,store}=await fixture(t)
  const {id,name}=await call('terminal.create',scope)
  const operationId=randomUUID(),payload={id,name:'Console',previousName:name}
  store.sql.exec("CREATE TRIGGER reject_terminal_receipt BEFORE INSERT ON operations BEGIN SELECT RAISE(ABORT,'write failure'); END")
  await assert.rejects(call('terminal.rename',scope,payload,operationId),/write failure/)
  store.sql.exec('DROP TRIGGER reject_terminal_receipt')
  assert.equal(((await call('terminal.list',scope)).terminals as Data[]).find(row=>row.id===id)?.name,name)
  const saved=await call('terminal.rename',scope,payload,operationId)
  await assert.rejects(call('terminal.rename',scope,{...payload,name:'Atrasado'}),{issue:{code:'invalidTerminalName',args:[]}})
  assert.deepEqual(await call('terminal.rename',scope,payload,operationId),saved)
  assert.equal(((await call('terminal.list',scope)).terminals as Data[]).find(row=>row.id===id)?.name,'Console')
})

test('NAME-25 verifica nome localizado, conflito e recibo da escolha sem repetir gravações',async t=>{
  const {first,call,store,chats,create}=await fixture(t)
  const {title}=await call('session.name',first,{language:'en'})
  assert.equal(title,'Session 1')
  await call('session.rename',first,{title:'Pesquisa',previousTitle:title,language:'en'})
  await assert.rejects(call('session.rename',first,{title:'Atrasado',previousTitle:title,language:'en'}),{issue:{code:'invalidTitle',args:[]}})
  assert.equal(chats.session(first).title,'Pesquisa')
  const other=await create(),offer=putTitleOffer(store,other)
  const operationId=randomUUID(),payload={offerId:offer.id,decision:'accept',title:offer.names[0]}
  const check=()=>call('session.name',other,{operationId,payload})
  assert.equal((await check()).offerId,offer.id)
  assert.equal((await check()).decided,false)
  await call('session.decideTitle',other,payload,operationId)
  const before=store.events(0)
  assert.deepEqual(await check(),{title:payload.title,offerId:null,decided:true})
  await assert.rejects(call('session.name',first,{operationId,payload}),{issue:{code:'operationKeyAlreadyUsedForADifferentRequest',args:[]}})
  assert.deepEqual(store.events(0),before)
})

test('NAME-05 AC-05 nome manual conserva regras existentes sem o limite de 50 caracteres',async t=>{
  const {first,call,store,chats}=await fixture(t)
  const title='  Nome manual com os detalhes completos da investigação e mais de cinquenta caracteres! 🎉  '
  await call('session.rename',first,{title})
  assert.equal(chats.session(first).title,title.trim())
  const second=(await call('session.create', {environmentId:first.environmentId,workspaceId:first.workspaceId})).target as Target
  const offer=putTitleOffer(store,second)
  await call('session.decideTitle',second,{offerId:offer.id,decision:'edit',title})
  assert.equal(chats.session(second).title,title.trim())
  assert.equal(projectSessions(store.events(0),'en').find(s=>s.key===sessionKey(second))?.title,title.trim())
})

test('NAME-07 AC-03 renomear o mesmo título encerra oferta futura e pendente',async t=>{
  const {first,create,call,store,chats}=await fixture(t)
  const second=await create()
  putTitleOffer(store,second)
  for(const target of [first,second]){
    const title=chats.session(target).title
    await call('session.rename',target,{title})
    assert.equal(chats.session(target).title_is_default,0)
    assert.equal(chats.session(target).title_suggestion,'')
    assert.equal(projectSessions(store.events(0),'en').find(s=>s.key===sessionKey(target))?.title,title)
    assert.equal(store.events(0).findLast(e=>e.kind==='session.titleDecided'&&e.target.sessionId===target.sessionId)?.payload.decision,'renamed')
  }
})

test('NAME-07 AC-05 retomada e nova conversa mantêm decisão encerrada',async t=>{
  const {first,call,store,chats}=await fixture(t)
  const {legacyConversation}=await import('./fixtures/legacy-conversation')
  const offer=putTitleOffer(store,first)
  await call('session.decideTitle',first,{offerId:offer.id,decision:'dismiss'})
  await call('session.end',first)
  await call('session.resume',first)
  const next=legacyConversation(store,first,'/new','Conversa anterior')
  assert.equal(chats.session(next).title_suggestion,'')
  assert.equal(chats.session(next).title_is_default,1)
  assert.equal(projectSessions(store.events(0),'en').find(s=>s.key===sessionKey(next))?.title,'Session 1')
  await assert.rejects(call('session.decideTitle',next,{offerId:offer.id,decision:'accept',title:offer.names[0]}),
    {issue:{code:'theTitleSuggestionIsAlreadyClosed',args:[]}})
})

test('NAME-EDGE-02 nome manual vazio preserva título, estado, eventos e recibos',async t=>{
  const {first,create,scope,call,store,chats}=await fixture(t)
  const eligible=await create(),terminal=await call('terminal.create',scope)
  const offer=putTitleOffer(store,first),before=chats.session(first),eligibleBefore=chats.session(eligible)
  const activityBefore=store.sql.prepare('SELECT * FROM workspaces WHERE id=?').get(scope.workspaceId!)
  const terminalsBefore=await call('terminal.list',scope),events=store.events(0)
  const operations=store.sql.prepare('SELECT COUNT(*) AS n FROM operations').get()
  for(const title of ['', '  \t ']){
    const attempts=[
      ['session.rename',first,{title},'invalidName'],
      ['session.rename',eligible,{title},'invalidName'],
      ['session.decideTitle',first,{offerId:offer.id,decision:'edit',title},'invalidName'],
      ['workspace.rename',scope,{title},'invalidTitle'],
      ['terminal.rename',scope,{id:terminal.id,name:title},'invalidTerminalName'],
    ] as const
    for(const [action,target,payload,code] of attempts){
      const id=randomUUID()
      await assert.rejects(call(action,target,payload,id),{issue:{code,args:[]}})
      assert.deepEqual(chats.session(first),before)
      assert.deepEqual(chats.session(eligible),eligibleBefore)
      assert.deepEqual(store.sql.prepare('SELECT * FROM workspaces WHERE id=?').get(scope.workspaceId!),activityBefore)
      assert.deepEqual(await call('terminal.list',scope),terminalsBefore)
      assert.deepEqual(store.events(0),events)
      assert.equal(store.sql.prepare('SELECT 1 FROM operations WHERE id=?').get(id),undefined)
    }
  }
  assert.deepEqual(store.sql.prepare('SELECT COUNT(*) AS n FROM operations').get(),operations)
})

test('NAME-STATE aceitar, editar e dispensar persistem decisão e nome correspondente',async t=>{
  const {first,create,call,store,chats}=await fixture(t)
  for (const [index,decision] of ['accept','edit','dismiss'].entries()){
    const target=index===0?first:await create()
    const offer=putTitleOffer(store,target)
    const previous=chats.session(target).title
    const title=decision==='accept'?offer.names[1]:'Nome próprio'
    await call('session.decideTitle',target,{offerId:offer.id,decision,title})
    const row=chats.session(target)
    assert.equal(row.title,decision==='dismiss'?previous:title)
    assert.equal(row.title_suggestion,'')
    assert.equal(row.title_is_default,decision==='dismiss'?1:0)
    const event=store.events(0).findLast(e=>e.kind==='session.titleDecided'&&e.target.sessionId===target.sessionId)!
    assert.deepEqual(event.payload,{offerId:offer.id,decision})
    assert.equal(projectSessions(store.events(0),'pt-BR').find(s=>s.key===sessionKey(target))?.title,row.title)
  }
})

test('NAME-STATE oferta alheia, nome não oferecido e decisão obsoleta são rejeitados',async t=>{
  const {first,create,call,store,chats}=await fixture(t)
  const second=await create(),offer=putTitleOffer(store,first),other=putTitleOffer(store,second)
  const before=chats.session(first),events=store.events(0)
  for(const payload of [{offerId:other.id,decision:'accept',title:other.names[0]},
    {offerId:offer.id,decision:'accept',title:'Outro nome'},{offerId:offer.id,decision:'overwrite'}]){
    await assert.rejects(call('session.decideTitle',first,payload))
    assert.deepEqual(chats.session(first),before)
    assert.deepEqual(store.events(0),events)
  }
  const results=await Promise.allSettled([
    call('session.decideTitle',first,{offerId:offer.id,decision:'accept',title:offer.names[1]}),
    call('session.decideTitle',first,{offerId:offer.id,decision:'dismiss'})
  ])
  assert.deepEqual(results.map(r=>r.status),['fulfilled','rejected'])
  assert.equal(chats.session(first).title,offer.names[1])
  assert.equal(chats.session(second).title_suggestion,JSON.stringify(other))
  assert.equal(store.events(0).filter(e=>e.kind==='session.titleDecided'&&e.target.sessionId===first.sessionId).length,1)
})

test('NAME-STATE rollback de decisão preserva dados e recibo repete operação confirmada',async t=>{
  const {first,call,store,chats}=await fixture(t)
  const offer=putTitleOffer(store,first),before=chats.session(first),events=store.events(0)
  const payload={offerId:offer.id,decision:'accept',title:offer.names[0]}
  store.sql.exec(`CREATE TRIGGER fail_decision BEFORE INSERT ON events WHEN NEW.kind='session.renamed'
    BEGIN SELECT RAISE(ABORT,'write failure'); END`)
  await assert.rejects(call('session.decideTitle',first,payload,'recoverable-decision'),/write failure/)
  assert.deepEqual(chats.session(first),before)
  assert.deepEqual(store.events(0),events)
  assert.equal(store.sql.prepare("SELECT 1 FROM operations WHERE id='recoverable-decision'").get(),undefined)
  store.sql.exec('DROP TRIGGER fail_decision')
  const confirmed=await call('session.decideTitle',first,payload,'recoverable-decision'),after=store.events(0)
  assert.deepEqual(await call('session.decideTitle',first,payload,'recoverable-decision'),confirmed)
  assert.deepEqual(store.events(0),after)
  assert.equal(chats.session(first).title,offer.names[0])
  assert.equal(chats.session(first).title_suggestion,'')
})

async function namingTurn(t:TestContext){
  const runtime=packProviders(true)
  const fixtureData=await fixture(t,{providers:runtime.providers})
  const {first,call,chats}=fixtureData
  await call('chat.send',first,{text:'Estamos revisando a busca nos chats'})
  const thread=chats.session(first).thread_id!
  await packWait(()=>!!runtime.connections.get(thread)?.turn)
  return {...fixtureData,runtime,thread,propose:(names:unknown)=>runtime.invoke(thread,'mirai_suggest_session_names',{names})}
}

test('NAME-04 AC-08 proposta destinada a outra sessão é recusada sem mudar nenhum título',async t=>{
  const {first,create,chats,store,runtime,thread}=await namingTurn(t)
  const other=await create(),before=[chats.session(first),chats.session(other)]
  for(const args of [{names:['Busca nos chats'],sessionId:other.sessionId},
    {names:['Busca nos chats'],target:other},{names:['Busca nos chats'],terminalId:'elsewhere'}]){
    assert.equal((await runtime.invoke(thread,'mirai_suggest_session_names',args)).success,false)
    assert.deepEqual([chats.session(first),chats.session(other)],before)
  }
  assert.equal(store.events(0).filter(e=>e.kind==='session.titleSuggested').length,0)
})

test('NAME-04 AC-09 uso da CLI nativa pelo terminal não gera oferta antes do chat estruturado',async t=>{
  const runtime=packProviders(), {first,call,chats,store,dir}=await fixture(t,{providers:runtime.providers})
  const cli=join(dir,'claude-fixture.cjs')
  writeFileSync(cli,`const readline=require('node:readline')
const io=readline.createInterface({input:process.stdin,output:process.stdout,terminal:true})
console.log('NATIVE READY')
io.on('line',line=>{
  if(line==='/exit'){io.close();return}
  console.log('NATIVE ANSWER: '+line)
})
`)
  const terminal=await call('terminal.create',first,{command:`"${process.execPath}" "${cli}" --session-id ${first.conversationId}`,intent:'execute'})
  const terminalText=async()=>String((await call('terminal.read',first,{id:terminal.id,after:0})).output)
  await t.waitFor(async()=>assert.match(await terminalText(),/NATIVE READY/),{timeout:10000})
  if(process.platform==='linux'){
    await t.waitFor(async()=>{
      const terminals=(await call('terminal.list',first)).terminals as {id:string;claude?:{sessionId?:string}}[]
      assert.equal(terminals.find(item=>item.id===terminal.id)?.claude?.sessionId,first.conversationId)
    },{timeout:10000})
  }
  await call('terminal.write',first,{id:terminal.id,input:'Investigar a busca no terminal\r'})
  await t.waitFor(async()=>assert.match(await terminalText(),/NATIVE ANSWER: Investigar a busca no terminal/),{timeout:10000})
  assert.equal(runtime.opens.length,0)
  assert.equal(chats.session(first).title,'Sessão 1')
  assert.equal(chats.session(first).title_is_default,1)
  assert.equal(chats.session(first).title_suggestion,null)
  assert.equal(namingState(store,first).titleOffer,undefined)
  assert.equal(store.events(0).filter(e=>e.kind==='turn.started'||e.kind==='session.titleSuggested').length,0)
  await call('terminal.write',first,{id:terminal.id,input:'/exit\r'})
  await call('chat.reconnect',first)
  const thread=chats.session(first).thread_id!
  assert.equal((await runtime.invoke(thread,'mirai_suggest_session_names',{names:['Assunto de teste']})).success,false)
  assert.equal(chats.session(first).title_suggestion,null)
  assert.equal(store.events(0).filter(e=>e.kind==='session.titleSuggested').length,0)
  await call('chat.send',first,{text:'Vamos tratar a busca nos chats'})
  await packWait(()=>!!runtime.connections.get(thread)?.turn)
  assert.equal((await runtime.invoke(thread,'mirai_suggest_session_names',{names:['Busca nos chats']})).success,true)
  runtime.finish(thread)
  assert.deepEqual(namingState(store,first).titleOffer?.names,['Busca nos chats'])
  assert.equal(chats.session(first).title,'Sessão 1')
  assert.equal(store.events(0).filter(e=>e.kind==='session.titleSuggested').length,1)
})

test('NAME-05 AC-01 catálogo recebido orienta 1–3 opções nominais e máximo de 50 caracteres',async t=>{
  const {runtime,thread}=await namingTurn(t)
  const definition=runtime.connections.get(thread)?.definitions?.find(tool=>tool.name==='mirai_suggest_session_names')
  assert.ok(definition)
  assert.match(String(definition.description),/1–3 distinct descriptive, impersonal nominal phrases, preferably 3–6 words, at most 50 Unicode characters/)
  assert.deepEqual(definition.inputSchema,{type:'object',additionalProperties:false,required:['names'],properties:{
    names:{type:'array',minItems:1,maxItems:3,uniqueItems:true,items:{type:'string',minLength:1,maxLength:50}}}})
})

test('NAME-05 AC-02 catálogo recebido orienta idioma, capitalização, siglas e pontuação',async t=>{
  const {runtime,thread}=await namingTurn(t)
  const definition=runtime.connections.get(thread)?.definitions?.find(tool=>tool.name==='mirai_suggest_session_names')
  assert.ok(definition)
  assert.match(String(definition.description),/predominant language of the conversation and its natural capitalization/)
  assert.match(String(definition.description),/Preserve acronyms, identifiers and technical names. Avoid final sentence punctuation, emojis and generic prefixes/)
})

test('NAME-05 AC-03 catálogo recebido orienta assunto central e diversidade semântica',async t=>{
  const {runtime,thread}=await namingTurn(t)
  const definition=runtime.connections.get(thread)?.definitions?.find(tool=>tool.name==='mirai_suggest_session_names')
  assert.ok(definition)
  assert.match(String(definition.description),/Represent the central subject or goal, varying meaning or specificity among options/)
  for(const example of ['Busca nos chats','Correção da autenticação OAuth','Nomeação de sessões'])
    assert.ok(String(definition.description).includes(example))
})

test('NAME-05 AC-04 valida quantidade, espaços, duplicidade, quebras e 50 caracteres Unicode',async t=>{
  const {first,chats,store,propose,runtime,thread,call}=await namingTurn(t)
  const before=chats.session(first)
  for(const names of [null,[],['a','b','c','d'],[''],['  '],['Mesmo nome',' Mesmo nome '],['duas\nlinhas'],['linha\u2028nova'],['linha\u2029nova'],['Busca\u0085nos chats'],
    ['Busca\vnos chats'],['Busca\fnos chats'],['\vNome'],['Nome\f'],['\u0085Nome'],
    ['𐐀'.repeat(51)],[42]]){
    assert.equal((await propose(names)).success,false,JSON.stringify(names))
    assert.deepEqual(chats.session(first),before)
    assert.equal(store.events(0).filter(e=>e.kind==='session.titleSuggested').length,0)
  }
  runtime.finish(thread)
  assert.equal(chats.session(first).title,before.title)
  assert.equal(chats.session(first).title_suggestion,null)
  assert.equal(namingState(store,first).titleOffer,undefined)
  await call('chat.send',first,{text:'Proposta corrigida'})
  await packWait(()=>!!runtime.connections.get(thread)?.turn)
  const names=['𐐀'.repeat(50),' Revisão de OAuth ','Busca de chats']
  assert.equal((await propose(names)).success,true)
  assert.equal((await propose(names)).success,true)
  assert.equal((await propose(['Mudança concorrente'])).success,false)
  assert.deepEqual(chats.session(first),before)
  assert.equal(store.events(0).filter(e=>e.kind==='session.titleSuggested').length,0)
  runtime.finish(thread)
  assert.deepEqual(namingState(store,first).titleOffer?.names,[names[0],names[1].trim(),names[2]])
  assert.equal(chats.session(first).title,before.title)
  assert.equal(store.events(0).filter(e=>e.kind==='session.titleSuggested').length,1)
})

function namingState(store:Store,target:Target){
  return projectSessions(store.events(0,2048),'en').find(s=>s.key===sessionKey(target))!
}

test('NAME-04 AC-05 turno sem proposta segue elegível sem extrair palavras do prompt',async t=>{
  const {first,store,chats,runtime,thread,call,propose}=await namingTurn(t)
  runtime.finish(thread)
  assert.equal(chats.session(first).title_suggestion,null)
  assert.equal(namingState(store,first).title,'Session 1')
  assert.equal(namingState(store,first).titleOffer,undefined)
  assert.equal(store.events(0).filter(e=>e.kind==='session.titleSuggested').length,0)
  await call('chat.send',first,{text:'O objetivo é agora corrigir a autenticação OAuth'})
  await packWait(()=>!!runtime.connections.get(thread)?.turn)
  assert.equal((await propose(['Correção da autenticação OAuth'])).success,true)
  runtime.finish(thread)
  assert.deepEqual(namingState(store,first).titleOffer?.names,['Correção da autenticação OAuth'])
})

test('NAME-04 AC-06 proposta fica pendente somente ao terminar com sucesso, vinculada a sessão e turno',async t=>{
  const {first,store,chats,runtime,thread,propose}=await namingTurn(t)
  const turnId=runtime.connections.get(thread)?.turn
  const names=['Busca nos chats','Revisão da pesquisa']
  assert.equal((await propose(names)).success,true)
  assert.equal(namingState(store,first).titleOffer,undefined)
  assert.equal(chats.session(first).title_suggestion,null)
  runtime.finish(thread)
  const events=store.events(0),published=events.filter(e=>e.kind==='session.titleSuggested')
  assert.equal(published.length,1)
  assert.deepEqual(published[0].target,{...first,turnId})
  const offer=JSON.parse(chats.session(first).title_suggestion!)
  assert.deepEqual(offer,{id:offer.id,conversationId:first.conversationId,turnId,names})
  assert.ok(typeof offer.id==='string'&&offer.id.length>0)
  assert.deepEqual(published[0].payload,{offer})
  assert.ok(published[0].sequence>events.find(e=>e.kind==='turn.completed')!.sequence)
  assert.deepEqual(namingState(store,first).titleOffer,offer)
  assert.equal(chats.session(first).title,'Sessão 1')
})

test('NAME-04 AC-07 ofertas pendentes e encerradas impedem publicação adicional',async t=>{
  const {first,create,call,tool,store,chats,runtime,thread,propose}=await namingTurn(t)
  assert.equal((await propose(['Busca nos chats'])).success,true)
  runtime.finish(thread)
  const offer=namingState(store,first).titleOffer!
  const sender=await create()
  // A session message can run a new turn without expiring the human offer.
  await tool(sender,'mirai_send_message',{id:first.sessionId,operationId:'agent-msg',text:'Outra sessão'})
  await packWait(()=>!!runtime.connections.get(thread)?.turn)
  assert.equal((await propose(['Outra proposta'])).success,false)
  runtime.finish(thread)
  assert.deepEqual(namingState(store,first).titleOffer,offer)
  await call('session.decideTitle',first,{offerId:offer.id,decision:'dismiss'})
  await call('chat.send',first,{text:'Novo turno'})
  await packWait(()=>!!runtime.connections.get(thread)?.turn)
  assert.equal((await propose(['Outra proposta'])).success,false)
  runtime.finish(thread)
  assert.equal(chats.session(first).title_suggestion,'')
  assert.equal(namingState(store,first).titleOffer,undefined)
  assert.equal(store.events(0).filter(e=>e.kind==='session.titleSuggested').length,1)
})

test('NAME-07 AC-01 mensagem humana aceita ou enfileirada encerra oferta, preservando o título',async t=>{
  const {first,create,call,tool,store,chats,runtime,thread,propose}=await namingTurn(t)
  assert.equal((await propose(['Busca nos chats'])).success,true)
  runtime.finish(thread)
  const offer=namingState(store,first).titleOffer!
  await call('chat.send',first,{text:'Continue sem mudar o nome'})
  assert.equal(chats.session(first).title_suggestion,'')
  assert.equal(namingState(store,first).title,'Session 1')
  assert.equal(namingState(store,first).titleOffer,undefined)
  assert.deepEqual(store.events(0).findLast(e=>e.kind==='session.titleDecided')?.payload,{offerId:offer.id,decision:'ignored'})
  runtime.finish(thread)
  const second=await create(),sender=await create()
  await call('chat.send',second,{text:'Primeiro'})
  const secondThread=chats.session(second).thread_id!
  await packWait(()=>!!runtime.connections.get(secondThread)?.turn)
  assert.equal((await runtime.invoke(secondThread,'mirai_suggest_session_names',{names:['Outro assunto']})).success,true)
  runtime.finish(secondThread)
  await tool(sender,'mirai_send_message',{id:second.sessionId,operationId:'agent-msg',text:'Mensagem de outra sessão'})
  await packWait(()=>!!runtime.connections.get(secondThread)?.turn)
  assert.ok(namingState(store,second).titleOffer)
  const result=await call('chat.send',second,{text:'Segue conversa humana'})
  assert.equal(result.queued,true)
  assert.equal(namingState(store,second).titleOffer,undefined)
  assert.equal(chats.session(second).title_suggestion,'')
  assert.equal(namingState(store,second).title,'Session 2')
})

test('NAME-07 AC-02 prompt humano já enfileirado impede oferta, mensagem de sessão não impede',async t=>{
  const {first,create,call,tool,store,chats,runtime,thread,propose}=await namingTurn(t)
  assert.equal((await propose(['Busca nos chats'])).success,true)
  assert.equal((await call('chat.send',first,{text:'Continuar a conversa'})).queued,true)
  runtime.finish(thread)
  assert.equal(chats.session(first).title_suggestion,'')
  assert.equal(namingState(store,first).titleOffer,undefined)
  assert.equal(store.events(0).filter(e=>e.kind==='session.titleSuggested').length,0)
  assert.equal(store.events(0).findLast(e=>e.kind==='session.titleDecided')?.payload.decision,'ignored')
  await packWait(()=>!!runtime.connections.get(thread)?.turn)
  assert.equal((await propose(['Outra proposta'])).success,false)
  runtime.finish(thread)
  const peer=await create()
  await call('chat.send',peer,{text:'Busca'})
  const peerThread=chats.session(peer).thread_id!
  await packWait(()=>!!runtime.connections.get(peerThread)?.turn)
  assert.equal((await runtime.invoke(peerThread,'mirai_suggest_session_names',{names:['Pesquisa dos chats']})).success,true)
  await tool(first,'mirai_send_message',{id:peer.sessionId,operationId:'peer-msg',text:'Outra sessão na fila'})
  assert.ok(queued(store,peer)[0]?.sender)
  runtime.finish(peerThread)
  assert.deepEqual(namingState(store,peer).titleOffer?.names,['Pesquisa dos chats'])
})

test('NAME-EDGE-01 falha, interrupção e proposta inválida não consomem oportunidade',async t=>{
  const {first,call,store,chats,runtime,thread,propose}=await namingTurn(t)
  const originalTitle=chats.session(first).title
  const originalProjectedTitle=namingState(store,first).title
  function unchanged(){
    assert.equal(chats.session(first).title,originalTitle)
    assert.equal(chats.session(first).title_is_default,1)
    assert.equal(namingState(store,first).title,originalProjectedTitle)
    assert.equal(chats.session(first).title_suggestion,null)
    assert.equal(namingState(store,first).titleOffer,undefined)
  }
  for(const status of ['interrupted','failed'] as const){
    assert.equal((await propose(['Busca nos chats'])).success,true)
    runtime.finish(thread,status)
    unchanged()
    await call('chat.send',first,{text:'Tentativa após '+status})
    await packWait(()=>!!runtime.connections.get(thread)?.turn)
  }
  assert.equal((await propose(['Busca nos chats'])).success,true)
  await call('chat.stop',first)
  assert.equal((await propose(['Proposta após cancelamento'])).success,false)
  // A successful result racing the cancellation still cannot publish a cancelled proposal.
  runtime.finish(thread)
  unchanged()
  await call('chat.send',first,{text:'Tentativa após cancelamento'})
  await packWait(()=>!!runtime.connections.get(thread)?.turn)
  assert.equal((await propose([' '])).success,false)
  runtime.finish(thread)
  unchanged()
  await call('chat.send',first,{text:'Tentativa final'})
  await packWait(()=>!!runtime.connections.get(thread)?.turn)
  assert.equal((await propose(['Busca nos chats'])).success,true)
  runtime.finish(thread)
  assert.deepEqual(namingState(store,first).titleOffer?.names,['Busca nos chats'])
  assert.equal(chats.session(first).title,originalTitle)
  assert.equal(namingState(store,first).title,originalProjectedTitle)
  assert.equal(store.events(0).filter(e=>e.kind==='session.titleSuggested').length,1)
})

test('NAME-EDGE-04 proposta tardia e decisão obsoleta respeitam nome manual e decisões confirmadas',async t=>{
  const {first,create,call,store,chats,runtime,thread,propose}=await namingTurn(t)
  assert.equal((await propose(['Busca nos chats'])).success,true)
  await call('session.rename',first,{title:'Nome confirmado'})
  runtime.finish(thread)
  assert.equal(namingState(store,first).titleOffer,undefined)
  assert.equal(chats.session(first).title,'Nome confirmado')
  assert.equal(chats.session(first).title_suggestion,'')
  assert.equal((await propose(['Proposta tardia'])).success,false)
  for(const decision of ['accept','dismiss','ignored'] as const){
    const target=await create()
    await call('chat.send',target,{text:'Início'})
    const targetThread=chats.session(target).thread_id!
    await packWait(()=>!!runtime.connections.get(targetThread)?.turn)
    assert.equal((await runtime.invoke(targetThread,'mirai_suggest_session_names',{names:['Novo assunto']})).success,true)
    runtime.finish(targetThread)
    const offer=namingState(store,target).titleOffer!
    if(decision==='ignored')await call('chat.send',target,{text:'Continuar'})
    else await call('session.decideTitle',target,{offerId:offer.id,decision,title:offer.names[0]})
    const before=chats.session(target)
    await assert.rejects(call('session.decideTitle',target,{offerId:offer.id,decision:'edit',title:'Nome antigo'}))
    assert.deepEqual(chats.session(target),before)
    assert.equal(namingState(store,target).titleOffer,undefined)
  }
})

test('NAME-EDGE-05 repetição de proposta, conclusão, decisão e criação não duplica registros',async t=>{
  const {first,call,store,chats,runtime,thread,propose,scope,path}=await namingTurn(t)
  const turnId=runtime.connections.get(thread)?.turn
  assert.ok(turnId)
  const names=['Busca nos chats']
  assert.equal((await propose(names)).success,true)
  assert.equal((await propose(names)).success,true)
  runtime.finish(thread)
  runtime.connections.get(thread)!.receive({kind:'completed',threadId:thread,turnId,status:'completed',at:Date.now(),durationMs:1})
  const offer=namingState(store,first).titleOffer!
  assert.equal(store.events(0).filter(e=>e.kind==='session.titleSuggested').length,1)
  assert.equal(store.events(0).filter(e=>e.kind==='turn.completed'&&e.target.turnId===turnId).length,1)
  const payload={offerId:offer.id,decision:'accept',title:names[0]}
  const receipt=await call('session.decideTitle',first,payload,'retry-title')
  assert.deepEqual(await call('session.decideTitle',first,payload,'retry-title'),receipt)
  assert.equal(store.events(0).filter(e=>e.kind==='session.titleDecided').length,1)
  assert.equal(chats.session(first).title,names[0])
  const created=await call('session.create',scope,{},'retry-create')
  assert.deepEqual(await call('session.create',scope,{},'retry-create'),created)
  assert.equal(store.events(0).filter(e=>e.kind==='session.opened').length,2)
  const terminal=await call('terminal.create',scope,{},'retry-terminal')
  assert.deepEqual(await call('terminal.create',scope,{},'retry-terminal'),terminal)
  assert.deepEqual((await call('terminal.list',scope)).terminals,[terminal])
  assert.equal(store.events(0).filter(e=>e.kind==='terminal.created').length,1)
  const filePayload={path:'retry.txt',content:'Original'}
  const file=await call('files.create',scope,filePayload,'retry-file')
  assert.equal(file.path,join(path,filePayload.path))
  // Files use exclusive creation at their resolved path; a retry reports the
  // existing file and cannot overwrite it or create a second copy.
  await assert.rejects(call('files.create',scope,filePayload,'retry-file'),{code:'EEXIST'})
  assert.equal(readFileSync(join(path,filePayload.path),'utf8'),'Original')
  assert.deepEqual(readdirSync(path).filter(name=>name.startsWith('retry')),['retry.txt'])
  await assert.rejects(call('files.create',scope,{...filePayload,content:'Substituição'},'different-file-operation'),{code:'EEXIST'})
  assert.equal(readFileSync(join(path,filePayload.path),'utf8'),'Original')
})


test('Contexto atualizado por turno', async t => {
  const runtime=packProviders()
  const f=await fixture(t,{providers:runtime.providers})
  const a=f.checkout(), b=f.checkout('pending')
  const foreign=(await f.call('workspace.create',env,{title:'Externa',selection:[]})).target as Target
  const external=f.checkout('Pronta',foreign.workspaceId!,join(f.dir,'externa'))
  const project=String(f.store.sql.prepare('SELECT project_id FROM worktrees WHERE id=?').get(a.tree)?.project_id)
  f.store.sql.prepare('UPDATE worktrees SET branch=? WHERE id=?').run('mirai/test',a.tree)
  f.store.sql.prepare('UPDATE projects SET name=? WHERE id=?').run('Mirai',project)
  await f.call('chat.send',f.first,{text:'Analise o projeto'})
  const thread=f.chats.session(f.first).thread_id!
  const expected={id:a.tree,projectId:project,name:'Mirai',path:a.cwd,branch:'mirai/test',reference:'main'}
  await t.test('CTXMENT-CTX-02',()=>{
    assert.ok(runtime.guidance[0].includes(JSON.stringify(expected)))
    assert.ok(!runtime.guidance[0].includes(JSON.stringify(b.cwd)))
    assert.ok(!runtime.guidance[0].includes(JSON.stringify(external.cwd)))
  })
  await t.test('CTXMENT-CTX-04',()=>assert.match(runtime.guidance[0],/use the worktrees.*mirai_worktrees.*ask the user/i))
  await t.test('CTXMENT-CTX-05',async()=>assert.deepEqual(await runtime.result(thread,'mirai_worktrees'),[expected]))
  await t.test('CTXMENT-CTX-07',async()=>{
    const file=join(f.dir,'externo.txt');writeFileSync(file,'teste')
    assert.equal((await runtime.result(thread,'mirai_file',{operation:'read',path:file})).content,'teste')
    await f.call('session.setAccessMode',f.first,{accessMode:'ask-for-approval'})
    runtime.finish(thread)
    await f.call('chat.send',f.first,{text:'Escreva o arquivo'})
    const writing=runtime.invoke(thread,'mirai_file',{operation:'write',path:'prova.txt',content:'nova'})
    await packWait(()=>f.store.events(0).some(e=>e.kind==='chat.request'&&e.payload.state==='pending'))
    const pending=f.store.events(0).findLast(e=>e.kind==='chat.request'&&e.payload.state==='pending')!
    assert.ok(!existsSync(join(f.path,'prova.txt')))
    await f.call('chat.respond',f.first,{requestId:pending.payload.requestId,decision:'deny'})
    assert.equal((await writing).success,false)
    assert.ok(!existsSync(join(f.path,'prova.txt')))
    await f.call('session.setAccessMode',f.first,{accessMode:'full-access'})
  })
  runtime.finish(thread)
  f.store.sql.prepare('UPDATE projects SET name=? WHERE id=?').run('Mirai novo',project)
  f.store.sql.prepare('UPDATE inclusions SET state=? WHERE project_id=(SELECT project_id FROM worktrees WHERE id=?)').run('Pronta',b.tree)
  await f.call('chat.send',f.first,{text:'Continue'})
  await t.test('CTXMENT-CTX-03',()=>{
    assert.equal(runtime.opens.length,1)
    assert.ok(runtime.guidance.at(-1)?.includes(JSON.stringify({...expected,name:'Mirai novo'})))
    assert.ok(runtime.guidance.at(-1)?.includes(JSON.stringify(b.cwd)))
    assert.ok(!runtime.guidance.at(-1)?.includes(JSON.stringify(external.cwd)))
  })
  runtime.finish(thread)
  f.store.sql.prepare('UPDATE inclusions SET state=? WHERE workspace_id=?').run('pending',f.scope.workspaceId!)
  await f.call('chat.send',f.first,{text:'Continue'})
  await t.test('CTXMENT-CTX-06',()=>assert.match(runtime.guidance.at(-1)??'',/Activity worktrees: \[\]/))
  runtime.finish(thread)
})


test('Comunicação por nome parcial',async t=>{
  const runtime=packProviders()
  const f=await fixture(t,{providers:runtime.providers})
  const a=await f.create(),b=await f.create(),c=await f.create()
  for(const [target,title] of [[a,'Revisão'],[b,'Revisão de código'],[c,'Revisão de arquitetura']] as const)
    await f.call('session.rename',target,{title})
  const outside=(await f.call('workspace.create',env,{title:'Outra',selection:[]})).target as Target
  const external=(await f.call('session.create',outside,{})).target as Target
  await f.call('session.rename',external,{title:'Revisão de código'})
  await f.call('chat.send',f.first,{text:'Envie uma mensagem para a revisão'})
  const thread=f.chats.session(f.first).thread_id!
  const list=(name:unknown)=>runtime.result(thread,'mirai_list_sessions',{name})
  const send=(name:unknown,operationId:string)=>runtime.invoke(thread,'mirai_send_message',{name,text:'Olá',operationId})
  await t.test('CTXMENT-COM-01',()=>assert.match(runtime.connections.get(thread)?.instructions??'',/mirai_list_sessions.*mirai_send_message.*ID/i))
  await t.test('CTXMENT-COM-02',async()=>assert.deepEqual((await list('  REVISAO ')).candidates.map((item:Data)=>item.id),[a.sessionId,b.sessionId,c.sessionId]))
  await t.test('CTXMENT-COM-03',async()=>assert.deepEqual(await list('codigo'),{status:'unique',destination:{id:b.sessionId,title:'Revisão de código',available:true}}))
  await t.test('CTXMENT-COM-04',async()=>assert.deepEqual(await list('Revisão'),{status:'ambiguous',candidates:[{id:a.sessionId,title:'Revisão',available:true},{id:b.sessionId,title:'Revisão de código',available:true},{id:c.sessionId,title:'Revisão de arquitetura',available:true}]}))
  await t.test('CTXMENT-COM-05',async()=>assert.deepEqual(await list('financeiro'),{status:'missing'}))
  await t.test('CTXMENT-COM-06',()=>assert.match(runtime.connections.get(thread)?.instructions??'',/ambiguous or missing.*ask the user.*numbered options/i))
  await t.test('CTXMENT-COM-07',async()=>{
    const before=runtime.sends.length
    const reply=await send('revisao','ambiguous')
    assert.equal(JSON.parse(reply.text).status,'ambiguous')
    assert.equal((await send('financeiro','missing')).success,false)
    assert.equal(runtime.sends.length,before)
  })
  let originalDelivery:Data
  await t.test('CTXMENT-COM-08',async()=>{
    const reply=await send('codigo','delivery')
    assert.equal(reply.success,true)
    originalDelivery=JSON.parse(reply.text)
    await packWait(()=>runtime.sends.some(item=>item.text==='Olá'))
    assert.equal(runtime.sends.find(item=>item.text==='Olá')?.thread,f.chats.session(b).thread_id)
  })
  await t.test('CTXMENT-COM-09',async()=>{
    assert.equal((await list('codigo')).destination.id,b.sessionId)
    assert.equal((await runtime.invoke(thread,'mirai_send_message',{id:external.sessionId,text:'Não enviar',operationId:'foreign'})).success,false)
    await f.call('session.setAccessMode',f.first,{accessMode:'ask-for-approval'})
    runtime.finish(thread)
    await f.call('chat.send',f.first,{text:'Envie para arquitetura'})
    const before=runtime.sends.length
    const request=await send('arquitetura','restricted')
    assert.equal(request.success,true)
    await packWait(()=>f.store.events(0).some(e=>e.kind==='chat.request'&&e.payload.state==='pending'))
    await f.call('chat.respond',f.first,{requestId:approvalCard(f.store,f.first),decision:'deny'})
    await packWait(()=>queued(f.store,c).length===0)
    const repeated=await send('arquitetura','restricted')
    assert.equal(JSON.parse(repeated.text).delivery,'denied')
    assert.equal(runtime.sends.length,before)
  })
  await t.test('CTXMENT-COM-10',async()=>{
    for(const name of ['  ',23]){
      assert.equal((await runtime.invoke(thread,'mirai_list_sessions',{name})).success,false)
      assert.equal((await send(name,'invalid-'+name)).success,false)
    }
  })
  await t.test('CTXMENT-EDGE-04',async()=>{
    await f.call('session.rename',b,{title:'Implementação'})
    const retry=await send('codigo','delivery')
    assert.equal(retry.success,true)
    const result=JSON.parse(retry.text)
    assert.deepEqual({...result,delivery:undefined},{...originalDelivery,delivery:undefined})
    assert.equal(runtime.sends.filter(item=>item.text==='Olá').length,1)
  })
  await t.test('CTXMENT-COM-11',async()=>{
    await f.call('session.end',c)
    assert.equal((await send('arquitetura','unavailable')).success,false)
    assert.equal(runtime.sends.filter(item=>item.text==='Olá').length,1)
  })
})


test('Identidade de menções', async t=>{
  const project=resourceMention('project','id-a','Mirai versão')
  const session=resourceMention('session','id-b','Mirai versão')
  const terminal=resourceMention('terminal','id-c','Terminal 1')
  const full=[project,session,terminal].join(' ')
  const map:Mentions=new Map()
  const short=shorten(full,map)
  await t.test('CTXMENT-MEN-05',()=>{
    assert.deepEqual(readResourceMention(project),{kind:'project',id:'id-a',label:'Mirai versão'})
    assert.equal(expand(short,map),full)
    const literal='Literal @Review and '+resourceMention('session','one','Review')
    const mixed:Mentions=new Map()
    assert.equal(expand(shorten(literal,mixed),mixed),literal)
    const punctuation=resourceMention('session','one','Review')+','
    const punctuated:Mentions=new Map()
    assert.equal(expand(shorten(punctuation,punctuated),punctuated),punctuation)
    assert.ok(mentionsResource(punctuation,'session','one'))
  })
  await t.test('CTXMENT-MEN-07',()=>{
    const duplicate=resourceMention('session','id-d','Mirai versão')
    const both:Mentions=new Map()
    assert.equal(expand(shorten(session+' '+duplicate,both),both),session+' '+duplicate)
    const stored=expand('Antes '+short+' depois',map), restored:Mentions=new Map()
    assert.equal(expand(shorten(stored,restored),restored),stored)
    assert.equal(restored.size,3)
  })
  await t.test('CTXMENT-MEN-08',()=>{
    const edited=short.slice(short.indexOf(' ')+1)
    pruneResourceMentions(edited,map)
    assert.equal(expand(edited,map),session+' '+terminal)
    assert.ok(!expand(short,map).includes(project))
  })
  await t.test('CTXMENT-MEN-15',()=>{
    const legacy='@session[id=abc,label=Sess%C3%A3o%2011] @terminal[id=123,label=Terminal%201]'
    const legacyMap:Mentions=new Map()
    assert.equal(expand(shorten(legacy,legacyMap),legacyMap),legacy)
  })
  await t.test('Codec distingue identidade e tipo',()=>{
    assert.ok(mentionsResource(session,'session','id-b'))
    assert.ok(!mentionsResource(project,'session','id-a'))
    assert.ok(!mentionsResource(terminal,'terminal','id-b'))
  })
  await t.test('CTXMENT-MEN-17',()=>{
    const files='@"worktrees/api/Arquivo com espaço.ts" /review'
    const fileMap:Mentions=new Map()
    assert.equal(expand(shorten(files,fileMap),fileMap),files)
  })
  await t.test('CTXMENT-EDGE-02',()=>{
    for(const invalid of ['@session[id=abc,label=%ZZ]','@session[id=abc,label=%ZZ/foo]','@session[id=abc,label=bad label]']){
      assert.equal(readResourceMention(invalid),undefined)
      assert.equal(mentionsResource(invalid,'session','abc'),false)
      assert.equal(shorten(invalid,new Map()),invalid)
    }
  })
  const runtime=packProviders(),f=await fixture(t,{providers:runtime.providers})
  const checkout=f.checkout(),id=String(f.store.sql.prepare('SELECT project_id FROM worktrees WHERE id=?').get(checkout.tree)?.project_id)
  const external=(await f.call('workspace.create',env,{title:'Externa',selection:[]})).target as Target
  const outside=f.checkout('Pronta',external.workspaceId!,join(f.dir,'externa'))
  const outsideId=String(f.store.sql.prepare('SELECT project_id FROM worktrees WHERE id=?').get(outside.tree)?.project_id)
  const text=resourceMention('project',id,'Nome antigo')+' '+resourceMention('project',outsideId,'Externa')
  await f.call('chat.send',f.first,{text})
  await t.test('CTXMENT-MEN-06',()=>{
    assert.ok(runtime.guidance[0].includes('Mentioned project '+id+': '+JSON.stringify({id:checkout.tree,projectId:id,name:'api',path:checkout.cwd,branch:null,reference:'main'})))
    assert.equal(runtime.sends[0].text,text)
    assert.equal(f.store.events(0).findLast(e=>e.kind==='chat.message'&&e.payload.role==='user')?.payload.text,text)
  })
  await t.test('CTXMENT-EDGE-01',()=>{
    assert.ok(!runtime.guidance[0].includes(outside.cwd))
    assert.ok(runtime.guidance[0].includes('Mentioned project '+outsideId+': unavailable'))
  })
  const thread=f.chats.session(f.first).thread_id!
  runtime.finish(thread)
  f.store.sql.prepare('UPDATE inclusions SET state=? WHERE project_id=?').run('pending',id)
  await f.call('chat.send',f.first,{text})
  await t.test('CTXMENT-EDGE-03',()=>{
    assert.ok(runtime.guidance.at(-1)?.includes('Mentioned project '+id+': unavailable'))
    assert.ok(!runtime.guidance.at(-1)?.includes(checkout.cwd))
  })
})


test('NATURAL-01 usa nomes em consultas e interações com sessões e terminais',async t=>{
  const runtime=packProviders(),f=await fixture(t,{providers:runtime.providers,accessMode:'ask-for-approval'})
  const peer=await f.create(),other=await f.create()
  await f.call('session.rename',peer,{title:'Sessão 4'})
  await f.call('session.rename',other,{title:'Sessão 40'})
  const a=await f.call('terminal.create',f.scope),b=await f.call('terminal.create',f.scope)
  await f.call('terminal.rename',f.scope,{id:b.id,name:'Revisão de logs'})
  const outside=(await f.call('workspace.create',env,{title:'Outra atividade',selection:[]})).target as Target
  const external=(await f.call('session.create',outside,{title:'Externa'})).target as Target
  const externalTerminal=await f.call('terminal.create',outside)
  await f.call('chat.send',peer,{text:'Trabalho em andamento'})
  const peerThread=f.chats.session(peer).thread_id!
  runtime.connections.get(peerThread)!.receive({kind:'item',threadId:peerThread,turnId:runtime.connections.get(peerThread)!.turn!,item:{kind:'text',itemId:'status-natural',text:'Analisando os testes',streaming:false,at:Date.now()}})
  await f.call('chat.send',f.first,{text:'O que tem na sessão 4? Leia o terminal 1 e o de revisão de logs.'})
  const thread=f.chats.session(f.first).thread_id!
  const status=async(args:Data)=>runtime.result(thread,'mirai_session_status',args)
  const read=async(args:Data)=>runtime.result(thread,'mirai_terminal',{...args,operation:'read'})
  const ambiguous=await status({name:'SESSAO 4'})
  assert.equal(ambiguous.status,'ambiguous')
  assert.deepEqual(ambiguous.candidates.map((item:Data)=>item.title),['Sessão 4','Sessão 40'])
  assert.deepEqual(await status({name:'inexistente'}),{status:'missing'})
  await f.call('session.rename',other,{title:'Outra revisão'})
  const found=await status({name:'sessao 4'})
  assert.equal(found.title,'Sessão 4')
  assert.equal(found.running,true)
  assert.equal(found.lastAssistantMessage,'Analisando os testes')
  assert.deepEqual(await status({id:peer.sessionId}),found)
  assert.equal((await runtime.invoke(thread,'mirai_session_status',{id:external.sessionId})).success,false)
  assert.equal((await runtime.invoke(thread,'mirai_terminal',{id:externalTerminal.id,operation:'read'})).success,false)
  assert.equal((await read({name:'terminal 1'})).untrusted,true)
  assert.equal((await read({name:'REVISAO DE LOGS'})).untrusted,true)
  const terminals=await runtime.result(thread,'mirai_list_terminals')
  assert.deepEqual(terminals.terminals.map((item:Data)=>[item.id,item.title]),[[a.id,'Terminal 1'],[b.id,'Revisão de logs']])
  await f.call('terminal.rename',f.scope,{id:a.id,name:'Revisão'})
  assert.equal((await read({name:'revisao'})).status,'ambiguous')
  assert.deepEqual(await read({name:'inexistente'}),{status:'missing'})
  for(const decision of ['deny','allow']){
    const write=runtime.invoke(thread,'mirai_terminal',{name:'revisao de logs',operation:'write',input:'teste'})
    await packWait(()=>f.store.events(0).findLast(e=>e.kind==='chat.request')?.payload.state==='pending')
    const card=f.store.events(0).findLast(e=>e.kind==='chat.request'&&e.payload.state==='pending')!
    assert.equal((card.payload.input as Data).id,b.id)
    await f.call('chat.respond',f.first,{requestId:card.payload.requestId,decision})
    assert.equal((await write).success,decision==='allow')
  }
  assert.match(runtime.connections.get(thread)?.instructions??'',/never (?:show|expose).*IDs/i)
  runtime.finish(thread)
  await f.call('chat.send',f.first,{text:'Leia a revisão de logs',composed:true})
  assert.equal((await runtime.invoke(thread,'mirai_terminal',{name:'revisao de logs',operation:'read'})).success,false)
  assert.equal((await runtime.invoke(thread,'mirai_session_status',{name:'sessao 4'})).success,false)
})


test('NATURAL-02 consulta o trabalho anterior de outra sessão sem iniciar um novo turno',async t=>{
  const runtime=packProviders(),f=await fixture(t,{providers:runtime.providers})
  const peer=await f.create(),closed=await f.create(),outside=(await f.call('workspace.create',env,{title:'Outra atividade',selection:[]})).target as Target
  const external=(await f.call('session.create',outside,{title:'Externa'})).target as Target
  await f.call('session.rename',peer,{title:'Combos da Briar e alternativas'})
  await f.call('session.rename',closed,{title:'Pesquisa encerrada'})
  await f.call('chat.send',peer,{text:'Quais combos da Briar?'})
  const thread=f.chats.session(peer).thread_id!
  const answer=(thread:string,itemId:string,text:string)=>runtime.connections.get(thread)!.receive({kind:'item',threadId:thread,turnId:runtime.connections.get(thread)!.turn!,item:{kind:'text',itemId,text,streaming:false,at:Date.now()}})
  answer(thread,'briar-1','Combo Q + W + E e alternativa R.')
  runtime.finish(thread)
  await f.call('chat.send',peer,{text:'Pergunte para PrintName'})
  answer(thread,'briar-2','PrintName 5 respondeu.')
  runtime.finish(thread)
  await f.call('chat.send',closed,{text:'Pesquisa encerrada'})
  const closedThread=f.chats.session(closed).thread_id!
  answer(closedThread,'closed-1','Pesquisa anterior preservada.')
  runtime.finish(closedThread)
  await f.call('session.end',closed)
  await f.call('chat.send',f.first,{text:'O que foi trabalhado na sessão combos da briar?'})
  const originThread=f.chats.session(f.first).thread_id!
  const history=(args:Data)=>runtime.result(originThread,'mirai_session_history',args)
  const before=runtime.sends.length
  const page=await history({name:'combos da briar',limit:2})
  assert.equal(page.title,'Combos da Briar e alternativas')
  assert.deepEqual(page.messages.map((item:Data)=>[item.role,item.text]),[['user','Pergunte para PrintName'],['assistant','PrintName 5 respondeu.']])
  assert.equal(page.hasMore,true)
  const earlier=await history({id:peer.sessionId,before:page.nextBefore,limit:2})
  assert.deepEqual(earlier.messages.map((item:Data)=>[item.role,item.text]),[['user','Quais combos da Briar?'],['assistant','Combo Q + W + E e alternativa R.']])
  assert.equal(earlier.hasMore,false)
  assert.equal(earlier.nextBefore,null)
  assert.equal(runtime.sends.length,before)
  assert.equal((await history({name:'pesquisa encerrada'})).messages.at(-1).text,'Pesquisa anterior preservada.')
  assert.equal((await runtime.invoke(originThread,'mirai_session_history',{id:external.sessionId})).success,false)
  assert.equal((await runtime.invoke(originThread,'mirai_session_history',{scope:'global',name:'combos'})).success,false)
  assert.equal((await runtime.invoke(originThread,'mirai_session_history',{name:'combos',limit:0})).success,false)
  const legacy=await f.create({title:'Sessão com histórico anterior'})
  const {legacyConversation}=await import('./fixtures/legacy-conversation')
  const restored=legacyConversation(f.store,legacy,'/clear','Conteúdo de antes da limpeza')
  const hidden=await history({id:legacy.sessionId})
  assert.equal(hidden.earlierConversationsRequireConsent,true)
  assert.ok(!hidden.messages.some((item:Data)=>item.text==='Conteúdo de antes da limpeza'))
  await f.call('chat.allowHistory',restored)
  const allowed=await history({id:legacy.sessionId})
  assert.equal(allowed.earlierConversationsRequireConsent,false)
  assert.ok(allowed.messages.some((item:Data)=>item.text==='Conteúdo de antes da limpeza'))
  const duplicate=await f.create({title:'Combos da Briar mais exemplos'})
  await f.call('session.rename',duplicate,{title:'Combos da Briar mais exemplos'})
  assert.equal((await history({name:'combos da briar'})).status,'ambiguous')
  assert.deepEqual(await history({name:'inexistente'}),{status:'missing'})
  runtime.finish(originThread)
  await f.call('chat.send',f.first,{text:'Leia o histórico',composed:true})
  assert.equal((await runtime.invoke(originThread,'mirai_session_history',{id:peer.sessionId})).success,false)
})

test('NATURAL-03 sessão recebe orientação para responder à origem com a ferramenta de mensagem',async t=>{
  const runtime=packProviders(),f=await fixture(t,{providers:runtime.providers})
  const peer=await f.create()
  await f.call('session.rename',peer,{title:'Sessão 2'})
  await f.call('chat.send',f.first,{text:'Peça um resumo à sessão 2'})
  const originThread=f.chats.session(f.first).thread_id!
  assert.equal((await runtime.result(originThread,'mirai_send_message',{name:'sessao 2',text:'Resuma o trabalho e envie de volta à origem.',operationId:'resumo'})).accepted,true)
  await packWait(()=>runtime.sends.some(item=>item.text==='Resuma o trabalho e envie de volta à origem.'))
  const peerThread=f.chats.session(peer).thread_id!
  assert.match(runtime.guidance.at(-1)??'',/reply.*mirai_send_message.*sender.*without.*another human request/i)
  assert.equal((await runtime.result(peerThread,'mirai_send_message',{id:f.first.sessionId,text:'Resumo verificado',operationId:'retorno'})).accepted,true)
  runtime.finish(originThread)
  await packWait(()=>runtime.sends.some(item=>item.text==='Resumo verificado'&&item.thread===originThread))
  assert.equal(f.store.events(0).filter(e=>e.kind==='chat.request').length,0)
})
import './baseT1'
import './baseT5'

test('Nova aba · verifica a sessão pelo pedido exato e distingue a sessão encerrada',async t=>{
  const {call,scope}=await fixture(t)
  const request={action:'session.create',operationId:randomUUID(),payload:{}}
  assert.deepEqual(await call('tabs.created',scope,request),{status:'missing'})
  const opening=call(request.action,scope,request.payload,request.operationId)
  await assert.rejects(call('tabs.created',scope,request),{issue:{code:'operationInProgress',args:[]}})
  const result=await opening
  assert.deepEqual(await call('tabs.created',scope,request),{status:'created',result})
  const other=(await call('workspace.create',env,{title:'outra',selection:[]})).target as Target
  await assert.rejects(call('tabs.created',other,request))
  await assert.rejects(call('tabs.created',scope,{...request,payload:{title:'outra'}}))
  await assert.rejects(call('tabs.created',scope,{...request,action:'workspace.create'}))
  await call('session.end',result.target as Target)
  assert.deepEqual(await call('tabs.created',scope,request),{status:'closed'})
})

test('Nova aba · verificação lê o terminal criado e nunca inicia outro processo',async t=>{
  const {call,scope,store}=await fixture(t)
  const request={action:'terminal.create',operationId:randomUUID(),payload:{}}
  assert.deepEqual(await call('tabs.created',scope,request),{status:'missing'})
  assert.equal(liveTerminalCount(store),0)
  const opening=call(request.action,scope,request.payload,request.operationId)
  await assert.rejects(call('tabs.created',scope,request),{issue:{code:'operationInProgress',args:[]}})
  const result=await opening
  assert.deepEqual(await call('tabs.created',scope,request),{status:'created',result})
  assert.equal(liveTerminalCount(store),1)
  await call('terminal.close',scope,{id:result.id})
  assert.deepEqual(await call('tabs.created',scope,request),{status:'closed'})
})

test('Guia de projetos · não troca a branch de uma pasta registrada por outra janela',async t=>{
  const f=await repositoriesForSelection(t)
  const path=join(f.dir,'Disponível')
  const request={path,reference:'alternativa',registerOnly:true}
  await assert.rejects(f.call('project.save',env,request),
    error=>error instanceof ApplicationError&&error.issue.code==='invalidProject')
  const projects=(await f.call('catalog.list',env)).projects as {path:string;reference:string}[]
  assert.deepEqual(projects.filter(item=>item.path===path).map(item=>item.reference),['main'])
})

test('Catálogo de projetos · nova leitura após recusa preserva os cadastros e não repete gravações',async t=>{
  const {store,call,selection}=await repositoriesForSelection(t)
  const before=store.events(0)
  const prepare=store.sql.prepare.bind(store.sql)
  const blocked=t.mock.method(store.sql,'prepare',(sql:string)=>{
    if(sql.includes('FROM projects ORDER BY'))throw Object.assign(new Error('catalog unavailable'),{code:'EACCES'})
    return prepare(sql)
  })
  await assert.rejects(call('catalog.list',env),{code:'EACCES'})
  blocked.mock.restore()
  const catalog=await call('catalog.list',env)
  const projects=catalog.projects as {id:string;reference:string;environmentId:string}[]
  assert.deepEqual(projects.map(p=>p.id).sort(),selection.map(p=>p.projectId).sort())
  assert.ok(projects.every(p=>p.reference==='main'&&p.environmentId===env.environmentId))
  assert.deepEqual(await call('catalog.list',env),catalog)
  assert.deepEqual(store.events(0),before)
})

async function emptyClone(t:TestContext){
  const {dir,call}=await fixture(t)
  const path=join(dir,'dovamo')
  const git=(...args:string[])=>execFileSync('git',['-C',path,...args],{encoding:'utf8',stdio:'pipe'}).trim()
  mkdirSync(path)
  git('init','-q','-b','inicio')
  git('config','user.name','Fixture')
  git('config','user.email','fixture@example.invalid')
  git('config','commit.gpgSign','false')
  const read=()=>call('project.branches',env,{path})
  return {path,git,read,call}
}

test('Clone vazio identifica a branch inicial sem materializar referências',async t=>{
  const {git,read}=await emptyClone(t)
  const result=await read()
  assert.equal(result.current,'inicio')
  assert.deepEqual(result.branches,[])
  assert.equal(result.defaultBranch,'')
  assert.ok(typeof result.initialSelection==='string'&&result.initialSelection)
  assert.equal((await read()).initialSelection,result.initialSelection)
  assert.equal(git('for-each-ref'),'')
  assert.equal(git('status','--porcelain'),'')
})

test('Clone vazio só admite inicialização sem referências nem histórico',async t=>{
  const {git,read}=await emptyClone(t)
  git('commit','--allow-empty','-qm','base')
  assert.equal((await read()).initialSelection,undefined)
  git('switch','--orphan','outra')
  assert.equal((await read()).initialSelection,undefined)
  git('switch','--detach','inicio')
  git('branch','-D','inicio')
  assert.equal((await read()).initialSelection,undefined)
})

async function initialRequest(t:TestContext){
  const repo=await emptyClone(t)
  const {path,initialSelection}=await repo.read()
  const create=()=>repo.call('project.initialCommit',env,{path,initialSelection})
  return {...repo,create}
}

test('Clone vazio cria uma única raiz com a mensagem init mirai',async t=>{
  const {git,create,read}=await initialRequest(t)
  await create()
  assert.equal(git('log','--format=%B'),'init mirai')
  assert.equal(git('rev-list','--count','HEAD'),'1')
  assert.equal(git('ls-tree','HEAD'),'')
  assert.deepEqual((await read()).branches,['inicio'])
})

test('Clone vazio preserva arquivos e índice',async t=>{
  const {path,git,create}=await initialRequest(t)
  writeFileSync(join(path,'file'),'staged')
  git('add','file')
  writeFileSync(join(path,'file'),'unstaged')
  writeFileSync(join(path,'other'),'untracked')
  const index=git('ls-files','--stage')
  await create()
  assert.equal(git('ls-tree','HEAD'),'')
  assert.equal(git('ls-files','--stage'),index)
  assert.equal(readFileSync(join(path,'file'),'utf8'),'unstaged')
  assert.equal(readFileSync(join(path,'other'),'utf8'),'untracked')
})

test('Clone vazio recusa seleção desatualizada',async t=>{
  const {path,git,create}=await initialRequest(t)
  git('symbolic-ref','HEAD','refs/heads/outra')
  await assert.rejects(create())
  assert.equal(git('for-each-ref'),'')
  git('symbolic-ref','HEAD','refs/heads/inicio')
  git('commit','--allow-empty','-qm','externo')
  await assert.rejects(create())
  assert.equal(git('log','--format=%s'),'externo')
  fs.renameSync(path,path+'-original')
  mkdirSync(path)
  git('init','-q','-b','inicio')
  git('config','user.name','Fixture')
  git('config','user.email','fixture@example.invalid')
  await assert.rejects(create())
  assert.equal(git('for-each-ref'),'')
})

test('Clone vazio recusa seleção desatualizada durante a atualização da referência',async t=>{
  const {git,create}=await initialRequest(t)
  // Change HEAD after the service has finished its reads, just before Git takes the lock.
  const child=ChildProcess.prototype as unknown as {spawn(options:{args:string[]}):number}
  const start=child.spawn
  let changed=false
  t.mock.method(child,'spawn',function(this:typeof child,options:{args:string[]}){
    if(!changed&&options.args.includes('update-ref')){
      changed=true
      git('symbolic-ref','HEAD','refs/heads/depois')
    }
    return start.call(this,options)
  })
  await assert.rejects(create())
  assert.equal(git('symbolic-ref','HEAD'),'refs/heads/depois')
  assert.equal(git('for-each-ref'),'')
})

test('Clone vazio limita pedidos concorrentes a um commit',async t=>{
  const {git,create}=await initialRequest(t)
  const results=await Promise.allSettled([create(),create()])
  assert.equal(results.filter(result=>result.status==='fulfilled').length,1)
  assert.equal(git('rev-list','--count','--all'),'1')
  assert.equal(git('log','--format=%s'),'init mirai')
})

test('Clone vazio comunica falta de identidade sem criar referência',async t=>{
  const {git,create}=await initialRequest(t)
  git('config','user.name','')
  await assert.rejects(create(),error=>error instanceof ApplicationError&&error.issue.code==='initialCommitIdentity')
  assert.equal(git('for-each-ref'),'')
})

test('Pastas locais · recusa raiz incorreta, branch removida e caminho redirecionado antes do cadastro',async t=>{
  const {dir,call,store}=await fixture(t)
  const path=join(dir,'Portal')
  const child=join(path,'src')
  mkdirSync(child,{recursive:true})
  const git=(...args:string[])=>execFileSync('git',['-C',path,'-c','user.email=test@example.org','-c','user.name=Teste',...args],{stdio:'pipe'})
  const issue=(code:string)=>(error:unknown)=>error instanceof ApplicationError&&error.issue.code===code
  await assert.rejects(call('project.branches',env,{path}),issue('notAGitRepository'))
  git('init','-q','-b','main')
  assert.deepEqual((await call('project.branches',env,{path})).branches,[])
  git('commit','--allow-empty','-qm','base')
  await assert.rejects(call('project.branches',env,{path:child}),issue('enterTheGitCloneRoot'))
  const selected=await call('project.branches',env,{path})
  const payload={path:selected.path,reference:'main',registerOnly:true}
  const alias=join(dir,'Atalho')
  await fs.promises.symlink(path,alias,'junction')
  await assert.rejects(call('project.save',env,{...payload,path:alias}),issue('invalidProject'))
  git('branch','-m','atual')
  await assert.rejects(call('project.save',env,payload),issue('selectAnAvailableBranchInTheClone'))
  assert.deepEqual((await call('catalog.list',env)).projects,[])
  const request=command('project.save',env,{...payload,reference:'atual'})
  const saved=await dispatch(store,request)
  assert.deepEqual(await dispatch(store,request),saved)
  const rows=(await call('catalog.list',env)).projects as {id:string;reference:string}[]
  assert.deepEqual(rows.map(p=>[p.id,p.reference]),[[saved.id,'atual']])
})

test('Clone selecionado · não inclui outro repositório se a raiz cadastrada passar a apontar para ele',async t=>{
  const {dir,call,scope,selection}=await repositoriesForSelection(t)
  const path=join(dir,'Disponível')
  const backup=join(dir,'Original')
  const before=await call('workspace.projects',scope)
  const catalog=await call('catalog.list',env)
  await fs.promises.rename(path,backup)
  const chosen={projectId:selection[0].projectId,reference:'main'}
  await assert.rejects(call('workspace.addProjects',scope,{selection:[chosen]}),
    error=>error instanceof ApplicationError&&error.issue.code==='cloneDirectoryUnavailable')
  await fs.promises.symlink(join(dir,'Em revisão'),path,'junction')
  await assert.rejects(call('project.branches',env,{path,projectId:selection[1].projectId}),
    error=>error instanceof ApplicationError&&error.issue.code==='unknownProject')
  await assert.rejects(call('project.branches',env,{path,projectId:chosen.projectId}),
    error=>error instanceof ApplicationError&&error.issue.code==='enterTheGitCloneRoot')
  await assert.rejects(call('workspace.addProjects',scope,{selection:[chosen]}),
    error=>error instanceof ApplicationError&&error.issue.code==='enterTheGitCloneRoot')
  assert.deepEqual(await call('workspace.projects',scope),before)
  assert.deepEqual(await call('catalog.list',env),catalog)
  await fs.promises.unlink(path)
  await fs.promises.rename(backup,path)
  const result=await call('project.branches',env,{path,projectId:chosen.projectId})
  assert.equal(result.path,path)
  assert.deepEqual(result.branches,['alternativa','main'])
})

test('Detalhes do projeto · não confunde leituras incompletas com uma árvore limpa',async t=>{
  const {dir,call,selection}=await repositoriesForSelection(t)
  const path=join(dir,'Disponível')
  const project={path,projectId:selection[0].projectId,reference:'main'}
  const read=()=>call('project.details',env,project)
  const normal=await read()
  assert.equal(normal.changes,0)
  assert.equal(normal.unavailable,undefined)
  const index=join(path,'.git','index')
  const original=existsSync(index)?readFileSync(index):undefined
  writeFileSync(index,'invalid')
  const partial=await read()
  assert.equal(partial.changes,undefined)
  assert.deepEqual(partial.unavailable,['changes','upstream'])
  assert.deepEqual(partial.branches,normal.branches)
  if(original)writeFileSync(index,original)
  else rmSync(index)
  assert.deepEqual(await read(),normal)
})

test('Detalhes do projeto · protege a branch atual e recusa um projeto diferente antes de abrir o editor',async t=>{
  const {dir,call,selection,store}=await repositoriesForSelection(t)
  const path=join(dir,'Disponível')
  const project={path,projectId:selection[0].projectId,previousReference:'main',reference:'alternativa'}
  const save=command('project.save',env,project)
  const result=await dispatch(store,save)
  assert.equal(result.id,project.projectId)
  assert.deepEqual(await dispatch(store,save),result)
  await assert.rejects(call('project.save',env,{...project,reference:'main'}),
    error=>error instanceof ApplicationError&&error.issue.code==='invalidProject')
  const rows=(await call('catalog.list',env)).projects as {id:string;reference:string}[]
  assert.equal(rows.find(p=>p.id===project.projectId)?.reference,'alternativa')
  for(const action of ['project.details','project.editor','project.save']){
    await assert.rejects(call(action,env,{...project,projectId:selection[1].projectId}),
      error=>error instanceof ApplicationError&&error.issue.code==='unknownProject')
  }
})

test('Exclusão · consulta não repete trabalho após interrupção entre disco e banco',async t=>{
  const {store,scope,path,call}=await fixture(t)
  const {generation}=await call('workspace.archive',scope)
  const query=()=>call('workspace.deletionStatus',scope,{generation})
  await assert.rejects(call('workspace.deletionStatus',scope),{issue:{code:'selectTheArchiveToDelete',args:[]}})
  assert.deepEqual(await query(),{status:'unchanged'})
  await call('workspace.restore',scope,{generation})
  const current=await call('workspace.archive',scope)
  assert.deepEqual(await query(),{status:'changed'})
  await assert.rejects(call('workspace.delete',scope,{generation}),{issue:{code:'archiveStateChanged',args:[]}})
  assert.ok(existsSync(path))
  const payload={generation:current.generation}
  const check=()=>call('workspace.deletionStatus',scope,payload)
  store.sql.exec("CREATE TRIGGER pause_deletion BEFORE DELETE ON workspaces BEGIN SELECT RAISE(ABORT,'write failure'); END")
  await assert.rejects(call('workspace.delete',scope,payload),/write failure/)
  assert.equal(existsSync(path),false)
  const before=store.events(0)
  assert.equal((await call('archive.state',scope)).deleting,true)
  assert.deepEqual(await check(),{status:'pending',step:'disk-done'})
  await assert.rejects(call('workspace.restore',scope,payload),{issue:{code:'deletionInProgress',args:[]}})
  await assert.rejects(call('cleanup.confirm',scope,{confirmed:true}),{issue:{code:'deletionInProgress',args:[]}})
  assert.deepEqual(store.events(0),before)
  store.sql.exec('DROP TRIGGER pause_deletion')
  await assert.rejects(call('workspace.delete',scope,payload),{issue:{code:'deletionInProgress',args:[]}})
  assert.deepEqual(await check(),{status:'pending',step:'disk-done'})
  const {CleanupScheduler}=await import('../src/lifecycle/scheduler')
  const scheduler=new CleanupScheduler(store)
  try{
    for(let i=0;i<50&&(await check()).status==='pending';i++)await new Promise(resolve=>setTimeout(resolve,10))
    assert.deepEqual(await check(),{status:'deleted'})
    assert.deepEqual(await query(),{status:'changed'})
    assert.equal(store.events(0).filter(e=>e.kind==='workspace.deleted').length,1)
  }finally{scheduler.suspend(true)}
})

test('Exclusão · expiração bloqueada por outro repositório permite restaurar a atividade intacta',async t=>{
  const {store,scope,path,call}=await fixture(t)
  const {generation}=await call('workspace.archive',scope)
  const nested=join(path,'independente','.git')
  mkdirSync(nested,{recursive:true})
  store.sql.prepare('UPDATE archived_workspaces SET expires_at=0 WHERE workspace_id=?').run(scope.workspaceId!)
  const {CleanupScheduler}=await import('../src/lifecycle/scheduler')
  const scheduler=new CleanupScheduler(store)
  try{
    for(let i=0;i<50&&!(await call('archive.state',scope)).deletionFailed;i++)await new Promise(resolve=>setTimeout(resolve,10))
    assert.deepEqual(await call('workspace.deletionStatus',scope,{generation}),{status:'unchanged',failed:true})
    await call('workspace.restore',scope,{generation})
    assert.equal(existsSync(nested),true)
    assert.equal((await call('archive.state',scope)).archived,false)
  }finally{scheduler.suspend(true)}
})

test('Terminais · recusa do recibo devolve a lista vazia e encerra o processo iniciado',async t=>{
  const {call,scope,store}=await fixture(t)
  store.sql.exec("CREATE TEMP TRIGGER fail_terminal_create BEFORE INSERT ON operations BEGIN SELECT RAISE(ABORT,'receipt failure'); END")
  const operationId=randomUUID()
  await assert.rejects(call('terminal.create',scope,{},operationId),/receipt failure/)
  store.sql.exec('DROP TRIGGER fail_terminal_create')
  await packWait(()=>liveTerminalCount(store)===0)
  assert.deepEqual(await call('terminal.list',scope),{terminals:[]})
  assert.deepEqual(await call('tabs.created',scope,{action:'terminal.create',operationId,payload:{}}),{status:'missing'})
  const item=await call('terminal.create',scope,{},operationId)
  assert.equal(item.name,'1')
  assert.equal(liveTerminalCount(store),1)
})

test('Terminais · verificar a saída respeita a atividade e não fecha outro processo',async t=>{
  const {store,call,scope}=await fixture(t)
  const other=(await call('workspace.create',env,{title:'Outra',selection:[]})).target as Target
  const {id}=await call('terminal.create',scope)
  const second=await call('terminal.create',scope)
  const status=()=>call('terminal.status',scope,{id})
  assert.deepEqual(await status(),{status:'running'})
  await assert.rejects(call('terminal.status',other,{id}),{issue:{code:'terminalUnavailableForThisTarget',args:[]}})
  await assert.rejects(call('terminal.status',scope,{}),{issue:{code:'invalidTerminal',args:[]}})
  await call('terminal.close',scope,{id})
  assert.ok(['closing','ended'].includes(String((await status()).status)))
  await packWait(()=>liveTerminalCount(store)===1)
  assert.deepEqual(await status(),{status:'ended'})
  assert.deepEqual(await status(),{status:'ended'})
  assert.deepEqual(await call('terminal.status',scope,{id:second.id}),{status:'running'})
  assert.deepEqual((await call('terminal.list',scope)).terminals,[second])
})

test('Terminal aberto · consulta a abertura original e confirma entrada sem registrar texto no perfil',async t=>{
  const {scope,call,store}=await fixture(t)
  const request={action:'terminal.open',operationId:randomUUID(),payload:{}}
  const item=await call('terminal.open',scope)
  assert.deepEqual(await call(request.action,scope,request.payload,request.operationId),item)
  assert.deepEqual(await call('tabs.created',scope,request),{status:'created',result:item})
  const id=item.id,operationId=randomUUID()
  const query=()=>call('terminal.status',scope,{id,operationId})
  assert.deepEqual(await query(),{status:'running',reviewPending:false})
  await call('terminal.write',scope,{id,input:'x'},operationId)
  await call('terminal.write',scope,{id,input:'x'},operationId)
  assert.deepEqual(await query(),{status:'running',reviewPending:false,accepted:true})
  await assert.rejects(call('terminal.write',scope,{id,input:'y'},operationId),{issue:{code:'operationKeyAlreadyUsedForADifferentRequest',args:[]}})
  assert.equal(store.sql.prepare('SELECT 1 FROM operations WHERE id=?').get(operationId),undefined)
  assert.equal(liveTerminalCount(store),1)
  for(let i=0;i<512;i++)await call('terminal.write',scope,{id,input:''})
  for(let i=0;i<3;i++)assert.deepEqual(await query(),{status:'running',reviewPending:false})
  assert.equal(liveTerminalCount(store),1)
})

test('Terminal aberto · a confirmação da revisão não reenvia a linha ao processo',async t=>{
  const {scope,call,store}=await fixture(t)
  const {id}=await call('terminal.create',scope,{command:'revisar',intent:'review'})
  const operationId=randomUUID()
  const query=()=>call('terminal.status',scope,{id,operationId})
  assert.deepEqual(await query(),{status:'running',reviewPending:true})
  const submit=()=>call('terminal.submitReview',scope,{id,input:':'},operationId)
  assert.deepEqual(await submit(),{accepted:true})
  assert.deepEqual(await submit(),{accepted:true})
  for(let i=0;i<513;i++)await call('terminal.write',scope,{id,input:''})
  await assert.rejects(call('terminal.write',scope,{id,input:':'},operationId),{issue:{code:'operationKeyAlreadyUsedForADifferentRequest',args:[]}})
  assert.deepEqual(await query(),{status:'running',reviewPending:false,accepted:true})
  assert.equal((await call('terminal.read',scope,{id})).review,undefined)
  assert.equal(store.sql.prepare('SELECT 1 FROM operations WHERE id=?').get(operationId),undefined)
  await assert.rejects(call('terminal.submitReview',scope,{id,input:':'}),{issue:{code:'revisionUnavailable',args:[]}})
})

test('Terminal aberto · cursor e dimensão inválidos não interrompem a leitura atual',async t=>{
  const {scope,call,store}=await fixture(t)
  const {id}=await call('terminal.create',scope)
  await assert.rejects(call('terminal.read',scope,{id,after:-1}),{issue:{code:'invalidCursor',args:[]}})
  await assert.rejects(call('terminal.resize',scope,{id,cols:0,rows:20}),{issue:{code:'invalidDimension',args:[]}})
  await assert.rejects(call('terminal.write',scope,{id,input:1}),{issue:{code:'invalidTerminalInput',args:[]}})
  await call('terminal.resize',scope,{id,cols:80,rows:20})
  const {end}=await call('terminal.read',scope,{id})
  const reader=randomUUID()
  const next=call('terminal.read',scope,{id,after:end,wait:true,reader})
  await call('terminal.cancelRead',scope,{id,reader})
  assert.ok(Number((await next).end)>=Number(end))
  assert.equal(liveTerminalCount(store),1)
  assert.deepEqual(await call('terminal.status',scope,{id}),{status:'running'})
})

test('chat.connectionStatus confirma reconexão única sem enviar mensagens',async t=>{
  const {call,store,first,sent,open}=await fixture(t)
  const status=()=>call('chat.connectionStatus',first,{provider:'claude',operationId:randomUUID()})
  assert.deepEqual(await status(),{status:'disconnected'})
  await assert.rejects(call('chat.reconnect',first,{provider:'codex'}))
  await assert.rejects(call('chat.connectionStatus',{...first,conversationId:randomUUID()}))
  assert.equal(open.mock.callCount(),0)
  const reconnect=()=>call('chat.reconnect',first,{provider:'claude'})
  const attempts=[reconnect(),reconnect()]
  assert.deepEqual(await status(),{status:'pending'})
  assert.deepEqual(await Promise.all(attempts),[{connected:true},{connected:true}])
  assert.deepEqual(await status(),{status:'connected'})
  assert.equal(store.events(0).filter(e=>e.kind==='provider.reconnected').length,1)
  assert.equal(open.mock.callCount(),1)
  assert.equal(sent.length,0)
})

test('chat.connectionStatus após recusa não reconecta ao consultar',async t=>{
  const {call,first,open}=await fixture(t,{offline:true})
  await assert.rejects(call('chat.reconnect',first))
  const before=open.mock.callCount()
  assert.deepEqual(await call('chat.connectionStatus',first),{status:'disconnected'})
  assert.equal(open.mock.callCount(),before)
})

test('chat.connectionStatus não deixa reconexão pendente quando a instalação falha',async t=>{
  const providers=fixtureProviders()
  const {store,first,call}=await fixture(t,{providers})
  providers.checkInstallation=async()=>{throw appError('providerUnavailable','claude')}
  await assert.rejects(call('chat.reconnect',first))
  assert.deepEqual(await call('chat.connectionStatus',first),{status:'disconnected'})
  assert.equal(store.events(0).filter(event=>event.kind==='provider.intervention').length,1)
})

test('Histórico de mensagens conserva a causa tipada e o primeiro resultado de cada turno',async t=>{
  const {chats,store,first}=await fixture(t)
  const session=chats.session(first)
  const app=await chats.connect(session)
  for(const rejection of ['quota','context','other'] as const){
    const turnId=randomUUID()
    const result={kind:'completed' as const,threadId:session.thread_id!,turnId,at:Date.now(),durationMs:50}
    chats['onEvent'](session,app,{...result,status:'failed',rejection,text:'SECRET'})
    chats['onEvent'](session,app,{...result,status:'completed'})
    const events=store.events(0).filter(e=>e.kind==='turn.completed'&&e.target.turnId===turnId)
    assert.equal(events.length,1)
    assert.equal(events[0].payload.status,'failed')
    assert.deepEqual(events[0].payload.issue,rejection==='other'?undefined:
      appError(rejection==='quota'?'turnQuotaExhausted':'turnContextExceeded').issue)
  }
})

test('Histórico de mensagens valida o destino do arquivo e consulta linguagens sem criar terminal',async t=>{
  const {call,path,first,store}=await fixture(t)
  writeFileSync(join(path,'local.txt'),'teste')
  const count=store.events(0).length
  await assert.rejects(call('files.resolveLink',{...first,conversationId:randomUUID()},{href:'local.txt'}))
  await assert.rejects(call('files.resolveLink',first,{href:'%GG'}),e=>e instanceof ApplicationError&&e.issue.code==='invalidPath')
  assert.equal((await call('files.resolveLink',first,{href:'local.txt#L1'})).path,'local.txt')
  assert.ok(Array.isArray((await call('terminal.languages',env)).languages))
  assert.equal(store.events(0).length,count)
})

test('Bloco de código confirma escrita pelo recibo sem abrir outro terminal',async t=>{
  const {first,call,store}=await fixture(t)
  for(const intent of ['review','execute']){
    const operationId=randomUUID()
    const payload={command:'echo Mirai',intent}
    const request={operationId,action:'terminal.create',payload}
    const verify=()=>call('tabs.created',first,request)
    assert.deepEqual(await verify(),{status:'missing'})
    const create=()=>call(request.action,first,payload,operationId)
    const result=await create()
    const count=store.events(0).length
    assert.deepEqual(await create(),result)
    assert.deepEqual(await verify(),{status:'created',result})
    const query=()=>call('terminal.status',first,{id:result.id,operationId})
    assert.deepEqual(await query(),intent==='review'?{status:'running',reviewPending:true}:
      {status:'running',reviewPending:false,accepted:true})
    assert.deepEqual(await query(),await query())
    assert.equal(store.events(0).length,count)
    await assert.rejects(call('tabs.created',first,{...request,payload:{...payload,command:'echo other'}}))
    await call('terminal.close',first,{id:result.id})
    assert.deepEqual(await verify(),{status:'closed'})
  }
})

test('Bloco de código rejeita conversa substituída ou intenção inválida antes de iniciar processo',async t=>{
  const {first,call,store}=await fixture(t)
  const payload={command:'echo Mirai',intent:'execute'}
  await assert.rejects(call('terminal.create',{...first,conversationId:randomUUID()},payload))
  await assert.rejects(call('terminal.create',first,{...payload,intent:['execute']}))
  assert.equal(liveTerminalCount(store),0)
})

test('Detalhe da ferramenta confere a conversa quando o mesmo identificador reaparece',async t=>{
  const {first,store,chats,call}=await fixture(t)
  const {legacyConversation}=await import('./fixtures/legacy-conversation')
  const itemId=randomUUID()
  const read=(target:Target)=>call('chat.output',target,{itemId,inspectOutput:true})
  const add=(target:Target,output:string)=>chats.recordItem(chats.session(target),command('provider.event',target),
    {kind:'tool',itemId,name:'Read',state:'completed',input:{},at:Date.now(),truncated:true,output:output.slice(0,3)},output)
  add(first,'anterior')
  const next=legacyConversation(store,first,'/clear','texto')
  await assert.rejects(read(next))
  const count=store.events(0).length
  assert.deepEqual(await read(first),{itemId,conversationId:first.conversationId,cut:false,output:'anterior'})
  assert.equal(store.events(0).length,count)
  add(next,'x'.repeat(2**20+1))
  await assert.rejects(read(first))
  const {cut,output}=await read(next)
  assert.equal(cut,true)
  assert.equal(String(output).length,2**20)
  add(next,'x'.repeat(2**20-1)+'🌱')
  assert.equal((await read(next)).output,'x'.repeat(2**20-1))
  await assert.rejects(read({...next,workspaceId:randomUUID()}))
})

test('Detalhe da ferramenta distingue arquivo novo de versão anterior indisponível',async t=>{
  const {first,tool,path}=await fixture(t)
  const save=async()=>JSON.parse(await tool(first,'mirai_file',{operation:'write',path:'tool.txt',content:'texto'}))
  assert.equal((await save()).replaced,undefined)
  const replaced=await save()
  assert.equal(replaced.replaced,true)
  assert.equal(replaced.previousUnavailable,undefined)
  writeFileSync(join(path,'tool.txt'),Buffer.from([0,255]))
  assert.equal((await save()).previousUnavailable,true)
  assert.equal(readFileSync(join(path,'tool.txt'),'utf8'),'texto')
})

test('Subagentes preservam a falha diante de progresso atrasado e aceitam o resumo final',async()=>{
  const {createTranslator}=await import('../src/providers/translate')
  const translator=createTranslator('.')
  const base={type:'system' as const,session_id:'one',task_id:'job',tool_use_id:'tool'}
  const start={...base,subtype:'task_started',description:'Review'}
  assert.equal(translator.message(start).length,1)
  translator.message({...base,subtype:'task_updated',patch:{status:'failed'}})
  assert.deepEqual(translator.message(start),[])
  assert.deepEqual(translator.message({...base,subtype:'task_progress'}),[])
  assert.deepEqual(translator.message({...base,subtype:'task_updated',patch:{status:'running'}}),[])
  const [result]=translator.message({...base,subtype:'task_notification',status:'failed',summary:'partial'})
  assert.ok(result.kind==='task'&&result.task.state==='failed'&&result.task.summary==='partial')
  assert.equal(translator.message({...start,tool_use_id:'other'}).length,1)
  assert.deepEqual(translator.message({...base,subtype:'task_notification',status:'completed'}),[])
})

test('Subagentes com os mesmos IDs em sessões distintas são recuperados separadamente',async t=>{
  const {store,db,first,create}=await fixture(t)
  const other=await create()
  for(const target of [first,other]){
    const req=command('provider.event',{...target,turnId:'same'})
    store.append(req,'chat.task',{taskId:'same',toolUseId:'call',description:'Review',state:'running',startedAt:1,at:1})
    store.append(req,'chat.item',{kind:'tool',itemId:'call',name:'Agent',input:{},state:'running',at:1})
  }
  const reopened=new Store(db,'test'),restored=chatsFor(reopened,fixtureProviders())
  try{
    for(const target of [first,other]){
      const events=reopened.events(0).filter(e=>e.target.sessionId===target.sessionId)
      for(const kind of ['chat.task','chat.item'])
        assert.equal(events.findLast(e=>e.kind===kind)?.payload.state,'unfinished')
      assert.equal(events.some(e=>e.kind==='chat.message'),false)
    }
  }finally{await restored.close();reopened.close()}
})

test('Compositor consulta envio em trânsito, aceito e na fila sem reenviar nem divulgar o texto',async t=>{
  const {call,first,create,chats,sent,store}=await fixture(t)
  const id=randomUUID()
  const status=(operationId:string)=>call('chat.sendStatus',first,{operationId})
  assert.deepEqual(await status(id),{status:'missing'})
  const send=()=>call('chat.send',first,{text:'privado'},id)
  const one=send()
  assert.deepEqual(await status(id),{status:'pending'})
  await one
  assert.deepEqual(await status(id),{status:'accepted'})
  await send()
  assert.equal(sent.length,1)
  const other=await create()
  assert.deepEqual(await call('chat.sendStatus',other,{operationId:id}),{status:'unknown'})
  await assert.rejects(call('chat.sendStatus',{...first,conversationId:randomUUID()},{operationId:id}))
  const app=await chats.connect(chats.session(first))
  Object.defineProperty(app,'running',{configurable:true,value:true})
  const queuedId=randomUUID()
  await call('chat.send',first,{text:'na fila'},queuedId)
  const count=store.events(0).length
  assert.deepEqual(await status(queuedId),{status:'queued'})
  assert.equal(store.events(0).length,count)
  const row=store.sql.prepare('SELECT id FROM chat_queue WHERE operation=?').get(queuedId)
  await call('chat.queue.remove',first,{id:row?.id})
  assert.deepEqual(await status(queuedId),{status:'changed'})
  assert.equal(sent.length,1)
})

test('Compositor protege turno seguinte na parada e confere conclusão sem nova interrupção',async t=>{
  const {call,first,chats,store}=await fixture(t)
  const app=await chats.connect(chats.session(first))
  Object.defineProperty(app,'running',{configurable:true,value:true})
  const turnId=randomUUID(),operationId=randomUUID()
  const request=command('provider.event',{...first,turnId})
  const status=()=>call('chat.stopStatus',first,{operationId,expectedTurnId:turnId})
  const stop=()=>call('chat.stop',first,{expectedTurnId:turnId},operationId)
  let attempts=0
  app.interrupt=async()=>{attempts++;if(attempts===1)throw Error('offline')}
  store.append(request,'turn.started',{at:1})
  const failed=stop()
  assert.deepEqual(await status(),{status:'pending'})
  await assert.rejects(failed,/offline/)
  assert.deepEqual(await status(),{status:'running'})
  await stop()
  store.append(request,'turn.completed',{status:'interrupted',at:2})
  assert.deepEqual(await status(),{status:'stopped'})
  store.append(command('provider.event',{...first,turnId:randomUUID()}),'turn.started',{at:3})
  assert.deepEqual(await status(),{status:'changed'})
  await stop()
  await assert.rejects(call('chat.stop',first,{expectedTurnId:turnId}))
  assert.equal(attempts,2)
})

const attachmentSample={name:'sample.gif',mediaType:'image/gif',data:'R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw=='}

test('Anexos de mensagens ficam restritos à conversa original e recusam conteúdo alterado',async t=>{
  const {store,first,call,create}=await fixture(t)
  const {legacyConversation}=await import('./fixtures/legacy-conversation')
  const payload={text:'foto',images:[attachmentSample]}
  const operationId=randomUUID()
  await call('chat.send',first,payload,operationId)
  await call('chat.send',first,payload,operationId)
  const row=store.sql.prepare('SELECT id FROM chat_attachments').all()
  assert.equal(row.length,1)
  const id=String(row[0].id)
  const read=(target:Target)=>call('chat.attachment',target,{id,inspectAttachment:true})
  assert.deepEqual(await read(first),{...attachmentSample,id,conversationId:first.conversationId})
  await assert.rejects(read(await create()))
  const next=legacyConversation(store,first,'/new','texto')
  await assert.rejects(read(next))
  assert.deepEqual(await read(first),{...attachmentSample,id,conversationId:first.conversationId})
  const path=join(store.dir,'attachments',id)
  writeFileSync(path,'invalid')
  await assert.rejects(read(first),{issue:{code:'invalidImages',args:[]}})
  rmSync(path)
  await assert.rejects(read(first),{issue:{code:'imageNotFound',args:[]}})
})

test('Anexos de mensagens são removidos quando o recibo falha antes do envio',async t=>{
  const {store,call,first,sent}=await fixture(t)
  assert.throws(()=>readImages([{...attachmentSample,data:attachmentSample.data+'!'}]))
  assert.throws(()=>readImages([{...attachmentSample,mediaType:'image/png'}]))
  store.sql.exec("CREATE TEMP TRIGGER fail_attach BEFORE INSERT ON operations BEGIN SELECT RAISE(ABORT,'receipt failure'); END")
  await assert.rejects(call('chat.send',first,{text:'foto',images:[attachmentSample,attachmentSample]}),/receipt failure/)
  assert.deepEqual(readdirSync(join(store.dir,'attachments')),[])
  assert.equal(store.sql.prepare('SELECT id FROM chat_attachments').all().length,0)
  assert.equal(sent.length,0)
})

test('Anexos de mensagens ausentes não removem a mensagem da fila',async t=>{
  const {store,call,first,chats,sent}=await fixture(t)
  const app=await chats.connect(chats.session(first))
  Object.defineProperty(app,'running',{configurable:true,value:true})
  await call('chat.send',first,{text:'foto',images:[attachmentSample]})
  const attachmentId=String(store.sql.prepare('SELECT id FROM chat_attachments').get()?.id)
  const {id}=store.sql.prepare('SELECT id FROM chat_queue').get()!
  assert.equal((await call('chat.attachment',first,{id:attachmentId,inspectAttachment:true})).data,attachmentSample.data)
  rmSync(join(store.dir,'attachments',attachmentId))
  Object.defineProperty(app,'running',{configurable:true,value:false})
  await assert.rejects(call('chat.queue.sendNow',first,{id}),{issue:{code:'imageNotFound',args:[]}})
  await assert.rejects(chats['drain'](first),{issue:{code:'imageNotFound',args:[]}})
  assert.equal(store.events(0).filter(e=>e.kind==='queue.updated').at(-1)?.payload.cause,'imageNotFound')
  assert.equal(store.sql.prepare('SELECT paused FROM chat_queue WHERE id=?').get(id)?.paused,1)
  assert.equal(sent.length,0)
})

test('Sugestões de comandos recusam outro agente antes de abrir uma conexão',async t=>{
  const {first,call,open,sent}=await fixture(t)
  await assert.rejects(call('chat.commands',first,{provider:'codex',connect:true,refresh:true}),
    {issue:{code:'agentNativeCommandContextChanged',args:[]}})
  assert.equal(open.mock.callCount(),0)
  const offline=await call('chat.commands',first,{provider:'claude',connect:false})
  assert.equal(offline.status,'loading')
  assert.equal(open.mock.callCount(),0)
  const result=await call('chat.commands',first,{provider:'claude',connect:true})
  assert.equal(result.status,'empty')
  assert.equal(sent.length,0)
})

test('Fila confere o recibo exato e protege a versão antes de editar, remover e enviar',async t=>{
  const {store,call,first,create,sent}=await fixture(t)
  const other=await create()
  enqueue(store,command('chat.send',first),'privado',false)
  const {id}=queued(store,first)[0]
  const operationId=randomUUID()
  const original={id,expectedText:'privado'}
  const edit={...original,text:'alterado'}
  const status={action:'chat.queue.edit',operationId,...edit}
  assert.deepEqual(await call('chat.queue.status',first,status),{status:'waiting'})
  await call(status.action,first,edit,operationId)
  const count=store.events(0).length
  assert.deepEqual(await call('chat.queue.status',first,status),{status:'applied'})
  assert.deepEqual(await call('chat.queue.status',other,status),{status:'unknown'})
  assert.deepEqual(await call('chat.queue.status',first,{...status,text:'outro'}),{status:'unknown'})
  for(const action of ['chat.queue.edit','chat.queue.remove','chat.queue.sendNow']){
    await assert.rejects(call(action,first,edit),{issue:{code:'thisMessageIsNoLongerQueued',args:[]}})
    assert.deepEqual(await call('chat.queue.status',first,{action,operationId:randomUUID(),...original}),{status:'changed'})
  }
  assert.equal(store.events(0).length,count)
  assert.equal(queued(store,first)[0].text,'alterado')
  assert.equal(sent.length,0)
  const remove={id,expectedText:'alterado'}
  const key=randomUUID()
  await call('chat.queue.remove',first,remove,key)
  assert.deepEqual(await call('chat.queue.status',first,{action:'chat.queue.remove',operationId:key,...remove}),{status:'applied'})
  assert.deepEqual(await call('chat.queue.status',first,{...status,operationId:randomUUID()}),{status:'gone'})
})

test('Fila recusa retomada com seleção alterada e confirma o recibo após retomada',async t=>{
  const {store,call,first,chats}=await fixture(t)
  const app=await chats.connect(chats.session(first))
  Object.defineProperty(app,'running',{configurable:true,value:true})
  for(const text of ['A','B'])enqueue(store,command('chat.send',first),text,false)
  store.sql.prepare('UPDATE chat_queue SET paused=1 WHERE session=?').run(first.sessionId!)
  const expectedIds=queued(store,first).map(item=>item.id)
  const action='chat.queue.resume',operationId=randomUUID()
  await assert.rejects(call(action,first,{expectedIds:[...expectedIds].reverse()}),{issue:{code:'thisMessageIsNoLongerQueued',args:[]}})
  assert.ok(queued(store,first).every(item=>item.paused))
  const status={action,operationId,expectedIds}
  assert.deepEqual(await call('chat.queue.status',first,status),{status:'waiting'})
  await call(action,first,{expectedIds},operationId)
  assert.deepEqual(await call('chat.queue.status',first,status),{status:'applied'})
  assert.ok(queued(store,first).every(item=>!item.paused))
})

test('Acesso da sessão distingue modo pendente, cancelamento e alteração concorrente',async t=>{
  const {first,call,chats,store}=await fixture(t,{accessMode:'ask-for-approval'})
  const app=await chats.connect(chats.session(first))
  Object.defineProperty(app,'running',{configurable:true,value:true})
  const payload={accessMode:'full-access',expectedMode:'ask-for-approval',expectedNextMode:null}
  const key=randomUUID()
  const status=(operationId:string)=>call('session.accessStatus',first,{operationId,...payload})
  assert.equal((await status(key)).status,'unchanged')
  const result=await call('session.setAccessMode',first,payload,key)
  assert.deepEqual(result,{accessMode:'ask-for-approval',nextAccessMode:'full-access'})
  const count=store.events(0).length
  assert.deepEqual(await status(key),{status:'applied',...result,connected:true,hasProviderSession:!!chats.session(first).thread_id})
  assert.equal((await status(randomUUID())).status,'changed')
  await assert.rejects(call('session.setAccessMode',first,payload),{issue:{code:'deliveryStateChanged',args:[]}})
  assert.equal(store.events(0).length,count)
  await call('session.setAccessMode',first,{...payload,accessMode:'ask-for-approval',expectedNextMode:'full-access'})
  assert.equal((await status(key)).status,'changed')
  assert.equal(chats.session(first).next_access_mode,null)
  await call('session.setAccessMode',first,payload,key)
  assert.equal(chats.session(first).next_access_mode,null)
})

test('Acesso da sessão confirma gravação local e desconexão se o provedor recusa aplicar',async t=>{
  const {first,call,chats,create}=await fixture(t,{accessMode:'full-access'})
  const app=await chats.connect(chats.session(first))
  Object.defineProperty(app,'reopenOnAccessChange',{value:false})
  app.setAccess=async()=>{throw Error('SECRET')}
  const operationId=randomUUID()
  const payload={accessMode:'ask-for-approval',expectedMode:'full-access',expectedNextMode:null}
  await assert.rejects(call('session.setAccessMode',first,payload,operationId),/SECRET/)
  const read={operationId,...payload}
  assert.deepEqual(await call('session.accessStatus',first,read),{status:'applied',connected:false,
    hasProviderSession:!!chats.session(first).thread_id,accessMode:'ask-for-approval',nextAccessMode:null})
  assert.equal((await call('session.accessStatus',await create(),read)).status,'unknown')
  assert.equal((await call('session.accessStatus',first,{...read,accessMode:'full-access'})).status,'unknown')
  await assert.rejects(call('session.accessStatus',{...first,conversationId:randomUUID()},read))
})

test('Seletor preserva favoritos inválidos até confirmar uma cópia e detecta falha de gravação',()=>{
  const storage=favoriteStorage()
  const key='mirai.modelFavorites'
  const model={provider:'codex' as const,value:'one',displayName:'One',description:''}
  storage.setItem(key,'{')
  assert.equal(saveModelFavorite(storage,model),'invalidResponse')
  assert.equal(resetFavorites({...storage,setItem:()=>{}},'{'),'deliveryStateChanged')
  assert.equal(storage.getItem(key),'{')
  const backups:string[]=[]
  assert.equal(resetFavorites({...storage,setItem:(k,v)=>{if(k!==key)backups.push(v);storage.setItem(k,v)}},'{'),undefined)
  assert.deepEqual(backups,['{'])
  assert.equal(storage.getItem(key),'[]')
  assert.equal(saveModelFavorite({...storage,setItem:()=>{}},model),'deliveryStateChanged')
  assert.equal(saveModelFavorite(storage,model,'{'),'deliveryStateChanged')
  assert.equal(readModelFavorites(storage).size,0)
})

test('Seletor exige recibo e configuração atual para confirmar sem repetir',async t=>{
  t.mock.method(Claude.prototype,'models',async()=>[{value:'one',displayName:'One',description:''}])
  const {first,call,store,create}=await fixture(t)
  const payload={provider:'claude',model:'one',expected:{provider:'claude',model:'default',effort:null}}
  const operationId=randomUUID()
  const read={operationId,...payload}
  const status=(data:Data)=>call('chat.configurationStatus',first,data)
  assert.deepEqual(await status(read),{status:'unchanged'})
  await call('chat.configure',first,payload,operationId)
  const before=store.events(0).length
  assert.deepEqual(await status(read),{status:'applied'})
  assert.deepEqual(await status({...read,operationId:randomUUID()}),{status:'changed'})
  assert.deepEqual(await status({...read,model:'other'}),{status:'unknown'})
  await assert.rejects(call('chat.configure',first,payload),{issue:{code:'deliveryStateChanged',args:[]}})
  assert.equal(store.events(0).length,before)
  assert.deepEqual(await call('chat.configurationStatus',await create(),read),{status:'unknown'})
})

test('Seletor desconecta configuração parcial se o recibo falhar',async t=>{
  t.mock.method(Claude.prototype,'models',async()=>[{value:'one',displayName:'One',description:''}])
  const update=t.mock.method(Claude.prototype,'setModel',async()=>{})
  const {first,call,store,chats}=await fixture(t)
  await chats.connect(chats.session(first))
  const operationId=randomUUID()
  const payload={provider:'claude',model:'one',expected:{provider:'claude',model:'default',effort:null}}
  store.sql.exec("CREATE TEMP TRIGGER fail_choice BEFORE INSERT ON operations BEGIN SELECT RAISE(ABORT,'receipt failure'); END")
  await assert.rejects(call('chat.configure',first,payload,operationId),/receipt failure/)
  assert.equal(update.mock.callCount(),1)
  assert.equal(chats.connectedProvider(first.sessionId!),undefined)
  assert.deepEqual(await call('chat.configurationStatus',first,{operationId,...payload}),{status:'unchanged'})
})

test('Troca consulta a prévia sem conteúdo e cancelar impede nova entrega',async t=>{
  const f=await configuredTransfer(t)
  const {id}=f.prepared
  const status=()=>f.call('handoff.status',f.first,{id})
  const other=await f.create()
  const count=f.store.events(0).length
  assert.deepEqual(await status(),{id,state:'ready',resume:false,source:'claude',configuration:{provider:'codex',model:'depth',effort:'high'}})
  assert.deepEqual(await f.call('handoff.status',other,{id}),{id,state:'missing'})
  assert.equal(f.store.events(0).length,count)
  await f.call('handoff.cancel',f.first,{id})
  assert.deepEqual(await status(),{id,state:'cancelled',resume:false})
  assert.equal((await f.confirm()).state,'cancelled')
  assert.equal(f.inputs.length,0)
})

test('Troca informa preparo pendente e filtra texto de falha do resumo',async t=>{
  const f=await configuredTransfer(t)
  const {id}=f.prepared
  const status=()=>f.call('handoff.status',f.first,{id})
  let release!:()=>void,start!:()=>void
  const resume=new Promise<void>(resolve=>{release=resolve})
  const ready=new Promise<void>(resolve=>{start=resolve})
  f.summary.mock.mockImplementationOnce(async()=>{start();await resume;throw Error('SECRET /private-folder')})
  const result=f.confirm('summary')
  await ready
  try{assert.deepEqual(await status(),{id,state:'pending',resume:false})}finally{release()}
  assert.doesNotMatch(JSON.stringify(await result),/SECRET/)
  assert.deepEqual(await status(),{id,state:'rejected',phase:'summary',reason:'other',resume:false})
  assert.doesNotMatch(JSON.stringify(f.store.events(0)),/SECRET/)
  assert.equal(f.inputs.length,0)
})

test('Troca exige prova antes de promover o destino mesmo ao perder a resposta',async t=>{
  const f=await configuredTransfer(t,'disconnect')
  const {id}=f.prepared
  const status=()=>f.call('handoff.status',f.first,{id})
  await f.confirm()
  await assert.rejects(f.call('handoff.cancel',f.first,{id}),{issue:{code:'handoffAlreadySent',args:[]}})
  assert.deepEqual(await status(),{id,state:'uncertain',phase:'delivery',resume:false})
  f.receiveReceipt('   ')
  assert.equal((await f.call('handoff.check',f.first,{id})).state,'uncertain')
  f.receiveReceipt('turn-transfer-confirmed')
  assert.equal((await status()).state,'uncertain')
  assert.equal((await f.call('handoff.check',f.first,{id})).state,'delivered')
  assert.deepEqual(await status(),{id,state:'delivered',resume:false})
  assert.equal(f.inputs.length,1)
})

test('Aprovação confirma somente a resposta exata sem divulgar motivos nem repetir a decisão',async t=>{
  const {store,chats,call,first,create}=await fixture(t,{accessMode:'ask-for-approval'})
  const other=await create()
  const answer=chats.requests.authorize(first,{kind:'approval',tool:'Write',input:{content:'SECRET'}})
  const requestId=approvalCard(store,first)
  const payload={requestId,decision:'deny',message:'SECRET'}
  const operationId=randomUUID()
  const status=(id:string)=>call('chat.responseStatus',first,{...payload,operationId:id})
  assert.deepEqual(await status(operationId),{status:'pending'})
  await assert.rejects(call('chat.respond',first,{requestId,decision:['allow']}),{issue:{code:'invalidDecision',args:[]}})
  await call('chat.respond',first,payload,operationId)
  assert.deepEqual(await answer,{decision:'deny',message:'SECRET'})
  const count=store.events(0).length
  assert.deepEqual(await status(operationId),{status:'applied',state:'denied'})
  assert.deepEqual(await status(randomUUID()),{status:'changed',state:'denied'})
  assert.deepEqual(await call('chat.responseStatus',first,{...payload,operationId,message:'outro'}),{status:'unknown'})
  assert.deepEqual(await call('chat.responseStatus',other,{...payload,operationId}),{status:'missing'})
  await call('chat.respond',first,payload,operationId)
  await assert.rejects(call('chat.respond',first,{requestId,decision:'allow'}),{issue:{code:'thisRequestWasAlreadyAnswered',args:[]}})
  assert.equal(store.events(0).length,count)
})

test('Aprovação expirada não autoriza nem passa para o próximo cartão',async t=>{
  const {store,chats,call,first}=await fixture(t,{accessMode:'ask-for-approval'})
  const controller=new AbortController()
  const ask={kind:'approval' as const,tool:'Write',input:{}}
  const expired=chats.requests.authorize(first,{...ask,signal:controller.signal})
  const requestId=approvalCard(store,first)
  const next=chats.requests.authorize(first,ask)
  const nextId=approvalCard(store,first)
  controller.abort()
  assert.equal((await expired).decision,'expired')
  const read={operationId:randomUUID(),requestId,decision:'allowSession'}
  assert.deepEqual(await call('chat.responseStatus',first,read),{status:'expired'})
  await assert.rejects(call('chat.respond',first,{requestId,decision:'allowSession'}),{issue:{code:'thisRequestWasAlreadyAnswered',args:[]}})
  assert.equal(store.sql.prepare('SELECT COUNT(*) AS total FROM session_tool_grants').get()?.total,0)
  assert.deepEqual(await call('chat.responseStatus',first,{...read,requestId:nextId}),{status:'pending'})
  await call('chat.respond',first,{requestId:nextId,decision:'allow'})
  assert.equal((await next).decision,'allow')
})

test('Aprovação não mantém concessão se o recibo falhar',async t=>{
  const {store,chats,call,first}=await fixture(t,{accessMode:'ask-for-approval'})
  const wait=chats.requests.authorize(first,{kind:'approval',tool:'Write',input:{}})
  const requestId=approvalCard(store,first)
  const payload={requestId,decision:'allowSession'}
  const operationId=randomUUID()
  store.sql.exec("CREATE TEMP TRIGGER fail_approval BEFORE INSERT ON operations BEGIN SELECT RAISE(ABORT,'receipt failure'); END")
  await assert.rejects(call('chat.respond',first,payload,operationId),/receipt failure/)
  assert.deepEqual(await call('chat.responseStatus',first,{operationId,...payload}),{status:'pending'})
  assert.equal(store.sql.prepare('SELECT COUNT(*) AS total FROM session_tool_grants').get()?.total,0)
  assert.equal(approvalCard(store,first),requestId)
  store.sql.exec('DROP TRIGGER fail_approval')
  await call('chat.respond',first,{requestId,decision:'deny'})
  assert.equal((await wait).decision,'deny')
})

test('Perguntas validam campos sem consumir o cartão e preservam nomes especiais e escolhas',async t=>{
  const {first,store,call,chats}=await fixture(t)
  const questions=['__proto__','constructor','opcional'].map((question,i)=>({question,options:[],multiSelect:i===1,required:i!==2}))
  const pending=chats.requests.authorize(first,{kind:'question',tool:'AskUserQuestion',questions,input:{}})
  const requestId=approvalCard(store,first)
  const answers={['__proto__']:['SECRET'],constructor:['A','B'],opcional:[]}
  const write=(data:Data)=>call('chat.respond',first,{requestId,answers:data})
  for(const invalid of [{...answers,constructor:[{}]},{...answers,['__proto__']:['A','B']},{...answers,unknown:'EXTRA'}]){
    await assert.rejects(write(invalid),{issue:{code:'invalidAnswer',args:[]}})
    assert.equal(approvalCard(store,first),requestId)
  }
  await assert.rejects(write({constructor:['A']}),{issue:{code:'answerAllQuestions',args:[]}})
  const operationId=randomUUID()
  const status=(id:string)=>call('chat.responseStatus',first,{requestId,answers,operationId:id})
  assert.deepEqual(await status(operationId),{status:'pending'})
  await call('chat.respond',first,{requestId,answers},operationId)
  const answer=await pending
  assert.deepEqual({...answer.answers},{['__proto__']:'SECRET',constructor:'A, B'})
  assert.deepEqual({...answer.selections},{['__proto__']:['SECRET'],constructor:['A','B']})
  const count=store.events(0).length
  assert.deepEqual(await status(operationId),{status:'applied',state:'answered'})
  assert.deepEqual(await status(randomUUID()),{status:'changed',state:'answered'})
  assert.deepEqual(await call('chat.responseStatus',first,{operationId,requestId,answers:{}}),{status:'unknown'})
  assert.equal(store.events(0).length,count)
})

test('Perguntas expiradas não aceitam texto tardio nem reutilizam a decisão anterior',async t=>{
  const {first,store,call,chats}=await fixture(t)
  const controller=new AbortController()
  const pending=chats.requests.authorize(first,{kind:'question',tool:'AskUserQuestion',input:{},signal:controller.signal,
    questions:[{question:'Escolha',options:[],multiSelect:false}]})
  const requestId=approvalCard(store,first)
  controller.abort()
  assert.equal((await pending).decision,'expired')
  const payload={requestId,answers:{Escolha:'SECRET'}}
  await assert.rejects(call('chat.respond',first,payload),{issue:{code:'thisRequestWasAlreadyAnswered',args:[]}})
  assert.deepEqual(await call('chat.responseStatus',first,{operationId:randomUUID(),...payload}),{status:'expired'})
  assert.doesNotMatch(JSON.stringify(store.events(0)),/SECRET/)
})

test('Revisão de comando · texto vazio ou de controle não abre um processo nem consome a revisão',async t=>{
 const {scope,call,store}=await fixture(t)
 const invalid=['','  \n','\x00',':\x1b[2J',':\x7f',':\x9b']
 for(const command of invalid)await assert.rejects(call('terminal.create',scope,{command,intent:'review'}),{issue:{code:'invalidTerminalAction',args:[]}})
 assert.equal(liveTerminalCount(store),0)
 const {id}=await call('terminal.create',scope,{command:':',intent:'review'})
 for(const input of invalid){
  const operationId=randomUUID()
  await assert.rejects(call('terminal.submitReview',scope,{id,input},operationId),{issue:{code:'invalidTerminalInput',args:[]}})
  assert.deepEqual(await call('terminal.status',scope,{id,operationId}),{status:'running',reviewPending:true})
 }
 assert.deepEqual(await call('terminal.submitReview',scope,{id,input:':\t\r\n:'}),{accepted:true})
})

import { appearance } from '../appearance.mjs'
import assert from 'node:assert/strict'
import { readFile, rm as removeFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import test from 'node:test'
import { desktop, newTab, waitFor } from '../harness.mjs'
import { activeSessionFixture, activityEntry, activityResume, activityResumeDialog, activityWithSessions, clickAgentControl, clickCenter, message, openFixtureActivity, packActivityPage, packCommand, readTabs, resumeFromActivity, selectDefaultControl, sessionLink, sidebarTerminal, terminalLink, visibleTranscript, waitPaneSelections, withStore } from './shared.mjs'

const activityButton=title=>activityEntry(title)+' .nav-activity-link'
async function waitActivityExpansion(page,title,expanded){
  await waitFor(page,(selector,expanded)=>document.querySelector(selector)?.getAttribute('aria-expanded')===String(expanded),activityButton(title),expanded)
}

test('Abas do explorador acompanham a largura e preservam o foco ao reabrir',async t=>{
  const page=await desktop(t)
  await page.resize([1600,840])
  await waitFor(page,()=>document.querySelector('.explorer-resizer') && document.querySelector('.workspace-tab[data-selected=true]'))
  const state=()=>page.eval(()=>{
    const tab=document.querySelector('.explorer-tab[aria-selected=true]')
    const center=document.querySelector('.workspace-tab[data-selected=true]')
    const rect=el=>el.getBoundingClientRect()
    return {
      labels:[...document.querySelectorAll('.explorer-tab-label')].filter(el=>el.getClientRects().length).map(el=>el.textContent),
      aligned:rect(tab).top===rect(center).top && rect(tab).bottom===rect(center).bottom,
      attached:rect(tab).bottom===rect(document.querySelector('.explorer-scroll')).top,
      curved:['::before','::after'].every(side=>getComputedStyle(tab,side).backgroundImage.startsWith('radial-gradient(')),
      fixed:document.querySelectorAll('.explorer-tabs button').length===3 && !document.querySelector('.explorer-tabs .tab-close'),
    }
  })
  const expected={aligned:true,attached:true,curved:true,fixed:true}
  assert.deepEqual(await state(),{...expected,labels:['Arquivos']})
  await clickCenter(page,'.explorer-tab[title="Arquivos"]')
  await page.chord('Mod+F')
  await waitFor(page,()=>document.activeElement.matches('.explorer-search input'))
  await page.key('Escape')
  await waitFor(page,()=>!document.querySelector('.explorer-search') && document.activeElement.matches('.tree-head-toggle'))
  for(const [key,width,labels] of [['Home','560',['Arquivos','Alterações','Verificações']],['End','240',['Arquivos']]]){
    await page.eval(()=>document.querySelector('.explorer-resizer').focus())
    await page.chord(key)
    await waitFor(page,w=>document.querySelector('.explorer-resizer').ariaValueNow===w,width)
    assert.deepEqual(await state(),{...expected,labels})
  }
  await clickCenter(page,'.explorer-tab[title="Alterações"]')
  await waitFor(page,()=>document.querySelector('.explorer-tab[title="Alterações"][aria-selected=true]'))
  assert.deepEqual(await state(),{...expected,labels:['Alterações']})
  await page.chord('ArrowRight')
  const active='.explorer-tab[title="Verificações"][aria-selected=true]:focus'
  await waitFor(page,s=>document.querySelector(s),active)
  assert.deepEqual(await state(),{...expected,labels:['Verificações']})
  await clickCenter(page,'.window-titlebar [data-explorer-toggle]')
  await waitFor(page,()=>document.querySelector('[data-explorer-toggle][aria-expanded=false]'))
  await clickCenter(page,'[data-explorer-toggle]')
  await waitFor(page,s=>document.querySelector(s),active)
  const [x,y]=await page.eval(()=>{
    const box=document.querySelector('.explorer-tab[title="Arquivos"]').getBoundingClientRect()
    return [box.left+box.width/2,box.top+box.height/2]
  })
  await page.clickAt(x,y,1,'right')
  await waitFor(page,()=>document.querySelector('.context-menu:popover-open [role=menuitem]:focus'))
  await page.key('Enter')
  await waitFor(page,()=>document.activeElement.matches('.explorer-search input'))
  assert.ok(await page.eval(()=>document.querySelector('.explorer-tab[aria-selected=true]').title==='Arquivos'))
})

test('As linhas selecionadas de atividade, sessão e terminal mantêm o destaque ao passar o mouse',async t=>{
  const page=await desktop(t)
  const paint=selector=>page.eval(selector=>{
    const button=document.querySelector(selector)
    const style=getComputedStyle(button)
    return [style.color,style.backgroundColor,getComputedStyle(button.parentElement).backgroundColor]
  },selector)
  async function hover(selector){
    const [x,y]=await page.eval(selector=>{
      const rect=document.querySelector(selector).getBoundingClientRect()
      return [rect.x+rect.width/2,rect.y+rect.height/2]
    },selector)
    await page.moveAt(x,y)
    await waitFor(page,s=>document.querySelector(s).matches(':hover'),selector)
    await page.eval(s=>Promise.all(document.querySelector(s).getAnimations().map(a=>a.finished)).then(()=>true),selector)
  }
  async function check(link){
    const current=link+'[aria-current=page]'
    await waitFor(page,s=>document.querySelector(s),current)
    const before=await paint(current)
    await hover(current)
    assert.deepEqual(await paint(current),before)
    await page.moveAt(1,1)
  }
  await check('.nav-activity-link')
  await check(sessionLink)
  await sidebarTerminal(page)
  await check(terminalLink)
  const inactive=await paint(sessionLink)
  await hover(sessionLink)
  assert.notDeepEqual(await paint(sessionLink),inactive)
})

test('NAV-10 exibir a atividade no topo preserva a ordem manual ao trocar e reabrir',async t=>{
  const page=await desktop(t)
  const position='[data-preference="activityPosition"]'
  const entries=()=>page.eval(()=>[...document.querySelectorAll('.nav-activity-title')].map(el=>el.textContent))
  const saved=()=>page.eval(()=>localStorage.getItem('mirai.activityOrder.v1'))
  const showActivities=()=>page.eval(()=>document.querySelector('.activity-rail button[title^="Atividades"]').click())
  for(const title of ['Pesquisa','Revisão']){
    await packCommand(page,'workspace.create',{environmentId:page.scope.environmentId},{title,selection:[],accessMode:'full-access'})
  }
  await waitFor(page,()=>document.querySelectorAll('.nav-activity-title').length===3)
  const [a,b,c]=await entries()
  await openFixtureActivity(page,b)
  const original=await saved()
  await appearance(page)
  await waitFor(page,s=>document.querySelector(s)?.value==='list',position)
  await selectDefaultControl(page,position,'top')
  await showActivities()
  await waitFor(page,()=>document.querySelector('.nav-other-activities'))
  assert.deepEqual(await entries(),[b,a,c])
  assert.equal(await saved(),original)
  assert.equal(await page.eval(()=>document.querySelector('.nav-activity-link').draggable),false)
  await clickCenter(page,'[data-nav-add]')
  await waitFor(page,()=>document.querySelector('#activity-title'))
  assert.deepEqual(await entries(),[b,a,c])
  assert.equal(await page.eval(()=>document.querySelector('.nav-activity[data-current] .nav-activity-title')?.textContent),b)
  await clickCenter(page,activityButton(b))
  await waitFor(page,()=>document.querySelector('.composer-field textarea'))
  await page.eval(s=>document.querySelector(s).focus(),activityButton(c))
  await page.chord('Alt+ArrowUp')
  await waitFor(page,title=>document.querySelectorAll('.nav-activity-title')[1]?.textContent===title,c)
  const reordered=await saved()
  assert.notEqual(reordered,original)
  await openFixtureActivity(page,a)
  assert.deepEqual(await entries(),[a,c,b])
  assert.equal(await saved(),reordered)
  await page.restart()
  await waitFor(page,()=>document.querySelector('.nav-other-activities'))
  assert.deepEqual(await entries(),[a,c,b])
  await appearance(page)
  await selectDefaultControl(page,position,'list')
  await showActivities()
  await waitFor(page,()=>document.querySelectorAll('.nav-activity-title').length===3)
  assert.deepEqual(await entries(),[c,b,a])
  assert.equal(await saved(),reordered)
  assert.equal(await page.eval(()=>document.querySelectorAll('.nav-activity-link[draggable=true]').length),3)
})

test('Trocar de atividade após rolar um grupo longo mantém o título visível',async t=>{
  const page=await activityWithSessions(t,8)
  await page.resize([1280,480])
  for(let i=1;i<=18;i++){
    await packCommand(page,'workspace.create',{environmentId:page.scope.environmentId},{title:'Atividade '+i,selection:[],accessMode:'full-access'})
  }
  await waitFor(page,()=>document.querySelectorAll('.nav-activity-link').length===19)
  const title=await page.eval(()=>{
    const next=document.querySelector('.nav-activity:not([data-current]) .nav-activity-link')
    next.closest('nav').scrollTop=230
    return next.querySelector('.nav-activity-title').textContent
  })
  await clickCenter(page,activityButton(title))
  await waitActivityExpansion(page,title,true)
  await waitPaneSelections(page,'Sessão 1')
  assert.ok(await page.eval(()=>{
    const row=document.querySelector('.nav-activity[data-current] .nav-activity-row')
    const nav=row.closest('nav')
    return row.getBoundingClientRect().top>=nav.querySelector('.nav-heading').getBoundingClientRect().bottom-1 &&
      row.getBoundingClientRect().bottom<=nav.getBoundingClientRect().bottom
  }))
})

test('NAV-01 recolhe pela linha da atividade preservando a aba e a barra direita',async t=>{
  const page=await desktop(t)
  await page.resize([1280,840])
  const {path}=await packCommand(page,'files.list',page.scope)
  await writeFile(join(path,'aba-preservada.txt'),'Arquivo visível ao recolher a atividade.')
  await waitFor(page,()=>[...document.querySelectorAll('.tree-name')].some(node=>node.textContent==='aba-preservada.txt'))
  await clickAgentControl(page,'.tree-name','aba-preservada.txt')
  await waitPaneSelections(page,'aba-preservada.txt')
  await clickCenter(page,'.explorer-tab[title="Verificações"]')
  const rightTab='.explorer-tabs [aria-selected=true]'
  await waitFor(page,s=>document.querySelector(s)?.title==='Verificações',rightTab)
  const tabs=await readTabs(page)
  await waitActivityExpansion(page,'Desktop test',true)
  const button=activityButton('Desktop test')
  const openFolder=await page.eval(s=>document.querySelector(s+' .icon path').getAttribute('d'),button)
  assert.equal(await page.eval(s=>document.querySelector(s).parentElement.querySelectorAll(':scope > button').length,button),1)
  assert.equal(await page.eval(s=>{
    const link=document.querySelector(s)
    return getComputedStyle(link.parentElement).backgroundColor!=='rgba(0, 0, 0, 0)' &&
      getComputedStyle(link).backgroundColor==='rgba(0, 0, 0, 0)'
  },button),true)
  await clickCenter(page,button)
  await waitActivityExpansion(page,'Desktop test',false)
  assert.notEqual(await page.eval(s=>document.querySelector(s+' .icon path').getAttribute('d'),button),openFolder)
  assert.equal(await page.eval(s=>!!document.querySelector(s+' .nav-sessions'),activityEntry('Desktop test')),false)
  assert.equal(await page.eval(s=>document.querySelector(s)?.title,rightTab),'Verificações')
  assert.deepEqual(await readTabs(page),tabs)
  await waitPaneSelections(page,'aba-preservada.txt')
  await clickCenter(page,button)
  await waitFor(page,s=>document.querySelector(s+' .nav-sessions .nav-session'),activityEntry('Desktop test'))
  await waitPaneSelections(page,'aba-preservada.txt')
})

test('T21 expande uma atividade por vez com mouse e teclado',async t=>{
  const page=await desktop(t,'scripted',{secondaryAgents:'scripted'})
  await page.resize([1280,840])
  const {tabs:[first]}=await readTabs(page)
  const {tabs:[second]}=await packCommand(page,'tabs.read',page.secondary.scope)
  await packCommand(page,'session.rename',first.target,{title:'Sessão local'})
  await packCommand(page,'session.rename',second.target,{title:'Sessão remota'})
  await openFixtureActivity(page,'Desktop test')
  await waitActivityExpansion(page,'Desktop test',true)
  await waitActivityExpansion(page,'Outro ambiente',false)
  await waitPaneSelections(page,'Sessão local')
  const inactiveRow=activityEntry('Outro ambiente')+' .nav-activity-row'
  const [x,y]=await page.eval(s=>{
    const row=document.querySelector(s)
    const icon=row.querySelector('[data-activity-manage]').getBoundingClientRect()
    return [icon.x+icon.width/2,icon.y+icon.height/2]
  },inactiveRow)
  await page.moveAt(x,y)
  await waitFor(page,s=>getComputedStyle(document.querySelector(s)).backgroundColor!=='rgba(0, 0, 0, 0)',inactiveRow)
  await openFixtureActivity(page,'Outro ambiente')
  await waitActivityExpansion(page,'Desktop test',false)
  await waitActivityExpansion(page,'Outro ambiente',true)
  await waitPaneSelections(page,'Sessão remota')
  const before=await packCommand(page,'tabs.read',page.secondary.scope)
  await page.eval(s=>document.querySelector(s).focus(),activityButton('Outro ambiente'))
  await page.chord('ArrowLeft')
  await waitActivityExpansion(page,'Desktop test',false)
  await waitActivityExpansion(page,'Outro ambiente',false)
  await waitPaneSelections(page,'Sessão remota')
  assert.deepEqual(await packCommand(page,'tabs.read',page.secondary.scope),before)
  await page.eval(s=>document.querySelector(s).focus(),activityButton('Desktop test'))
  await page.chord('ArrowRight')
  await waitActivityExpansion(page,'Desktop test',true)
  await waitActivityExpansion(page,'Outro ambiente',false)
  await waitPaneSelections(page,'Sessão local')
  await openFixtureActivity(page,'Outro ambiente')
  await waitActivityExpansion(page,'Desktop test',false)
  await waitActivityExpansion(page,'Outro ambiente',true)
  assert.deepEqual(await packCommand(page,'tabs.read',page.secondary.scope),before)
  await waitPaneSelections(page,'Sessão remota')
})

const nestedTasks=title=>`.nav-sessions > .nav-item-section > div:has(> .session-row .nav-session[title="${title}"]) .nav-subagents`
const nestedToggle=title=>nestedTasks(title)+' .nav-subagents-toggle'
const endSessionButton=title=>`.session-row:has(.nav-session[title="${title}"]) [data-end-session]`

async function setNestedTask(page,target,taskId,state,description=taskId){
  await withStore(page,store=>{
    store.append({target,operationId:crypto.randomUUID()},'chat.task',
      {taskId,toolUseId:taskId,description,state,at:2,startedAt:1,...state==='completed'&&{endedAt:2}})
  })
}

test('NAV-02 expande e recolhe só os subagentes da sessão',async t=>{
  const page=await activityWithSessions(t,2)
  await page.resize([1280,840])
  const {tabs:[first,second]}=await readTabs(page)
  await setNestedTask(page,first.target,'audit','completed','Revisar registros')
  await setNestedTask(page,second.target,'check','completed','Verificar relatório')
  await waitFor(page,()=>document.querySelectorAll('.nav-subagents li').length===2)
  await clickCenter(page,nestedToggle('Sessão 1'))
  await waitFor(page,s=>document.querySelector(s)?.getAttribute('aria-expanded')==='false',nestedToggle('Sessão 1'))
  assert.equal(await page.eval(s=>document.querySelector(s+' ul').hidden,nestedTasks('Sessão 1')),true)
  assert.equal(await page.eval(s=>document.querySelector(s+' ul').hidden,nestedTasks('Sessão 2')),false)
  await page.chord('ArrowRight')
  await waitFor(page,s=>document.querySelector(s)?.getAttribute('aria-expanded')==='true',nestedToggle('Sessão 1'))
  await waitPaneSelections(page,'Sessão 2')
})

test('NAV-03 sinaliza subagente ativo no grupo recolhido',async t=>{
  const page=await activityWithSessions(t,1)
  await page.resize([1280,840])
  const {tabs:[session]}=await readTabs(page)
  await setNestedTask(page,session.target,'active','running','Processar fila')
  await waitFor(page,s=>document.querySelector(s),nestedToggle('Sessão 1'))
  await clickCenter(page,nestedToggle('Sessão 1'))
  const badge=nestedTasks('Sessão 1')+' .nav-subagent-running'
  assert.equal(await page.eval(s=>document.querySelector(s+' .sr-only')?.textContent,badge),'1 subagente rodando')
  await clickCenter(page,activityButton('Desktop test'))
  const activityBadge=activityEntry('Desktop test')+' .nav-activity-running'
  await waitFor(page,s=>document.querySelector(s+' .sr-only')?.textContent==='1 subagente rodando',activityBadge)
  await setNestedTask(page,session.target,'active','completed','Processar fila')
  await waitFor(page,s=>!document.querySelector(s),activityBadge)
  await clickCenter(page,activityButton('Desktop test'))
  await waitFor(page,s=>document.querySelector(s)?.getAttribute('aria-expanded')==='false',nestedToggle('Sessão 1'))
  assert.equal(await page.eval(s=>!!document.querySelector(s),badge),false)
})

test('NAV-04 encerra e retira sessão com subagentes',async t=>{
  const page=await activityWithSessions(t,2)
  await page.resize([1280,840])
  const {tabs:[first,second]}=await readTabs(page)
  await setNestedTask(page,first.target,'finished','completed','Subagente encerrado')
  await setNestedTask(page,second.target,'other','completed','Subagente vizinho')
  await waitFor(page,()=>document.querySelectorAll('.nav-subagents li').length===2)
  await clickCenter(page,endSessionButton('Sessão 1'))
  await waitFor(page,()=>!document.querySelector('.nav-session[title="Sessão 1"]')&&!document.querySelector('.nav-ended-session')&&
    ![...document.querySelectorAll('.nav-subagents li')].some(row=>row.textContent.includes('Subagente encerrado')))
  assert.ok(await page.eval(s=>document.querySelector(s)?.textContent.includes('Subagente vizinho'),nestedTasks('Sessão 2')))
})

test('NAV-08 mostra bloqueio de encerramento na árvore',async t=>{
  const page=await activityWithSessions(t,1)
  await page.resize([1280,840])
  const {tabs:[session]}=await readTabs(page)
  await setNestedTask(page,session.target,'hold','running','Subagente em execução')
  await waitFor(page,s=>document.querySelector(s+' li.running'),nestedTasks('Sessão 1'))
  await clickCenter(page,endSessionButton('Sessão 1'))
  await waitFor(page,()=>document.querySelector('.session-end-issue[role=alert]')?.textContent.match(/tarefa|subagente/i))
  assert.ok(await page.eval(s=>document.querySelector(s)?.textContent.includes('Subagente em execução'),nestedTasks('Sessão 1')))
  await waitPaneSelections(page,'Sessão 1')
  await setNestedTask(page,session.target,'hold','completed','Subagente em execução')
  await clickCenter(page,endSessionButton('Sessão 1'))
  await waitFor(page,()=>!document.querySelector('.nav-session[title="Sessão 1"]')&&!document.querySelector('.nav-subagents'))
})

test('NAV-05 retoma com todas as abas fechadas',async t=>{
  const page=await activityWithSessions(t,1)
  await page.resize([1280,840])
  const {tabs:[original]}=await readTabs(page)
  await clickCenter(page,endSessionButton('Sessão 1'))
  await waitPaneSelections(page)
  assert.deepEqual((await readTabs(page)).tabs,[])
  assert.equal(await page.eval(()=>document.querySelectorAll('.nav-sessions .session-row').length),0)
  await waitFor(page,s=>document.querySelector(s)?.title==='Sessões encerradas' && getComputedStyle(document.querySelector(s)).opacity==='1',activityResume('Desktop test'))
  await resumeFromActivity(page,'Desktop test')
  assert.equal(await page.eval(s=>document.querySelector(s+' .picker-items button span')?.textContent,activityResumeDialog),'Sessão 1')
  await clickCenter(page,activityResumeDialog+' .picker-items button')
  await waitPaneSelections(page,'Sessão 1')
  assert.deepEqual((await readTabs(page)).tabs,[original])
})

test('NAV-06 lista encerradas da atividade de origem',async t=>{
  const page=await desktop(t,'scripted',{secondaryAgents:'scripted'})
  await page.resize([1280,840])
  await openFixtureActivity(page,'Desktop test')
  const {tabs:[active]}=await readTabs(page)
  await packCommand(page,'session.rename',active.target,{title:'Aberta nesta atividade'})
  const closedTitles=['Encerrada alfa','Encerrada beta']
  for(const title of closedTitles){
    const {target}=await packCommand(page,'session.create',page.scope)
    await packCommand(page,'session.rename',target,{title})
    await packCommand(page,'session.end',target)
  }
  const {target:localActivity}=await packCommand(page,'workspace.create',{environmentId:page.scope.environmentId},
    {title:'Outra atividade local',selection:[],accessMode:'full-access'})
  assert.equal(localActivity.environmentId,page.scope.environmentId)
  assert.notEqual(localActivity.workspaceId,page.scope.workspaceId)
  const {tabs:[local]}=await packCommand(page,'tabs.read',localActivity)
  await packCommand(page,'session.rename',local.target,{title:'Encerrada em outra atividade local'})
  await packCommand(page,'session.end',local.target)
  const {tabs:[other]}=await packCommand(page,'tabs.read',page.secondary.scope)
  await packCommand(page,'session.rename',other.target,{title:'Encerrada em outro ambiente'})
  await packCommand(page,'session.end',other.target)
  const inactiveButton=activityResume('Outra atividade local')
  await waitFor(page,s=>document.querySelector(s)?.getAttribute('aria-label')==='Sessões encerradas em Outra atividade local',inactiveButton)
  const [x,y]=await page.eval(s=>{
    const bounds=document.querySelector(s).getBoundingClientRect()
    return [bounds.x+bounds.width/2,bounds.y+bounds.height/2]
  },inactiveButton)
  await page.moveAt(x,0)
  await waitFor(page,s=>getComputedStyle(document.querySelector(s)).opacity==='0',inactiveButton)
  await page.moveAt(x,y)
  await waitFor(page,s=>getComputedStyle(document.querySelector(s)).opacity==='1',inactiveButton)
  for(const [activity,expected] of [
    ['Desktop test',closedTitles],
    ['Outra atividade local',['Encerrada em outra atividade local']],
    ['Outro ambiente',['Encerrada em outro ambiente']],
  ]){
    await resumeFromActivity(page,activity)
    const choices=await page.eval(s=>[...document.querySelectorAll(s+' .picker-items button span')]
      .map(el=>el.textContent).sort(),activityResumeDialog)
    assert.deepEqual(choices,expected,activity)
    await page.key('Escape')
    await waitFor(page,s=>!document.querySelector(s+'[open]'),activityResumeDialog)
  }
})

test('NAV-07 reabre conversa e histórico dos subagentes',async t=>{
  const page=await activityWithSessions(t,1)
  await page.resize([1280,840])
  const {tabs:[original]}=await readTabs(page)
  await message(page,'AUTOR conversa original')
  await visibleTranscript(page,['AUTOR conversa original','Resposta de conversa original'])
  await setNestedTask(page,original.target,'detail','completed','Subagente do histórico')
  await withStore(page,store=>store.append({target:original.target,operationId:crypto.randomUUID()},'chat.item',
    {kind:'text',itemId:'task-reply',parentId:'detail',text:'Trecho produzido pelo subagente',streaming:false,at:2}))
  await waitFor(page,s=>document.querySelector(s+' li'),nestedTasks('Sessão 1'))
  await clickCenter(page,endSessionButton('Sessão 1'))
  await waitPaneSelections(page)
  await resumeFromActivity(page,'Desktop test')
  await clickCenter(page,activityResumeDialog+' .picker-items button')
  await waitPaneSelections(page,'Sessão 1')
  await visibleTranscript(page,['AUTOR conversa original','Resposta de conversa original'])
  assert.deepEqual((await readTabs(page)).tabs,[original])
  await clickCenter(page,nestedTasks('Sessão 1')+' li button')
  await waitPaneSelections(page,'Subagente do histórico')
  await waitFor(page,()=>document.querySelector('.workspace-pane-content')?.textContent.includes('Trecho produzido pelo subagente'))
})

test('NAV-09 mantém diálogo e permite retomar após falha',async t=>{
  const page=await activityWithSessions(t,1)
  await page.resize([1280,840])
  const {tabs:[original]}=await readTabs(page)
  await packCommand(page,'session.end',original.target)
  await waitPaneSelections(page)
  await writeFile(join(page.dir,'session-resume-failure'),'')
  await resumeFromActivity(page,'Desktop test')
  await clickCenter(page,activityResumeDialog+' .picker-items button')
  await waitFor(page,s=>document.querySelector(s+'[open] [role=alert]')?.textContent.includes('Retomada interrompida no ensaio'),activityResumeDialog)
  assert.deepEqual((await readTabs(page)).tabs,[])
  await removeFile(join(page.dir,'session-resume-failure'))
  await clickCenter(page,activityResumeDialog+' .picker-items button')
  await waitPaneSelections(page,'Sessão 1')
  assert.equal(await page.eval(s=>!!document.querySelector(s+'[open]'),activityResumeDialog),false)
  assert.deepEqual((await readTabs(page)).tabs,[original])
})

async function legacyHistoryPage(t){
  const {page,origin}=await packActivityPage(t)
  const {legacyConversation}=await import('../../../service/test/fixtures/legacy-conversation.ts')
  const target=await withStore(page,store=>{
    const first=legacyConversation(store,origin,'/new','Histórico guardado pelo antigo new')
    return legacyConversation(store,first,'/clear','Histórico guardado pelo antigo clear')
  })
  await page.restartService()
  await waitFor(page,()=>document.querySelector('.previous-conversations summary'))
  await clickCenter(page,'.previous-conversations summary')
  return {page,target}
}

test('HIST-06 abre histórico legado de new e clear',async t=>{
  const {page,target}=await legacyHistoryPage(t)
  assert.deepEqual(await page.eval(()=>[...document.querySelectorAll('.previous-conversations .user-bubble')].map(el=>el.textContent)),
    ['Histórico guardado pelo antigo new','Histórico guardado pelo antigo clear'])
  assert.equal(await page.eval(()=>document.querySelectorAll('.previous-conversations textarea,.previous-conversations .composer-send').length),0)
  assert.equal((await readTabs(page)).tabs[0].target.sessionId,target.sessionId)
})

test('T24 leitura na tela mantém a autorização do agente separada',async t=>{
  const {page,target}=await legacyHistoryPage(t)
  const permission=()=>withStore(page,store=>store.sql.prepare('SELECT conversation FROM history_consent WHERE conversation=?').get(target.conversationId))
  assert.equal(await permission(),undefined)
  await clickAgentControl(page,'.chat-notice button','Permitir leitura')
  await t.waitFor(async()=>assert.equal((await permission())?.conversation,target.conversationId))
  assert.equal(await page.eval(()=>document.querySelectorAll('.previous-conversations .user-bubble').length),2)
})

test('T25 encaminha nomes nativos e conserva controles da atividade',async t=>{
  const {page,origin}=await activeSessionFixture(t)
  const names=['new','clear','resume']
  await writeFile(join(page.dir,'native-commands-claude'),JSON.stringify(names.map(name=>({name,description:'Nativo '+name,argumentHint:''}))))
  await message(page,'AUTOR histórico antes dos comandos')
  await visibleTranscript(page,['AUTOR histórico antes dos comandos','Resposta de histórico antes dos comandos'])
  const before=await readTabs(page)
  for(const name of names){
    await clickCenter(page,'.composer-field textarea')
    await page.type('/'+name)
    await page.key('Escape')
    await page.key('Enter')
    await t.waitFor(async()=>{
      const log=await readFile(join(page.dir,'agent-transport.jsonl'),'utf8')
      assert.ok(log.trim().split('\n').map(row=>JSON.parse(row)).some(row=>row.action==='nativeCommand'&&row.text==='/'+name))
    })
  }
  assert.equal(await page.eval(s=>!!document.querySelector(s),activityResumeDialog),false)
  assert.deepEqual(await readTabs(page),before)
  await visibleTranscript(page,['AUTOR histórico antes dos comandos','Resposta de histórico antes dos comandos'])
  await newTab(page,'Nova sessão')
  await waitPaneSelections(page,'Sessão 2')
  await packCommand(page,'session.end',origin)
  await resumeFromActivity(page,'Desktop test')
  await waitFor(page,s=>document.querySelector(s+' .picker-items button span')?.textContent==='Sessão 1',activityResumeDialog)
})

import assert from 'node:assert/strict'
import { readFile, readdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import test from 'node:test'
import { newTab, waitFor } from '../harness.mjs'
import { activityMenuItems, activityName, assertSelectedName, clickCenter, clickTabLabel, composerFocus, createWithKey, focusedRename, languageSettings, message, modelDefaultsOnDisk, nameCard, nameOptions, nameRow, namingPage, noNameCard, offerNames, openActivityMenu, packActivityPage, packCommand, packOpenSession, readTabs, resizeView, resumePicker, selectEnglish, selectedTab, sessionCount, sessionLink, sidebarTerminal, splitByDrag, titleDecisions, titlePage, verifyTitle, waitPaneSelections, withStore } from './shared.mjs'

async function clickName(page,name){
  const point=await page.eval(name=>{
    const button=[...document.querySelectorAll('.title-suggestion button')].find(button=>button.textContent===name)
    if(!button)throw Error('Missing name control '+name)
    button.scrollIntoView({block:'nearest'})
    const r=button.getBoundingClientRect()
    return [r.x+r.width/2,r.y+r.height/2]
  },name)
  await page.clickAt(...point)
}

test('NAME-06 AC-01 card com três opções aparece após a conclusão acima do composer',async t=>{
  const {page,origin}=await packActivityPage(t,'naming')
  await modelDefaultsOnDisk(page,{'mirai.sessions.toolCalls':'expanded'})
  await waitFor(page,()=>JSON.parse(localStorage.getItem('mirai.sessionDefaults.v1')).toolCalls==='expanded')
  await message(page,'NAME hold')
  await waitFor(page,()=>document.querySelector('.history-scroll')?.textContent.includes('Resposta do agente'))
  assert.equal(await page.eval(()=>!!document.querySelector('.title-suggestion')),false)
  assert.equal(await page.eval(names=>names.some(name=>document.querySelector('.history-scroll').textContent.includes(name)),nameOptions),false)
  assert.equal((await nameRow(page,origin)).title_suggestion,null)
  assert.ok(await withStore(page,store=>store.events(0,2048).some(e=>e.kind==='chat.item'&&e.payload.name==='mcp__mirai__mirai_suggest_session_names'&&e.payload.state==='completed')))
  await writeFile(join(page.dir,'release-name-offer'),'')
  await nameCard(page)
  assert.deepEqual(await offerNames(page),nameOptions)
  assert.deepEqual(await page.eval(()=>{
    const card=document.querySelector('.title-suggestion'),composer=document.querySelector('.chat-composer'),history=document.querySelector('.history-scroll')
    return [card.matches('.request-card.question.pending'),!!card.closest('.pending-dock'),history.compareDocumentPosition(card)&Node.DOCUMENT_POSITION_FOLLOWING,
      card.getBoundingClientRect().bottom<=composer.getBoundingClientRect().top,
      [...card.querySelectorAll('.request-actions button')].map(button=>button.textContent)]
  }),[true,true,4,true,['Definir outro nome','Dispensar']])
  assert.deepEqual(JSON.parse((await nameRow(page,origin)).title_suggestion).names,nameOptions)
})

test('NAME-06 AC-02 clique em opção aplica nome exato de uma única vez em aba e lateral',async t=>{
  const {page,origin}=await namingPage(t,'NAME three')
  await clickName(page,nameOptions[1])
  await verifyTitle(page,nameOptions[1])
  await noNameCard(page)
  assert.deepEqual(await nameRow(page,origin),{title:nameOptions[1],title_is_default:0,title_suggestion:''})
  const decisions=await withStore(page,store=>store.events(0,2048).filter(event=>event.target.sessionId===origin.sessionId&&event.kind==='session.titleDecided'))
  assert.equal(decisions.length,1)
  assert.equal(decisions[0].payload.decision,'accept')
})

test('NAME-06 AC-03 definir outro nome abre campo e controles de salvar/cancelar',async t=>{
  const {page}=await namingPage(t,'NAME one')
  assert.deepEqual(await offerNames(page),[nameOptions[0]])
  await clickName(page,'Definir outro nome')
  assert.deepEqual(await page.eval(()=>{const input=document.querySelector('.title-suggestion input')
    return [input?.value,document.activeElement===input,[...document.querySelectorAll('.title-suggestion button')].map(b=>b.textContent)]}),
    [nameOptions[0],true,['Salvar','Cancelar']])
})

test('NAME-06 AC-04 Enter e Salvar persistem nome próprio e fecham a oferta',async t=>{
  const {page,origin}=await namingPage(t)
  await clickName(page,'Definir outro nome')
  await page.type('Minha pesquisa técnica')
  await page.key('Enter')
  await verifyTitle(page,'Minha pesquisa técnica')
  await noNameCard(page)
  assert.deepEqual(await nameRow(page,origin),{title:'Minha pesquisa técnica',title_is_default:0,title_suggestion:''})
  await newTab(page,'Nova sessão')
  await verifyTitle(page,'Sessão 2')
  await message(page,'NAME one')
  await nameCard(page)
  await clickName(page,'Definir outro nome')
  await page.type('Revisão própria')
  await clickName(page,'Salvar')
  await verifyTitle(page,'Revisão própria')
  await noNameCard(page)
})

test('NAME-06 AC-05 Escape e Cancelar retornam às mesmas opções sem renomear',async t=>{
  const {page,origin}=await namingPage(t)
  const before=await nameRow(page,origin)
  for (const control of ['Esc','Cancelar']){
    await clickName(page,'Definir outro nome')
    await page.type('Nome não confirmado')
    if(control==='Esc')await page.key('Escape')
    else await clickName(page,control)
    await waitFor(page,()=>document.activeElement.textContent==='Definir outro nome')
    assert.deepEqual(await offerNames(page),nameOptions)
    await verifyTitle(page,'Sessão 1')
    assert.deepEqual(await nameRow(page,origin),before)
  }
})

test('NAME-06 AC-06 dispensar fecha a oferta e mantém o título atual',async t=>{
  const {page,origin}=await namingPage(t,'NAME one')
  await clickName(page,'Dispensar')
  await noNameCard(page)
  await verifyTitle(page,'Sessão 1')
  assert.deepEqual(await nameRow(page,origin),{title:'Sessão 1',title_is_default:1,title_suggestion:''})
})

test('NAME-06 AC-07 pergunta e aprovação do agente têm prioridade sobre oferta válida',async t=>{
  const {page,origin}=await packActivityPage(t,'naming')
  await message(page,'NAME question')
  await waitFor(page,()=>document.querySelector('.pending-dock .request-card.question:not(.title-suggestion)'))
  await t.waitFor(async()=>assert.ok((await nameRow(page,origin)).title_suggestion))
  assert.equal(await page.eval(()=>!!document.querySelector('.title-suggestion')),false)
  await clickCenter(page,'.pending-dock .request-option')
  await nameCard(page)
  assert.deepEqual(await offerNames(page),[nameOptions[0]])
  await newTab(page,'Nova sessão')
  await verifyTitle(page,'Sessão 2')
  const second=(await readTabs(page)).tabs.find(tab=>tab.target.sessionId!==origin.sessionId).target
  await packCommand(page,'session.setAccessMode',second,{accessMode:'ask-for-approval'})
  await message(page,'NAME approval')
  await waitFor(page,()=>document.querySelector('.pending-dock .request-card.approval'))
  await t.waitFor(async()=>assert.ok((await nameRow(page,second)).title_suggestion))
  assert.equal(await page.eval(()=>!!document.querySelector('.title-suggestion')),false)
  await clickCenter(page,'.pending-dock .approval .request-actions .primary')
  await nameCard(page)
  assert.deepEqual(await offerNames(page),[nameOptions[0]])
})

test('NAME-06 AC-08 composer aceita composição e envio enquanto oferta está pendente',async t=>{
  const {page,origin}=await namingPage(t)
  await page.eval(()=>document.querySelector('.composer-field textarea').focus())
  await page.type('Continue com a investigação')
  assert.equal(await page.eval(()=>document.querySelector('.composer-field textarea').value),'Continue com a investigação')
  assert.deepEqual(await offerNames(page),nameOptions)
  await page.key('Enter')
  await waitFor(page,()=>[...document.querySelectorAll('.user-message:not([data-pending]) .user-bubble')].some(el=>el.textContent==='Continue com a investigação'))
  await noNameCard(page)
  await verifyTitle(page,'Sessão 1')
  assert.equal((await nameRow(page,origin)).title_suggestion,'')
})

test('NAME-06 AC-09 aceitar, salvar e dispensar devolvem foco ao composer',async t=>{
  const page=await titlePage(t)
  await titleDecisions(page,async(status)=>{
    await waitFor(page,status=>document.activeElement===document.querySelector('.composer-field textarea')&&
      [...document.querySelectorAll('.conversation-body [role=status]')].some(e=>e.textContent===status),status)
  })
})

test('NAME-06 AC-10 PT-BR e EN mantêm todos os controles navegáveis em janela mínima e painéis divididos',async t=>{
  const {page}=await namingPage(t)
  await resizeView(page,1280,840)
  await newTab(page,'Nova sessão')
  await verifyTitle(page,'Sessão 2')
  await splitByDrag(page)
  await waitPaneSelections(page,'Sessão 1','Sessão 2')
  await clickTabLabel(page,'Sessão 1')
  await nameCard(page)
  async function checkEditor({another,save,cancel,label}){
    await page.eval(another=>[...document.querySelectorAll('.title-suggestion button')].find(button=>button.textContent===another).focus(),another)
    await page.key('Enter')
    await waitFor(page,()=>document.activeElement.matches('.title-name-form input'))
    assert.equal(await page.eval(()=>document.activeElement.value),nameOptions[0])
    assert.equal(await page.eval(()=>document.activeElement.closest('label').textContent.trim()),label)
    const longName='Revisão de uma atividade com um nome manual longo '.repeat(3).trim()
    await page.type(longName)
    assert.equal(await page.eval(()=>document.activeElement.value),longName)
    const visible=()=>page.eval(()=>{
      const el=document.activeElement,r=el.getBoundingClientRect(),pane=el.closest('[role=tabpanel]').getBoundingClientRect(),dock=el.closest('.pending-dock').getBoundingClientRect()
      return r.width>0&&r.height>0&&r.left>=pane.left-1&&r.right<=pane.right+1&&r.top>=dock.top-1&&r.bottom<=dock.bottom+1&&r.top>=0&&r.bottom<=innerHeight+1
    })
    assert.equal(await visible(),true)
    for(const name of [save,cancel]){
      await page.chord('Tab');await waitFor(page,name=>document.activeElement.textContent===name,name)
      assert.equal(await visible(),true)
    }
    await page.key('Enter')
    await waitFor(page,another=>document.activeElement.textContent===another,another)
    assert.deepEqual(await offerNames(page),nameOptions)
  }
  for(const [width,height] of [[1280,840],[700,480]]){
    await resizeView(page,width,height)
    assert.deepEqual(await offerNames(page),nameOptions)
    const buttons=await page.eval(()=>[...document.querySelectorAll('.title-suggestion button')].map(b=>b.textContent))
    assert.deepEqual(buttons,[...nameOptions,'Definir outro nome','Dispensar'])
    await page.eval(()=>document.querySelector('.title-suggestion').closest('.conversation-body').querySelector('.composer-field textarea').focus())
    await page.chord('Escape')
    await page.chord('Shift+Tab')
    await waitFor(page,()=>document.activeElement.textContent==='Dispensar')
    for(const name of buttons.slice(0,-1).reverse()){
      await page.chord('Shift+Tab')
      await waitFor(page,name=>document.activeElement.textContent===name,name)
    }
    for(const name of buttons){
      await waitFor(page,name=>document.activeElement.textContent===name,name)
      assert.equal(await page.eval(()=>{
        const el=document.activeElement,box=el.getBoundingClientRect(),r=el.closest('[role=tabpanel]').getBoundingClientRect()
        return box.width>0&&box.left>=r.left&&box.right<=r.right+1&&box.top>=0&&box.bottom<=innerHeight+1
      }),true)
      await page.chord('Tab')
    }
    if(width===700)await checkEditor({another:'Definir outro nome',save:'Salvar',cancel:'Cancelar',label:'Nome da sessão'})
  }
  await resizeView(page,1440,840)
  await languageSettings(page)
  await selectEnglish(page)
  await page.eval(()=>document.querySelector('[aria-label="Activities"]').click())
  await waitFor(page,()=>document.querySelector('[aria-label="Rename your session"]'))
  for(const [width,height] of [[1280,840],[700,480]]){
    await resizeView(page,width,height)
    assert.deepEqual(await page.eval(()=>[...document.querySelectorAll('.title-suggestion button')].map(b=>b.textContent)),
      [...nameOptions,'Set another name','Dismiss'])
    await page.eval(()=>document.querySelector('.title-suggestion button').focus())
    for(const name of [...nameOptions,'Set another name','Dismiss']){
      await waitFor(page,name=>document.activeElement.textContent===name,name)
      assert.equal(await page.eval(()=>{
        const el=document.activeElement,r=el.getBoundingClientRect(),pane=el.closest('[role=tabpanel]').getBoundingClientRect()
        return r.width>0&&r.left>=pane.left&&r.right<=pane.right+1&&r.top>=0&&r.bottom<=innerHeight+1
      }),true)
      await page.chord('Tab')
    }
    if(width===700)await checkEditor({another:'Set another name',save:'Save',cancel:'Cancel',label:'Session name'})
  }
  await clickName(page,'Set another name')
  assert.equal(await page.eval(()=>document.activeElement.value),nameOptions[0])
  await page.key('Escape')
  assert.equal(await page.eval(()=>document.activeElement.textContent),'Set another name')
})

test('NAME-06 AC-11 conversa sem contexto, proposta inválida ou turno falho não mostra card nem banner',async t=>{
  const {page,origin}=await packActivityPage(t,'naming')
  const empty=()=>page.eval(()=>!document.querySelector('.title-suggestion,.session-title-heading'))
  assert.equal(await empty(),true)
  for(const [index,prompt] of ['NAME none','NAME invalid','NAME fail'].entries()){
    await message(page,prompt)
    await t.waitFor(async()=>assert.equal(await withStore(page,store=>store.events(0,2048).filter(e=>e.kind==='turn.completed').length),index+1))
    assert.equal(await empty(),true)
    assert.equal((await nameRow(page,origin)).title_suggestion,null)
  }
  await message(page,'NAME one')
  await nameCard(page)
  await clickName(page,'Dispensar')
  await noNameCard(page)
  assert.equal(await empty(),true)
  await newTab(page,'Nova sessão');await verifyTitle(page,'Sessão 2')
  const held=(await readTabs(page)).tabs.find(tab=>tab.kind==='session'&&tab.target.sessionId!==origin.sessionId).target
  await message(page,'NAME hold')
  await waitFor(page,()=>document.querySelector('.history-scroll')?.textContent.includes('Resposta do agente'))
  assert.equal(await empty(),true)
  assert.ok(await withStore(page,store=>store.events(0,2048).some(e=>e.target.sessionId===held.sessionId&&e.kind==='chat.item'&&e.payload.name==='mcp__mirai__mirai_suggest_session_names'&&e.payload.state==='completed')))
  assert.equal(await withStore(page,store=>store.events(0,2048).some(e=>e.target.sessionId===held.sessionId&&e.kind==='turn.completed')),false)
  assert.equal((await nameRow(page,held)).title_suggestion,null)
  await writeFile(join(page.dir,'release-name-offer'),'')
  await nameCard(page);await clickName(page,'Dispensar');await noNameCard(page)
  assert.equal(await empty(),true)
})

test('NAME-07 AC-04 trocar aba, reabrir janela e reiniciar serviço preserva as opções sem outro turno',async t=>{
  const {page,origin}=await namingPage(t)
  const before=await nameRow(page,origin)
  await newTab(page,'Nova sessão')
  await verifyTitle(page,'Sessão 2')
  await noNameCard(page)
  await clickTabLabel(page,'Sessão 1')
  await nameCard(page)
  assert.deepEqual(await offerNames(page),nameOptions)
  await page.restart()
  await nameCard(page)
  assert.deepEqual(await offerNames(page),nameOptions)
  await page.restartService()
  await nameCard(page)
  assert.deepEqual(await offerNames(page),nameOptions)
  assert.deepEqual(await nameRow(page,origin),before)
  assert.equal((await readFile(join(page.dir,'naming-proposals.jsonl'),'utf8')).trim().split('\n').length,1)
})

test('NAME-07 AC-06 sessões encerradas e atividades arquivadas ocultam oferta e restauram ao retomar',async t=>{
  const {page,origin}=await namingPage(t)
  const before=await nameRow(page,origin)
  await page.eval(()=>document.querySelector('.session-row:has([title="Sessão 1"]) [data-end-session]').click())
  await waitFor(page,()=>!document.querySelector('.nav-session[title="Sessão 1"]'))
  await noNameCard(page)
  assert.deepEqual(await nameRow(page,origin),before)
  await resumePicker(page,'Sessão 1')
  await page.eval(()=>[...document.querySelectorAll('dialog .picker-items button')].find(b=>b.textContent.includes('Sessão 1')).click())
  await nameCard(page)
  assert.deepEqual(await offerNames(page),nameOptions)
  const preview=await packCommand(page,'archive.preview',page.scope)
  const archived=await packCommand(page,'workspace.archive',page.scope,{days:15,token:preview.token})
  await page.eval(()=>document.querySelector('[aria-label="Arquivo"]').click())
  await waitFor(page,()=>document.querySelector('.nav-activity-link'))
  await page.eval(()=>{const link=document.querySelector('.nav-activity-link');if(link.getAttribute('aria-expanded')!=='true')link.click()})
  await waitFor(page,()=>document.querySelector('.nav-session[title="Sessão 1"]'))
  await page.eval(()=>document.querySelector('.nav-session[title="Sessão 1"]').click())
  await waitFor(page,()=>document.querySelector('.archived-mode'))
  await noNameCard(page)
  assert.deepEqual(await nameRow(page,origin),before)
  await packCommand(page,'workspace.restore',page.scope,{generation:archived.generation})
  await page.eval(()=>document.querySelector('[aria-label="Atividades"]').click())
  await packOpenSession(page,'Sessão 1')
  await nameCard(page)
  assert.deepEqual(await offerNames(page),nameOptions)
})

test('NAME-EDGE-03 NAME-CARD falha de persistência conserva card, erro e nome até nova tentativa',async t=>{
  const {page,origin}=await namingPage(t)
  const before=await nameRow(page,origin)
  await withStore(page,store=>store.sql.exec(`CREATE TRIGGER fail_naming BEFORE INSERT ON events WHEN NEW.kind='session.titleDecided'
    BEGIN SELECT RAISE(ABORT,'Falha de gravação no ensaio'); END`))
  try{
    await clickName(page,nameOptions[1])
    await waitFor(page,()=>document.querySelector('.title-suggestion [role=alert]')?.textContent.includes('Falha de gravação no ensaio'))
    assert.deepEqual(await nameRow(page,origin),before)
    assert.deepEqual(await offerNames(page),nameOptions)
    await verifyTitle(page,'Sessão 1')
  }finally{await withStore(page,store=>store.sql.exec('DROP TRIGGER fail_naming'))}
  await clickName(page,nameOptions[1])
  await verifyTitle(page,nameOptions[1])
  await noNameCard(page)
})

test('NAME-EDGE-03 dispensa falha sem consumir oferta e permite nova tentativa',async t=>{
  const {page,origin}=await namingPage(t),before=await nameRow(page,origin)
  await withStore(page,store=>store.sql.exec(`CREATE TRIGGER fail_dismiss BEFORE INSERT ON events WHEN NEW.kind='session.titleDecided'
    BEGIN SELECT RAISE(ABORT,'Falha ao dispensar sugestão'); END`))
  try{
    await clickName(page,'Dispensar')
    await waitFor(page,()=>document.querySelector('.title-suggestion [role=alert]')?.textContent.includes('Falha ao dispensar sugestão'))
    assert.deepEqual(await nameRow(page,origin),before)
    assert.deepEqual(await offerNames(page),nameOptions)
    await verifyTitle(page,'Sessão 1')
  }finally{await withStore(page,store=>store.sql.exec('DROP TRIGGER fail_dismiss'))}
  await clickName(page,'Dispensar');await noNameCard(page);await verifyTitle(page,'Sessão 1')
  assert.deepEqual(await nameRow(page,origin),{title:'Sessão 1',title_is_default:1,title_suggestion:''})
})

test('NAME-EDGE-06 desconexão desabilita decisões e reabertura recupera oferta persistida',async t=>{
  const {page,origin}=await namingPage(t)
  const before=await nameRow(page,origin),count=await sessionCount(page),title=await activityName(page)
  const {path:root}=await packCommand(page,'files.list',page.scope),files=await readdir(root)
  const terminal=await sidebarTerminal(page)
  await clickTabLabel(page,'Sessão 1');await nameCard(page)
  // The tab strip updates optimistically. Reconnect must reopen the session, not the terminal.
  const selected=await page.eval(()=>document.querySelector('.workspace-tab[data-selected=true]').dataset.tabKey)
  await t.waitFor(async()=>assert.equal((await readTabs(page)).selected,selected))
  const terminalsBefore=await withStore(page,store=>store.events(0,2048).filter(e=>e.kind==='terminal.created'||e.kind==='terminal.renamed'))
  const decisions=disabled=>waitFor(page,(disabled,total)=>{
    const buttons=document.querySelectorAll('.title-suggestion button')
    return buttons.length===total && [...buttons].every(button=>button.disabled===disabled)
  },disabled,nameOptions.length+2)
  await page.stopService()
  await decisions(true)
  assert.deepEqual(await nameRow(page,origin),before)
  await waitFor(page,()=>document.querySelector('.nav-activity-row [data-rename-item]')?.disabled&&document.querySelector('.session-row [data-rename-item]')?.disabled&&!document.querySelector('.new-tab-menu'))
  assert.equal(await page.eval(()=>!!document.querySelector('[aria-label="Terminais abertos"] .nav-session')),false)
  for(const selector of ['.nav-activity-link',sessionLink,selectedTab,'.workspace-tab [role=tab][aria-label^="Terminal"]']){
    await waitFor(page,selector=>document.querySelector(selector),selector)
    await page.eval(selector=>document.querySelector(selector).focus(),selector);await page.chord('F2')
    assert.equal(await page.eval(()=>!!document.querySelector('.session-rename')),false)
  }
  await openActivityMenu(page,'.nav-activity-link')
  assert.deepEqual((await activityMenuItems(page)).map(([,disabled])=>disabled),[true,true,true,true,true])
  await page.key('Escape');await waitFor(page,()=>!document.querySelector('.context-menu:popover-open'))
  for(const key of ['1','2','3']){
    await page.chord('Mod+N');await page.key(key)
    assert.equal(await page.eval(()=>!!document.querySelector('.new-tab-menu:popover-open,.new-file-form')),false)
  }
  assert.deepEqual(await nameRow(page,origin),before)
  assert.equal(await sessionCount(page),count)
  assert.equal(await withStore(page,store=>store.sql.prepare('SELECT title FROM workspaces WHERE id=?').get(page.scope.workspaceId).title),title)
  assert.deepEqual(await withStore(page,store=>store.events(0,2048).filter(e=>e.kind==='terminal.created'||e.kind==='terminal.renamed')),terminalsBefore)
  assert.deepEqual(await readdir(root),files)
  await page.resumeService()
  await waitFor(page,()=>document.querySelector('.new-tab-menu')&&document.querySelector('.nav-activity-row [data-rename-item]:enabled'))
  await decisions(false)
  assert.deepEqual(await offerNames(page),nameOptions)
  assert.deepEqual(await nameRow(page,origin),before)
  await focusedRename(page,'.nav-activity-link');await assertSelectedName(page,title);await page.key('Escape')
  await focusedRename(page,sessionLink);await assertSelectedName(page,'Sessão 1');await page.key('Escape')
  await composerFocus(page);await createWithKey(page,'2');await waitFor(page,()=>document.querySelector('.xterm-helper-textarea'))
  const {terminals}=await packCommand(page,'terminal.list',page.scope)
  const recovered=terminals.find(item=>item.id!==terminal.id);assert.ok(recovered)
  await focusedRename(page,selectedTab);await assertSelectedName(page,recovered.name);await page.key('Escape')
  assert.deepEqual(await nameRow(page,origin),before)
})

test('NAME-CARD duas janelas recebem a oferta e respeitam o primeiro nome confirmado',async t=>{
  const {page,origin}=await namingPage(t)
  await page.secondWindow()
  const second={eval:page.secondEval,evaluate:page.secondEvaluate}
  await nameCard(second)
  assert.deepEqual(await offerNames(second),nameOptions)
  await clickName(page,nameOptions[0])
  await verifyTitle(page,nameOptions[0])
  await verifyTitle(second,nameOptions[0])
  await noNameCard(second)
  assert.equal((await nameRow(page,origin)).title,nameOptions[0])
})

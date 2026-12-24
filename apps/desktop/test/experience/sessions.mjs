import assert from 'node:assert/strict'
import test from 'node:test'
import { newTab, waitFor } from '../harness.mjs'
import { handoffPage, message, packOpenSession, packSelectAccess, packWaitAccess, readTabs, resumePicker, waitPaneSelections, withStore } from './shared.mjs'

test('SESS-01 Sessão criada pelo agente aparece em Atividades com os controles comuns',async t=>{
  const page=await handoffPage(t)
  await message(page,'PACK criar sessão comum')
  await packOpenSession(page,'Revisora')
  await t.waitFor(async()=>assert.equal((await readTabs(page)).tabs.length,2))
  const tab=(await readTabs(page)).tabs[1]
  assert.ok(tab?.target.sessionId)
  await packSelectAccess(page,'Pedir aprovação')
  await packWaitAccess(page,'Pedir aprovação')
  await page.eval(()=>document.querySelector('.session-row:has([title="Revisora"]) button[aria-label^="Renomear"]').click())
  await waitFor(page,()=>document.querySelector('.session-rename input'))
  await page.eval(()=>document.querySelector('.session-rename input').select())
  await page.type('Revisão dos arquivos')
  await page.key('Enter')
  await waitPaneSelections(page,'Revisão dos arquivos')
  await message(page,'AUTOR conversa comum')
  await waitFor(page,()=>document.querySelector('.assistant-author'))
  await page.eval(()=>document.querySelector('.workspace-tab[data-selected=true] .tab-close').click())
  await t.waitFor(async()=>assert.ok(!(await readTabs(page)).tabs.some(entry=>entry.target.sessionId===tab.target.sessionId)))
  await packOpenSession(page,'Revisão dos arquivos')
  await waitFor(page,()=>document.querySelector('.user-bubble')?.textContent.includes('AUTOR conversa comum'))
  await t.waitFor(async()=>assert.deepEqual((await readTabs(page)).tabs.find(entry=>entry.target.sessionId===tab.target.sessionId),tab))
  await page.eval(()=>document.querySelector('.session-row:has([title="Revisão dos arquivos"]) [data-end-session]').click())
  await waitFor(page,()=>!document.querySelector('.nav-session[title="Revisão dos arquivos"]'))
})

test('VIDA-01 Fechar aba e reabrir por Atividades mantém a sessão e o histórico',async t=>{
  const page=await handoffPage(t)
  const {tabs:[original]}=await readTabs(page)
  await page.eval(()=>document.querySelector('.workspace-tab .tab-close').click())
  await waitPaneSelections(page)
  // The renderer updates optimistically. Observe both commits in the service.
  await t.waitFor(async()=>assert.deepEqual((await readTabs(page)).tabs,[]))
  await packOpenSession(page,'Sessão 1')
  await waitFor(page,()=>document.querySelector('.user-bubble')?.textContent.includes('AUTOR claude'))
  await t.waitFor(async()=>assert.deepEqual((await readTabs(page)).tabs,[original]))
})

test('VIDA-02 Encerrar tira a sessão de Atividades após resolver pendências',async t=>{
  const page=await handoffPage(t)
  const {tabs:[original]}=await readTabs(page)
  await waitFor(page,()=>!document.querySelector('.composer-stop'))
  const end=()=>page.eval(()=>document.querySelector('.session-row:has([title="Sessão 1"]) [data-end-session]').click())
  const put=state=>withStore(page,store=>store.append({target:original.target,operationId:crypto.randomUUID()},'chat.request',
    {requestId:'pendente',kind:'approval',tool:'Write',input:{},state}))
  await put('pending')
  await waitFor(page,()=>document.querySelector('.pending-dock'))
  await end()
  await waitFor(page,()=>document.querySelector('.session-end-issue[role=alert]')?.textContent.includes('aprovação'))
  assert.equal(await page.eval(()=>document.querySelectorAll('.nav-sessions .session-row').length),1)
  await put('denied')
  await waitFor(page,()=>!document.querySelector('.pending-dock'))
  await newTab(page,'Nova sessão')
  await waitPaneSelections(page,'Sessão 2')
  await end()
  await waitFor(page,()=>!document.querySelector('.nav-sessions .nav-session[title="Sessão 1"]'))
  await resumePicker(page,'Sessão 1')
  assert.equal(await page.eval(()=>[...document.querySelectorAll('dialog .picker-items button')]
    .find(button=>button.querySelector('span').textContent==='Sessão 1').querySelector('small').textContent),'encerrada')
})

test('VIDA-03 Resume retoma pela lista a mesma sessão encerrada e seu histórico',async t=>{
  const page=await handoffPage(t)
  const {tabs:[original]}=await readTabs(page)
  await waitFor(page,()=>!document.querySelector('.composer-stop'))
  await newTab(page,'Nova sessão')
  await waitPaneSelections(page,'Sessão 2')
  await page.eval(()=>document.querySelector('.session-row:has([title="Sessão 1"]) [data-end-session]').click())
  await waitFor(page,()=>!document.querySelector('.nav-sessions .nav-session[title="Sessão 1"]'))
  await resumePicker(page,'Sessão 1')
  await page.eval(()=>[...document.querySelectorAll('dialog .picker-items button')].find(b=>b.textContent.includes('Sessão 1')).click())
  await waitFor(page,()=>document.querySelector('.user-bubble')?.textContent.includes('AUTOR claude'))
  await waitFor(page,()=>document.querySelector('.nav-sessions .nav-session[title="Sessão 1"][aria-current=page]'))
  assert.deepEqual((await readTabs(page)).tabs.find(tab=>tab.target.sessionId===original.target.sessionId),original)
})

test('VIDA-04 Subagente aparece aninhado na sessão que o criou',async t=>{
  const page=await handoffPage(t)
  await newTab(page,'Nova sessão')
  await waitPaneSelections(page,'Sessão 2')
  await t.waitFor(async()=>assert.equal((await readTabs(page)).tabs.length,2))
  const {tabs:[first,second]}=await readTabs(page)
  await withStore(page,store=>{
    for (const [session,taskId,description] of [[first,'revisao','Revisar arquivos'],[second,'inventario','Localizar arquivos']])
      store.append({target:session.target,operationId:crypto.randomUUID()},'chat.task',
        {taskId,toolUseId:taskId,description,state:'running',at:1,startedAt:1})
  })
  await waitFor(page,()=>document.querySelectorAll('.nav-subagents li button').length===2)
  assert.deepEqual(await page.eval(()=>[...document.querySelectorAll('.nav-subagents')].map(group=>[
    group.previousElementSibling.querySelector('.nav-session').title,
    [...group.querySelectorAll('li .nav-session-title')].map(label=>label.textContent.trim()),
  ])),[['Sessão 1',['Revisar arquivos']],['Sessão 2',['Localizar arquivos']]])
})

test('VIDA-05 Atividades e chat exibem sessões comuns sem painel nem status de atribuição',async t=>{
  const page=await handoffPage(t)
  await message(page,'PACK criar sessão comum')
  await waitFor(page,()=>document.querySelector('.nav-session[title="Revisora"]'))
  await message(page,'PACK enviar para Revisora')
  await packOpenSession(page,'Revisora')
  await waitFor(page,()=>document.querySelector('.conversation-body')?.textContent.includes('Resumo de outra sessão'))
  assert.deepEqual(await page.eval(()=>[...document.querySelectorAll('.nav-sessions .session-row .nav-session')].map(button=>({
    title:button.title,status:button.querySelector('.nav-status')?.textContent??null
  }))),[{title:'Sessão 1',status:null},{title:'Revisora',status:null}])
  assert.equal(await page.eval(()=>!!document.querySelector('.assignment-summary,.assignment-panel')),false)
})

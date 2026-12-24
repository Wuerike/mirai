import assert from 'node:assert/strict'
import test from 'node:test'
import { desktop, waitFor } from '../harness.mjs'
import { captureReview, decideTitle, message, suggestion, titleDecisions, titlePage, verifyTitle } from './shared.mjs'

test('REV CHAT-06 card de nomeação preserva o foco e o rascunho', async t=>{
  const page=await desktop(t)
  await waitFor(page,()=>document.querySelector('.composer-field textarea'))
  await page.sends({delay:1000})
  await message(page,'Conferir o relatório')
  await page.type('Rascunho em andamento')
  assert.equal(await page.eval(selector=>!!document.querySelector(selector),suggestion),false)
  await waitFor(page,selector=>document.querySelector(selector),suggestion)
  assert.deepEqual(await page.eval(selector=>[
    document.querySelector(selector).closest('.conversation-body')?.querySelector('h1')?.textContent,
    document.activeElement===document.querySelector('.composer-field textarea'),document.activeElement.value,
  ],suggestion),['Sessão 1',true,'Rascunho em andamento'])
  await captureReview(page,'titulo.png')
})
test('REV CHAT-07 editar seleciona todo o título sugerido no campo focado',async t=>{
  const page=await titlePage(t)
  await decideTitle(page,'Definir outro nome')
  assert.deepEqual(await page.eval(()=>{const e=document.activeElement;return [e.tagName,e.value.slice(e.selectionStart,e.selectionEnd)]}),['INPUT','Organizar notas da reunião'])
})
test('REV CHAT-08 Escape preserva a sugestão e devolve o foco ao controle de outro nome',async t=>{
  const page=await titlePage(t)
  await decideTitle(page,'Definir outro nome')
  await page.type('Outra versão')
  await page.key('Escape')
  assert.deepEqual(await page.eval(selector=>[document.activeElement.textContent,document.querySelector(selector+' .request-option')?.textContent],suggestion),['Definir outro nome','Organizar notas da reunião'])
  await decideTitle(page,'Definir outro nome')
  assert.equal(await page.eval(()=>document.activeElement.value),'Organizar notas da reunião')
})
test('REV CHAT-09 aceitar salvar e dispensar anunciam o resultado e focam o compositor',async t=>{
  const page=await titlePage(t)
  await titleDecisions(page,async status=>{
    await waitFor(page,status=>document.activeElement===document.querySelector('.composer-field textarea') && [...document.querySelectorAll('[role=status]')].some(el=>el.textContent===status),status)
  })
})
test('REV CHAT-10 reabrir recupera o título aceito ou editado e mantém a dispensa',async t=>{
  const page=await titlePage(t)
  await titleDecisions(page,async (_status,title)=>{
    await page.reload()
    await verifyTitle(page,title)
    assert.equal(await page.eval(s=>!!document.querySelector(s),suggestion),false)
  })
})

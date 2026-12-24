import assert from 'node:assert/strict'
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import test from 'node:test'
import { desktop, newTab, waitFor } from '../harness.mjs'
import { commandFixture, commandItem, decideTitle, message, suggestion, titlePage, verifyTitle } from './shared.mjs'

test('TITLE-01 proposta contextual aparece uma vez, expira ao continuar e aguarda novo contexto', async t => {
  const page = await titlePage(t,undefined,'native-commands')
  assert.equal(await page.eval(selector => document.querySelector(selector + ' .request-option').textContent, suggestion), 'Organizar notas da reunião')
  assert.deepEqual(await page.eval(selector => [...document.querySelectorAll(selector + ' button')].map(el => el.textContent), suggestion), ['Organizar notas da reunião', 'Definir outro nome', 'Dispensar'])
  await message(page, 'segunda mensagem')
  await waitFor(page, () => document.querySelectorAll('.user-message:not([data-pending])').length === 2)
  await waitFor(page,selector=>!document.querySelector(selector),suggestion)
  await newTab(page, 'Nova sessão')
  await waitFor(page, () => document.querySelector('.workspace-tab[data-selected=true] [role=tab]')?.textContent === 'Sessão 2')
  await commandFixture(page,'claude',[commandItem('plugin:review')])
  await message(page, '/plugin:review alterações')
  await waitFor(page, () => document.querySelector('.user-message:not([data-pending])'))
  assert.equal(await page.eval(selector => !!document.querySelector(selector), suggestion), false)
  const prompt='/var/log/app.log cresceu hoje. Investigue o volume.'
  await message(page,prompt)
  await waitFor(page, selector => document.querySelector(selector+' .request-option'), suggestion)
  assert.equal(await page.eval(selector=>document.querySelector(selector+' .request-option').textContent,suggestion),'Investigação do volume de logs')
})

test('TITLE-02 aceitar ou editar título atualiza aba e lateral após reabertura', async t => {
  const page = await titlePage(t)
  await decideTitle(page, 'Organizar notas da reunião')
  await verifyTitle(page, 'Organizar notas da reunião')
  await page.reload()
  await verifyTitle(page, 'Organizar notas da reunião')
  await newTab(page, 'Nova sessão')
  await waitFor(page, () => document.querySelector('.workspace-tab[data-selected=true] [role=tab]')?.textContent === 'Sessão 2')
  await message(page, 'Escrever testes')
  await waitFor(page, selector => document.querySelector(selector), suggestion)
  await decideTitle(page, 'Definir outro nome')
  await page.eval(selector => document.querySelector(selector+' input').select(), suggestion)
  await page.type('Testes do serviço')
  await decideTitle(page, 'Salvar')
  await verifyTitle(page, 'Testes do serviço')
  await page.reload()
  await verifyTitle(page, 'Testes do serviço')
})

test('TITLE-03 dispensar título mantém o nome e encerra a sugestão', async t => {
  const page = await titlePage(t)
  await decideTitle(page, 'Dispensar')
  await waitFor(page, selector => !document.querySelector(selector), suggestion)
  await page.reload()
  await verifyTitle(page, 'Sessão 1')
  await message(page, 'novo assunto')
  await waitFor(page, () => document.querySelectorAll('.user-message:not([data-pending])').length === 2)
  assert.equal(await page.eval(selector => !!document.querySelector(selector), suggestion), false)
})

test('TITLE-04 sugestão atrasada preserva título manual', async t => {
  const page = await desktop(t)
  await waitFor(page, () => document.querySelector('.composer-field textarea'))
  await message(page, 'NAME hold')
  await waitFor(page,()=>document.querySelector('.history-scroll')?.textContent.includes('Resposta do agente'))
  await page.eval(async scope => {
    const call = (action,target,payload={}) => window.mirai.command({version:1,operationId:crypto.randomUUID(),action,target,payload})
    const {tabs} = await call('tabs.read',scope)
    await call('session.rename',tabs[0].target,{title:'Escolhido manualmente'})
  }, page.scope)
  await writeFile(join(page.dir,'release-name-offer'),'')
  await waitFor(page, () => document.querySelector('.user-message:not([data-pending])'))
  await page.reload()
  await verifyTitle(page, 'Escolhido manualmente')
  assert.equal(await page.eval(selector => !!document.querySelector(selector), suggestion), false)
})

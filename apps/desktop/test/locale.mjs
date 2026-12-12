import assert from 'node:assert/strict'
import test from 'node:test'
import { writeFile, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { desktop, waitFor } from './harness.mjs'

import { shellText } from '../../ui/src/settings/shellText.ts'
import { activityText } from '../../ui/src/settings/activityText.ts'
import { errors } from '../../../packages/contracts/src/errors.ts'

test('catálogos de interface e erros mantêm os parâmetros em ambos os idiomas',()=>{
  const slots=value=>[...value.matchAll(/\{(\d+)\}/g)].map(match=>match[1]).sort()
  for(const [pt,en] of Object.entries({...shellText,...activityText})) {
    assert.ok(pt.trim() && en.trim())
    assert.deepEqual(slots(pt),slots(en),pt)
  }
  for(const [en,pt] of Object.values(errors))assert.deepEqual(slots(en),slots(pt),en)
})

async function settings(page) {
  await waitFor(page, () => document.querySelector('.rail-settings'))
  await page.eval(() => document.querySelector('.rail-settings').click())
}

async function changeLanguage(page, value) {
  await page.eval(value => {
    const select = document.querySelector('[data-preference=locale]')
    select.value = value
    select.dispatchEvent(new Event('change', { bubbles:true }))
  }, value)
  await waitFor(page, value => document.documentElement.lang === value, value)
}

test('LOCALE-01 interface menus mensagens e nomes acessíveis iniciam em inglês', async t => {
  const page = await desktop(t, 'scripted', { locale:null })
  await settings(page)
  assert.equal(await page.eval(() => document.documentElement.lang), 'en')
  const menu=await page.menu()
  assert.deepEqual(menu.map(item=>item.label),['File','Edit','View','Window'])
  assert.ok(menu[1].items.includes('Select All'))
  assert.equal(await page.eval(()=>document.querySelector('.settings-detail h1').textContent),'Sessions')
  assert.equal(await page.eval(() => document.querySelector('.rail-settings').getAttribute('aria-label')), 'Settings')
  assert.equal(await page.eval(() => document.querySelector('[data-preference=locale]').labels[0].firstChild.textContent), 'Language')
})

test('LOCALE-02 seleção de pt-BR traduz a interface e persiste na reabertura', async t => {
  const page = await desktop(t, 'scripted', { locale:null })
  await settings(page)
  await changeLanguage(page, 'pt-BR')
  assert.equal(await page.eval(() => document.querySelector('.rail-settings').getAttribute('aria-label')), 'Configurações')
  assert.ok((await page.menu())[1].items.includes('Selecionar tudo'))
  await page.restart()
  assert.ok((await page.menu())[1].items.includes('Selecionar tudo'))
  await settings(page)
  assert.equal(await page.eval(() => document.querySelector('[data-preference=locale]').value), 'pt-BR')
})

test('LOCALE-03 mudança de idioma preserva nomes arquivos e conteúdo de terceiros', async t => {
  const page = await desktop(t, 'scripted', { locale:null })
  const errors = () => page.eval(async scope => {
    const run = async title => {
      try { await window.mirai.command({version:1,operationId:crypto.randomUUID(),action:title ? 'workspace.rename' : 'workspace.preview',target:scope,payload:title ? {title} : {}}) }
      catch (error) { return error.message }
    }
    return [await run(''), await run('Atividade arquivada') ?? null]
  }, page.scope)
  const detail = await page.eval(async scope => {
    try { await window.mirai.command({version:1,operationId:crypto.randomUUID(),action:'arquivo.revisao',target:scope,payload:{}}) }
    catch (error) { return error.message }
  }, page.scope)
  assert.equal(detail, 'Unknown command: arquivo.revisao')
  const file=join(page.dir,'activities','desktop-test','Atividade arquivada')
  await writeFile(file,'Atividade arquivada')
  await waitFor(page,()=>document.querySelector('#chat-message'))
  assert.equal(await page.eval(()=>document.querySelector('.chat-start h2').textContent),'Start the conversation')
  await page.eval(()=>document.querySelector('#chat-message').focus())
  await page.type('AUTOR literal')
  await page.key('Enter')
  await waitFor(page,()=>[...document.querySelectorAll('.md-block p')].some(el=>el.textContent==='Atividade arquivada'))
  await settings(page)
  const before = await errors()
  assert.equal(before[0], 'Invalid title')
  assert.equal(before[1], null)
  await changeLanguage(page, 'pt-BR')
  assert.equal((await errors())[0], 'Título inválido')
  await page.reload()
  await waitFor(page, () => [...document.querySelectorAll('.nav-activity-title,.nav-entry-name,.breadcrumbs span,.nav-entry')].some(el => el.textContent==='Atividade arquivada'))
  await waitFor(page,()=>[...document.querySelectorAll('.md-block p')].some(el=>el.textContent==='Atividade arquivada'))
  await page.eval(()=>document.querySelector('[aria-label="Mostrar explorador"]')?.click())
  await waitFor(page,()=>document.querySelector('.tree-head-toggle'))
  await page.eval(()=>{const root=document.querySelector('.tree-head-toggle');if(root.getAttribute('aria-expanded')==='false')root.click()})
  await waitFor(page,()=>[...document.querySelectorAll('.tree-name')].some(el=>el.textContent==='Atividade arquivada'))
  assert.equal(await readFile(file,'utf8'),'Atividade arquivada')
})

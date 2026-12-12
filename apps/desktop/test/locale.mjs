import assert from 'node:assert/strict'
import test from 'node:test'
import { desktop, waitFor } from './harness.mjs'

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
  assert.equal(await page.eval(() => document.querySelector('.rail-settings').getAttribute('aria-label')), 'Settings')
  assert.equal(await page.eval(() => document.querySelector('[data-preference=locale]').labels[0].firstChild.textContent), 'Language')
})

test('LOCALE-02 seleção de pt-BR traduz a interface e persiste na reabertura', async t => {
  const page = await desktop(t, 'scripted', { locale:null })
  await settings(page)
  await changeLanguage(page, 'pt-BR')
  assert.equal(await page.eval(() => document.querySelector('.rail-settings').getAttribute('aria-label')), 'Configurações')
  await page.reload()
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
    try { await window.mirai.command({version:1,operationId:crypto.randomUUID(),action:'arquivo.revisão'.replace('ã','a'),target:scope,payload:{}}) }
    catch (error) { return error.message }
  }, page.scope)
  assert.equal(detail, 'Unknown command: arquivo.revisao')
  await settings(page)
  const before = await errors()
  assert.equal(before[0], 'Invalid title')
  assert.equal(before[1], null)
  await changeLanguage(page, 'pt-BR')
  assert.equal((await errors())[0], 'Título inválido')
  await page.reload()
  await waitFor(page, () => [...document.querySelectorAll('.nav-activity-title,.nav-entry-name,.breadcrumb span,.nav-entry')].some(el => el.textContent==='Atividade arquivada'))
})

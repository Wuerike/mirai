import assert from 'node:assert/strict'
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import test from 'node:test'
import { desktop, waitFor } from '../harness.mjs'
import { message } from './shared.mjs'

async function packMessages(page, language) {
  const titles = language === 'en' ? ['Session 1', 'Session 2'] : ['Sessão 1', 'Sessão 2']
  const active = name => waitFor(page, expected =>
    document.querySelector('.workspace-tab[data-selected=true] [role=tab]')?.textContent === expected, name)
  const select = async name => {
    await page.eval(expected => [...document.querySelectorAll('.workspace-tab [role=tab]')].find(tab => tab.textContent === expected).click(), name)
    await active(name)
  }
  await active(titles[0])
  await page.eval(label => document.querySelector(`button[aria-label="${label}"]`).click(), language === 'en' ? 'New tab' : 'Nova aba')
  await waitFor(page, () => document.querySelector('.new-tab-menu [role=menuitem]'))
  await page.eval(label => [...document.querySelectorAll('.new-tab-menu [role=menuitem]')].find(el => el.textContent === label).click(),
    language === 'en' ? 'New session' : 'Nova sessão')
  await active(titles[1])
  await message(page, 'PACK manter turno aberto')
  await waitFor(page, () => !!document.querySelector('.working-row'))
  await select(titles[0])
  await message(page, 'PACK enviar para ' + titles[1])
  await select(titles[1])
  const label = language === 'en' ? 'From session Session 1' : 'Da sessão Sessão 1'
  await waitFor(page, expected => [...document.querySelectorAll('.queue-row')].some(row =>
    row.textContent.includes(expected) && row.textContent.includes('Resumo de outra sessão')), label)
  const queue = await page.eval(() => {
    const row = [...document.querySelectorAll('.queue-row')].find(entry => entry.textContent.includes('Resumo de outra sessão'))
    return { buttons: [...row.querySelectorAll('button')].map(button => button.getAttribute('aria-label')),
      delivered: [...document.querySelectorAll('.user-message')].some(entry => entry.textContent.includes('Resumo de outra sessão')) }
  })
  assert.deepEqual(queue, { buttons: [language === 'en' ? 'Remove' : 'Remover'], delivered: false })
  await writeFile(join(page.dir, 'pack-release'), '')
  await waitFor(page, expected => [...document.querySelectorAll('.user-message strong')].some(el => el.textContent === expected), label)
  await waitFor(page, () => !document.querySelector('.queue-row'))

  return async () => {
    await active(titles[1])
    const expected = [
      { sender: null, text: 'PACK manter turno aberto', humanActions: 1 },
      { sender: label, text: 'Resumo de outra sessão', humanActions: 1 },
    ]
    let history = []
    for (let attempt = 0; attempt < 40 && history.length !== expected.length; attempt++) {
      history = await page.eval(() => [...document.querySelectorAll('.user-message')].map(entry => {
        const body = entry.querySelector('.user-bubble')
        return { sender: body.querySelector('strong')?.textContent ?? null,
          text: [...body.childNodes].filter(node => node.nodeType === Node.TEXT_NODE).map(node => node.textContent).join(''),
          humanActions: entry.querySelectorAll('.user-actions button').length }
      }))
      if (history.length !== expected.length) await new Promise(resolve => setTimeout(resolve, 25))
    }
    assert.deepEqual(history, expected)
  }
}

test('PACK-013 Fila e histórico distinguem remetente de pessoa', async t => {
  const page = await desktop(t)
  const assertHistory = await packMessages(page, 'pt-BR')
  await page.restart()
  await assertHistory()
})

test('PACK autoria da sessão aparece em inglês na janela mínima', async t => {
  const page = await desktop(t, 'scripted', { locale: 'en' })
  await page.resize([700, 480])
  await waitFor(page, () => window.innerWidth === 700 && window.innerHeight === 480)
  const assertHistory = await packMessages(page, 'en')
  const viewport=await page.eval(()=>document.querySelector('.history-scroll').getBoundingClientRect().toJSON())
  assert.ok(viewport.width>=480 && viewport.height>0,`Área do histórico em 700×480 ${JSON.stringify(viewport)}`)
  await assertHistory()
})

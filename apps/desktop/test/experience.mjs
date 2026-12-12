import assert from 'node:assert/strict'
import { writeFile } from 'node:fs/promises'
import { platform, tmpdir } from 'node:os'
import { join } from 'node:path'
import test, { before } from 'node:test'
import { buildFixtures, desktop, measureFrame, waitFor } from './harness.mjs'

before(buildFixtures)

async function newTab(page, label) {
  await page.eval(() => document.querySelector('button[aria-label="Nova aba"]').click())
  await waitFor(page, () => document.querySelector('.new-tab-menu [role=menuitem]'))
  await page.eval(label => [...document.querySelectorAll('.new-tab-menu [role=menuitem]')].find(el => el.textContent === label).click(), label)
}

async function message(page, text) {
  await page.eval(() => document.querySelector('#chat-message').focus())
  await page.type(text)
  await page.eval(measureFrame, '.user-bubble', text)
  await page.key('Enter')
  return page.eval(() => window.frameMeasurement)
}

function summarize(samples) {
  assert.equal(samples.length, 30)
  assert.ok(samples.every(n => Number.isFinite(n) && n >= 0))
  return { samples, p95: [...samples].sort((a, b) => a - b)[28] }
}

let latency

test('instrumento mede o primeiro quadro do texto e do eco em três lotes de trinta', { timeout: 150000 }, async t => {
  const page = await desktop(t)
  await waitFor(page, () => document.querySelector('#chat-message'))
  await page.sends({ delay: 180 })
  const cold = [], warm = [], terminal = []
  for (let i = 0; i < 30; i++) {
    if (i) {
      await newTab(page, 'Nova sessão')
      await waitFor(page, n => document.querySelector('.workspace-tab[data-selected=true] [role=tab]')?.textContent === `Sessão ${n}`, i + 1)
    }
    cold.push(await message(page, `primeiro-${i}`))
    await waitFor(page, () => !document.querySelector('.user-message[data-pending]'))
    warm.push(await message(page, `seguinte-${i}`))
  }
  await newTab(page, 'Novo terminal')
  await waitFor(page, () => document.querySelector('.xterm-rows')?.textContent.trim())
  let line = process.platform === 'win32' ? '' : 'MIRAI> '
  for (let i = 0; i < 30; i++) {
    const key = String.fromCharCode(97 + i % 26)
    line += key
    await page.eval(() => document.querySelector('.xterm-helper-textarea').focus())
    await page.eval(measureFrame, '.xterm-rows', line)
    await page.key(key)
    terminal.push(await page.eval(() => window.frameMeasurement))
  }
  const report = { platform: platform(), node: process.version, cold: summarize(cold), warm: summarize(warm), terminal: summarize(terminal) }
  latency = report
  const path = join(tmpdir(), `mirai-latency-${Date.now()}.json`)
  await writeFile(path, JSON.stringify(report))
  t.diagnostic(`p95 ms: cold=${report.cold.p95} warm=${report.warm.p95} terminal=${report.terminal.p95} samples=${path}`)
})


test('CHAT-01 envio frio e quente aparecem no p95 de até 100 ms', () => {
  assert.ok(latency.cold.p95 <= 100, String(latency.cold.p95))
  assert.ok(latency.warm.p95 <= 100, String(latency.warm.p95))
})

test('CHAT-02 confirmações reconciliam cada envio uma vez na ordem da conversa', async t => {
  const page = await desktop(t)
  await waitFor(page, () => document.querySelector('#chat-message'))
  await page.sends({ delay: 200, repeat: true })
  await message(page, 'mensagem um')
  await message(page, 'mensagem dois')
  await waitFor(page, () => document.querySelectorAll('.user-message:not([data-pending])').length === 2)
  const texts = () => [...document.querySelectorAll('.user-bubble')].map(el => el.textContent)
  assert.deepEqual(await page.eval(texts), ['mensagem um', 'mensagem dois'])
  await page.reload()
  await waitFor(page, () => document.querySelectorAll('.user-message').length === 2)
  assert.deepEqual(await page.eval(texts), ['mensagem um', 'mensagem dois'])
})

test('CHAT-03 falha de envio mantém texto disponível para nova tentativa', async t => {
  const page = await desktop(t)
  await waitFor(page, () => document.querySelector('#chat-message'))
  await page.sends({ delay: 160, fail: true })
  await message(page, 'texto recuperável')
  await waitFor(page, () => document.querySelector('.user-message [role=alert]'))
  assert.equal(await page.eval(() => document.querySelector('#chat-message').value), 'texto recuperável')
  await page.key('Enter')
  await waitFor(page, () => document.querySelector('.user-message:not([data-pending])') && !document.querySelector('.user-message [role=alert]'))
  assert.equal(await page.eval(() => document.querySelectorAll('.user-message').length), 1)
})

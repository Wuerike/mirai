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

test('instrumento mede o primeiro quadro do texto e do eco em três lotes de trinta', { timeout: 150000 }, async t => {
  const page = await desktop(t)
  await waitFor(page, () => document.querySelector('#chat-message'))
  const cold = [], warm = [], terminal = []
  for (let i = 0; i < 30; i++) {
    if (i) {
      await newTab(page, 'Nova sessão')
      await waitFor(page, n => document.querySelector('.workspace-tab[data-selected=true] [role=tab]')?.textContent === `Sessão ${n}`, i + 1)
    }
    cold.push(await message(page, `primeiro-${i}`))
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
  const path = join(tmpdir(), `mirai-latency-${Date.now()}.json`)
  await writeFile(path, JSON.stringify(report))
  t.diagnostic(`p95 ms: cold=${report.cold.p95} warm=${report.warm.p95} terminal=${report.terminal.p95} samples=${path}`)
})

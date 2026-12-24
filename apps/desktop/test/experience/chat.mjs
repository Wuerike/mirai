import assert from 'node:assert/strict'
import test from 'node:test'
import { desktop, waitFor } from '../harness.mjs'
import { message } from './shared.mjs'

test('CHAT-02 confirmações reconciliam cada envio uma vez na ordem da conversa', async t => {
  const page = await desktop(t)
  await waitFor(page, () => document.querySelector('.composer-field textarea'))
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
  await waitFor(page, () => document.querySelector('.composer-field textarea'))
  await page.sends({ delay: 160, fail: true })
  await message(page, 'texto recuperável')
  await waitFor(page, () => document.querySelector('.user-message [role=alert]'))
  assert.equal(await page.eval(() => document.querySelector('.composer-field textarea').value), 'texto recuperável')
  await page.key('Enter')
  await waitFor(page, () => document.querySelector('.user-message:not([data-pending])') && !document.querySelector('.user-message [role=alert]'))
  assert.equal(await page.eval(() => document.querySelectorAll('.user-message').length), 1)
  await page.reload()
  await waitFor(page, () => document.querySelector('.user-message:not([data-pending]) .user-bubble'))
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('.user-bubble')].map(el => el.textContent)),
    ['texto recuperável'], 'A nova tentativa deve persistir o texto original exatamente uma vez')
})

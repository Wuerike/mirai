import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import test from 'node:test'
import { desktop, newTab, waitFor } from '../harness.mjs'

test('TERM-02 digitação e colagem chegam em ordem com e sem eco', async t => {
  const page = await desktop(t)
  await waitFor(page, () => document.querySelector('.composer-field textarea'))
  await newTab(page, 'Novo terminal')
  await waitFor(page, () => document.querySelector('.xterm-rows')?.textContent.includes('MIRAI>'))
  for (const echo of ['echo', '-echo']) {
    const file = join(page.dir, echo + '.txt')
    const script = process.platform === 'win32'
      ? `"${process.execPath}" "${resolve('apps/desktop/test/terminal-input.cjs')}" "${file}" "${echo}"\r`
      : `stty ${echo}; printf 'READY%s\\n' '${echo}'; IFS= read -r line; printf '%s' "$line" > '${file}'; stty echo; printf 'DONE%s\\n' '${echo}'\r`
    await page.eval(async (target, input) => {
      const send = (action, payload) => window.mirai.command({ version: 1, operationId: crypto.randomUUID(), action, target, payload })
      const { terminals } = await send('terminal.list', {})
      await send('terminal.write', { id: terminals[0].id, input })
    }, page.scope, script)
    await waitFor(page, flag => document.querySelector('.xterm-rows').textContent.includes('READY' + flag), echo)
    await page.eval(() => document.querySelector('.xterm-helper-textarea').focus())
    await page.key('u')
    await page.eval(() => {
      const transfer = new DataTransfer()
      transfer.setData('text/plain', 'paste')
      document.querySelector('.xterm-helper-textarea').dispatchEvent(new ClipboardEvent('paste', { clipboardData: transfer, bubbles: true }))
    })
    await page.key('v')
    await page.key('Enter')
    await waitFor(page, flag => document.querySelector('.xterm-rows').textContent.includes('DONE' + flag), echo)
    assert.equal(await readFile(file, 'utf8'), 'upastev')
    const count = () => document.querySelector('.xterm-rows').textContent.split('upastev').length - 1
    assert.equal(await page.eval(count), 1)
    if (echo === 'echo') {
      await page.reload()
      await waitFor(page, () => document.querySelector('.xterm-rows')?.textContent.includes('DONEecho'))
      assert.equal(await page.eval(count), 1)
    }
  }
})

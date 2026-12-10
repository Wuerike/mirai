// Run after npm run build on a host with Electron and a graphical session.
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { _electron } from '@playwright/test'

const profile = mkdtempSync(join(tmpdir(), 'mirai-electron-'))
let app
let pid
async function open() {
  app = await _electron.launch({ args: ['.', `--user-data-dir=${profile}`], timeout: 15000 })
  const page = await app.firstWindow({ timeout: 15000 })
  await page.getByRole('heading', { name: 'Mirai', exact: true }).waitFor()
  return page.evaluate(async () => {
    const request = (action, environmentId) => window.mirai.command({
      version: 1, operationId: crypto.randomUUID(), target: { environmentId }, action, payload: {},
    })
    const { environments } = await request('desktop.environments', 'desktop')
    const status = await request('system.info', environments[0].id)
    return { pid: status.pid, api: Object.keys(window.mirai).sort(), node: typeof window.require }
  })
}
try {
  const first = await open()
  pid = first.pid
  assert.ok(pid > 0)
  assert.deepEqual(first.api, ['command', 'subscribe'])
  assert.equal(first.node, 'undefined')
  await app.close()
  assert.deepEqual(await open(), first)
  console.log('Electron reabriu a janela isolada e reencontrou o mesmo serviço.')
} finally {
  if (app && app.process().exitCode === null) await app.close()
  if (pid) process.kill(pid)
  rmSync(profile, { recursive: true, force: true })
}

import { expect, test } from 'vitest'
import { command } from '@mirai/contracts'
import { assertSender, Gateway, windowOptions } from '../../apps/desktop/src/gateway'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { connectService, LineClient } from '../../apps/service/src/client'

test('a janela isolada aceita apenas o arquivo e o frame autorizados', () => {
  const url = 'file:///mirai/ui/index.html'
  const frame = { url }
  expect(windowOptions('preload.cjs').webPreferences).toEqual({ preload: 'preload.cjs', sandbox: true, contextIsolation: true, nodeIntegration: false })
  expect(assertSender(frame, frame, url)).toBe(true)
  expect(() => assertSender({ url }, frame, url)).toThrow()
  expect(() => assertSender(frame, frame, 'file:///outra/index.html')).toThrow()
})
test('reabrir a ponte retoma o mesmo serviço e somente o ambiente cadastrado', async () => {
  const dataDir = mkdtempSync(join(tmpdir(), 'mirai desktop '))
  const target = { environmentId: 'native:linux' }
  const local = () => new Gateway([{ id: target.environmentId, label: 'Linux', connect: async () => {
    const socket = await connectService({ ...target, dataDir, program: resolve('dist/service/main.cjs') })
    return new LineClient(socket, socket)
  } }])
  let pid = 0
  const a = local(), b = local()
  try {
    const original = await a.request(command('system.info', target))
    pid = Number(original.pid)
    a.dispose()
    expect(await b.request(command('system.info', target))).toEqual(original)
    await expect(b.request(command('system.info', { environmentId: 'outro' }))).rejects.toThrow('Ambiente')
  } finally { a.dispose(); b.dispose(); if (pid) process.kill(pid); rmSync(dataDir, { recursive: true, force: true }) }
})

import { mkdtempSync, rmSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { expect, test } from 'vitest'
import { command } from '@mirai/contracts'
import { connectService, LineClient } from '../../apps/service/src/client'

test('duas conexões iniciam um serviço e a reconexão recupera o evento original', async () => {
  const dataDir = mkdtempSync(join(tmpdir(), 'mirai socket '))
  const target = { environmentId: 'linux' }
  const options = { ...target, dataDir, program: resolve('dist/service/main.cjs') }
  let pid: number | undefined
  const clients: LineClient[] = []
  async function attach() {
    const socket = await connectService(options)
    const client = new LineClient(socket, socket)
    clients.push(client)
    return client
  }
  try {
    const [a,b] = await Promise.all([attach(),attach()])
    const status = await a.request(command('system.info', target))
    pid = Number(status.pid)
    expect(pid).toBeGreaterThan(0)
    expect(await b.request(command('system.info', target))).toEqual(status)
    a.close(); b.close()
    const c = await attach()
    expect(await c.request(command('system.info', target))).toEqual(status)
    expect(await c.request(command('events.read', target, { after: 0 }))).toEqual({ events: [
      expect.objectContaining({ sequence: 1, target, kind: 'service.started', payload: { pid } })
    ] })
    await expect(c.request(command('system.info', { environmentId: 'outro' }))).rejects.toThrow('ambiente')
    await expect(c.request(command('invalid.action', target))).rejects.toThrow('desconhecido')
  } finally {
    for (const c of clients) c.close()
    if (pid) process.kill(pid, 'SIGTERM')
    rmSync(dataDir, { recursive: true, force: true })
  }
}, 20000)

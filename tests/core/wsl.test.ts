import { spawn } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { expect, test } from 'vitest'
import { command, SERVICE_API_REVISION } from '@mirai/contracts'
import { decodeDistributions, openWslBridge, wslInvocation } from '../../apps/desktop/src/wslBridge'

test('a ponte preserva a distro explícita e caminhos como argumentos individuais', () => {
  const service = 'C:\\Program Files\\Mirai\\service\\main.cjs'
  const args = wslInvocation('Ubuntu Teste', { program: service, runtime: '/mnt/c/Node Linux/bin/node', dataDir: '/home/teste/Mirai Dados' })
  expect(args.slice(0,5)).toEqual(['--distribution','Ubuntu Teste','--exec','/bin/sh','-c'])
  expect(args.slice(6)).toEqual(['mirai-wsl',service,'/mnt/c/Node Linux/bin/node','wsl:Ubuntu Teste','/home/teste/Mirai Dados'])
  expect(decodeDistributions(Buffer.from('Ubuntu Teste\r\nDebian\r\n','utf16le'))).toEqual(['Ubuntu Teste','Debian'])
})

test('derrubar o transporte stdio preserva o PID e os eventos na distribuição', async () => {
  const dataDir = mkdtempSync(join(tmpdir(), 'mirai wsl dados '))
  const options = { program: resolve('dist/service/main.cjs'), runtime: process.execPath, dataDir }
  const start = () => openWslBridge('Ubuntu Teste', options, (_executable, args) =>
    process.platform === 'win32'
      ? spawn(process.execPath, [options.program, '--bridge', 'wsl:Ubuntu Teste', dataDir], { stdio: ['pipe','pipe','pipe'] })
      : spawn(args[3], args.slice(4), { stdio: ['pipe','pipe','pipe'] }))
  const target = { environmentId: 'wsl:Ubuntu Teste' }
  let bridge = start()
  let pid = 0
  try {
    pid = Number((await bridge.client.request(command('system.info', target))).pid)
    expect(pid).toBeGreaterThan(0)
    bridge.process.kill()
    bridge = start()
    expect(await bridge.client.request(command('system.info', target))).toEqual({ pid, ...target, apiRevision: SERVICE_API_REVISION })
    expect((await bridge.client.request(command('events.read', target))).events).toEqual([
      expect.objectContaining({ sequence: 1, kind: 'service.started', target })
    ])
  } finally {
    bridge.client.close()
    bridge.process.kill()
    if (pid) process.kill(pid)
    rmSync(dataDir, { recursive: true, force: true })
  }
}, 20000)

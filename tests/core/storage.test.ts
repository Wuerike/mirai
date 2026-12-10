import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { expect, test } from 'vitest'
import { command } from '@mirai/contracts'
import { Store } from '../../apps/service/src/storage/database'

test('SQLite reabre destinos e eventos ordenados e deduplica operações', () => {
  const dir = mkdtempSync(join(tmpdir(), 'mirai-db-'))
  const file = join(dir, 'mirai.sqlite')
  const a = command('session.open', { environmentId: 'linux', sessionId: 'a' })
  const b = command('session.open', { environmentId: 'linux', sessionId: 'b' })
  let store = new Store(file, 'linux')
  try {
    for (const req of [a, b]) store.once(req, () => ({ seq: store.append(req, 'session.opened', { name: req.target.sessionId }).sequence }))
    store.close()
    store = new Store(file, 'linux')
    expect(store.once(a, () => { throw Error('reenvio') })).toEqual({ seq: 1 })
    expect(() => store.once({ ...a, target: b.target }, () => ({}))).toThrow()
    expect(store.events(0)).toEqual([a,b].map((req,index) => ({ operationId: req.operationId, target: req.target,
      sequence: index + 1, kind: 'session.opened', payload: { name: req.target.sessionId } })))
    expect(store.events(1).map(event => event.target.sessionId)).toEqual(['b'])
    expect(() => store.once(command('session.open', { environmentId: 'outro' }), () => ({}))).toThrow()
  } finally { store.close(); rmSync(dir, { recursive: true, force: true }) }
})

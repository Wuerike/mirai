import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { command } from '@mirai/contracts'
import { Claude } from '../../service/src/providers/claude.ts'
import { Store } from '../../service/src/storage/database.ts'
import { serve } from '../../service/src/server.ts'
import { dispatch } from '../../service/src/commands.ts'

// The renderer, IPC, gateway, SQLite, event polling and PTY are production code.
// Only the paid provider is controlled. It opens slowly and sends no answer.
Claude.prototype.open = async (id) => { await delay(160); return id ?? randomUUID() }
Claude.prototype.send = async () => randomUUID()
Claude.prototype.commands = async () => []
Claude.prototype.history = async () => []
const dir = process.argv.at(-1)
process.env.MIRAI_WORKSPACE_ROOT = join(dir, 'activities')
if (process.platform !== 'win32') {
  process.env.SHELL = '/bin/sh'
  process.env.PS1 = 'MIRAI> '
}
const env = { environmentId: 'test' }
const store = new Store(join(dir, 'mirai.sqlite'), env.environmentId)
const activity = await dispatch(store, command('workspace.create', env, { title: 'Desktop test', selection: [], accessMode: 'workspace-write' }))
await dispatch(store, command('navigation.select', activity.target))
store.close()
await serve(env.environmentId, dir)
process.send({ ready: true, scope: activity.target })

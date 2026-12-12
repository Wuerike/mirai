import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { command } from '@mirai/contracts'
import { Claude } from '../../service/src/providers/claude.ts'
import { Store } from '../../service/src/storage/database.ts'
import { serve } from '../../service/src/server.ts'
import { dispatch } from '../../service/src/commands.ts'

// The renderer, IPC, gateway, SQLite, event polling and PTY are production code.
// The controlled provider opens slowly. Only the short delegation scenarios receive an answer.
Claude.prototype.open = async (id) => { await delay(160); return id ?? randomUUID() }
Claude.prototype.send = async function(threadId, {text}) {
  const turnId = randomUUID()
  const event = (kind, data) => this.emit({ kind, turnId, threadId, at: Date.now(), ...data })
  const tool = (name, args) => event('tool', { tool:name, args, requestId:randomUUID(), callId:randomUUID() })
  setTimeout(() => {
    if (text === 'Delegue um cumprimento' || text === 'Delegue e aguarde o idioma') {
      tool('mirai_delegate', { title:'Dizer oi', instruction:text === 'Delegue um cumprimento' ? 'Diga oi.' : 'Pergunte o idioma.', intent:'read' })
    } else if (text === 'Diga oi.' || text === 'Português') {
      event('started', {})
      event('item', {item:{kind:'text',itemId:randomUUID(),text:'Oi! 👋',streaming:false,at:Date.now()}})
      event('completed', {status:'completed',durationMs:1})
    } else if (text === 'Pergunte o idioma.') {
      tool('mirai_ask', {question:'Em qual idioma?'})
    }
  }, 30)
  return turnId
}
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

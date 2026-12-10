import { test, expect } from 'vitest'
import { mkdtempSync, rmSync, writeFileSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import type { Data, Target } from '@mirai/contracts'
import { Store } from '../../apps/service/src/storage/database'
import { Deliveries } from '../../apps/service/src/sessions/delivery'

function fixture(fault: 'none' | 'before' | 'after') {
  const cwd = mkdtempSync(join(tmpdir(), 'mirai-delivery-'))
  const db = join(cwd, 'store.sqlite'), history = join(cwd,'turns.json')
  writeFileSync(history,'[]')
  const target: Target = { environmentId: 'env', workspaceId: 'w', sessionId: 'main', conversationId: 'original' }
  const origin = { ...target, sessionId: 'child', conversationId: 'extra', delegationId: 'job-1' }
  const read = (): Data[] => JSON.parse(readFileSync(history,'utf8'))
  let store = new Store(db, 'env')
  let writes = 0
  const open = () => new Deliveries(store, async (dest, action) => {
    expect(dest).toEqual(target)
    return action({
      history: async () => read(),
      send: async (text,id) => {
        writes++
        if (fault === 'before') throw Error('Perda antes de gravar')
        writeFileSync(history, JSON.stringify([...read(), { id: 'turn-main', status: 'completed', items: [
          {type:'userMessage', id, content:[{type:'text',text}]}, {type:'agentMessage',text:'Usei o dado âmbar'},
        ] }]))
        if (fault === 'after') throw Error('Perda depois de gravar')
        return 'turn-main'
      },
    })
  })
  let deliveries = open()
  return {
    target, read, writes: () => writes, events: () => store.events(0),
    submit: () => { deliveries.queue(origin, target, 'dado âmbar'); return deliveries.flush() },
    restart: async () => { store.close(); store = new Store(db,'env'); deliveries = open(); await deliveries.flush(true) },
    close: () => { store.close(); rmSync(cwd,{ recursive:true, force:true }) },
  }
}

test('CHAT-03 entrega um resultado em um turno da principal', async () => {
  const f = fixture('none')
  try {
    await Promise.all([f.submit(), f.submit()])
    await f.restart()
    expect(f.writes()).toBe(1)
    expect(f.read()).toEqual([{ id:'turn-main', status:'completed', items:[
      {type:'userMessage', id:expect.any(String), content:[{type:'text',text:expect.stringContaining('dado âmbar')}]},
      {type:'agentMessage',text:'Usei o dado âmbar'},
    ] }])
    expect(f.events().filter(e => e.kind === 'delivery.delivered')).toMatchObject([{target:f.target,payload:{delegationId:'job-1',turnId:'turn-main'}}])
  } finally { f.close() }
})
test('CHAT-04 reconcilia confirmação perdida sem duplicação', async () => {
  const f = fixture('after')
  try {
    await f.submit(); await f.restart(); await f.submit()
    expect(f.writes()).toBe(1)
    expect(f.read()).toHaveLength(1)
    expect(f.events().filter(e => e.kind === 'delivery.delivered')).toMatchObject([{target:f.target,payload:{delegationId:'job-1',turnId:'turn-main',evidence:'history'}}])
  } finally { f.close() }
})
test('CHAT-05 suspende reenvios de uma entrega incerta', async () => {
  const f = fixture('before')
  try {
    await f.submit(); await f.restart(); await f.submit()
    expect(f.writes()).toBe(1)
    expect(f.read()).toEqual([])
    expect(f.events().filter(e => e.kind === 'delivery.uncertain')).toMatchObject([{target:f.target,payload:{delegationId:'job-1'}}])
    expect(f.events().filter(e => e.kind === 'delivery.delivered')).toEqual([])
  } finally { f.close() }
})

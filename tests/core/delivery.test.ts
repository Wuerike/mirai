import { test, expect, vi } from 'vitest'
import { mkdtempSync, rmSync, writeFileSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { command, type Data, type Target } from '@mirai/contracts'
import { Store } from '../../apps/service/src/storage/database'
import { Chats } from '../../apps/service/src/sessions/delegate'
import { Deliveries } from '../../apps/service/src/sessions/delivery'

vi.stubEnv('MIRAI_CLAUDE_PATH',resolve('tests/fixtures/claude-cli.mjs'))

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
  const cwd = mkdtempSync(join(tmpdir(),'mirai-queued-reset-'))
  const store = new Store(join(cwd,'store.sqlite'),'env')
  const chats = new Chats(store)
  try {
    const {target} = await chats.open(command('chat.open',{environmentId:'env'},{cwd}))
    const originalThread = chats.session(target).thread_id!
    await chats.send(command('chat.send',target,{text:'delegar'}))
    await expect.poll(() => store.events(0).some(e=>e.kind==='chat.question')).toBe(true)
    const child = store.events(0).find(e=>e.kind==='session.opened' && e.payload.role==='additional')!.target
    await chats.send(command('chat.send',target,{text:'aguardar liberação'}))
    await chats.send(command('chat.send',child,{text:'violeta-418'}))
    await expect.poll(() => store.events(0).some(e=>e.kind==='delivery.queued')).toBe(true)
    await chats.deliveries.flush()
    expect(store.events(0).filter(e=>e.kind==='delivery.sending')).toHaveLength(0)
    const reset = await chats.send(command('chat.send',target,{text:'/new'}))
    const current = reset.target as Target
    expect(current.sessionId).toBe(target.sessionId)
    expect(current.conversationId).not.toBe(target.conversationId)
    await expect.poll(() => store.events(0).filter(e=>e.kind==='chat.message' && e.target.conversationId===current.conversationId)
      .map(e=>e.payload.text)).toContain('Recebi violeta-418')
    await chats.deliveries.flush(true)
    const history = (id:string) => JSON.parse(readFileSync(join(cwd,id+'.json'),'utf8')).turns as Data[]
    expect(history(originalThread)).toHaveLength(2)
    const [turn] = history(chats.session(current).thread_id!)
    expect(history(chats.session(current).thread_id!)).toHaveLength(1)
    expect(turn.items).toMatchObject([{text:expect.stringContaining('violeta-418')},{text:'Recebi violeta-418'}])
    expect(store.events(0).filter(e=>e.kind==='delivery.delivered')).toMatchObject([
      {target:current,payload:{source:child,delegationId:child.delegationId,turnId:turn.id}},
    ])
  } finally {chats.close();store.close();rmSync(cwd,{recursive:true,force:true})}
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

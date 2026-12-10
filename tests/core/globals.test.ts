import { test, expect, vi } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { command } from '@mirai/contracts'
import { Chats } from '../../apps/service/src/sessions/delegate'
import { Store } from '../../apps/service/src/storage/database'
import { listGlobals, openGlobal } from '../../apps/service/src/globals/sessions'

test('recupera duas globais com identidade, raiz e históricos próprios', async () => {
  const root = mkdtempSync(join(tmpdir(), 'mirai-globals-'))
  vi.stubEnv('MIRAI_WORKSPACE_ROOT',join(root,'workspaces'))
  const file = join(root,'mirai.sqlite')
  let store = new Store(file,'test')
  const executable = resolve('tests/fixtures/codex.mjs')
  let chats = new Chats(store,executable)
  try {
    const a = await openGlobal(chats,command('global.open',{environmentId:'test'}))
    const b = await openGlobal(chats,command('global.open',{environmentId:'test'}))
    expect(a.target.sessionId).not.toBe(b.target.sessionId)
    expect(a.target.workspaceId).toBeUndefined()
    for (const [i,{target}] of [a,b].entries()) await chats.send(command('chat.send',target,{text:'assunto '+i}))
    await expect.poll(()=>store.events(0).filter(e=>e.kind==='turn.completed')).toHaveLength(2)
    chats.close(); store.close()
    store = new Store(file,'test'); chats = new Chats(store,executable)
    expect(listGlobals(chats).globals).toEqual([a,b].map(({target},i)=>({target,title:'Global '+(i+1),cwd:root})))
    for (const [i,{target}] of [a,b].entries()) {
      const app = await chats.connect(chats.session(target))
      expect(await app.history(chats.session(target).thread_id!)).toMatchObject([{items:[{content:[{text:'assunto '+i}]},{text:'assunto '+i}]}])
    }
  } finally {chats.close();store.close();vi.unstubAllEnvs();rmSync(root,{recursive:true,force:true})}
})

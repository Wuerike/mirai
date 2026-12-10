import { afterEach, expect, test, vi } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join,resolve } from 'node:path'
import { command,type Target } from '@mirai/contracts'
import { Store } from '../../apps/service/src/storage/database'
import { dispatch,chatsFor } from '../../apps/service/src/commands'
import { restorePrincipals } from '../../apps/service/src/sessions/restore'
afterEach(()=>vi.unstubAllEnvs())

function setup() {
  const dir=mkdtempSync(join(tmpdir(),'mirai-life-'))
  const file=join(dir,'db')
  vi.stubEnv('MIRAI_WORKSPACE_ROOT',join(dir,'activities'))
  vi.stubEnv('MIRAI_CODEX_PATH',resolve('tests/fixtures/codex.mjs'))
  const env={environmentId:'local'}
  const state={
    store:new Store(file,env.environmentId),
    async create(title:string) { return (await dispatch(state.store,command('workspace.create',env,{title,selection:[]}))).target as Target },
    send(target:Target,text:string) { return dispatch(state.store,command('chat.send',target,{text})) },
    reopen() { chatsFor(state.store).close();state.store.close();state.store=new Store(file,env.environmentId) },
    close() { chatsFor(state.store).close();state.store.close();rmSync(dir,{recursive:true,force:true}) },
  }
  return state
}

test('LIFE-03 arquiva sem restaurar a principal como ativa', async () => {
  const s=setup()
  try {
    const a=await s.create('Investigação'), b=await s.create('Ativa')
    await dispatch(s.store,command('files.create',a,{path:'nota.md'}))
    await dispatch(s.store,command('files.save',a,{path:'nota.md',content:'resultado'}))
    await s.send(a,'histórico')
    await expect.poll(()=>s.store.events(0).filter(e=>e.payload.text==='histórico')).toHaveLength(2)
    await dispatch(s.store,command('workspace.archive',a))
    s.reopen()
    await restorePrincipals(chatsFor(s.store))
    expect(s.store.events(0).filter(e=>e.kind==='provider.restored').map(e=>e.target)).toEqual([b])
    expect((await dispatch(s.store,command('files.read',a,{path:'nota.md'}))).content).toBe('resultado')
    expect(s.store.events(0).filter(e=>e.target.workspaceId===a.workspaceId && e.payload.text==='histórico')).toHaveLength(2)
    await expect(s.send(a,'nova')).rejects.toThrow('arquivada')
  } finally {s.close()}
})

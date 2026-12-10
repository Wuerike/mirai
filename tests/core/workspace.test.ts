import {trackBranch} from '../fixtures/catalog'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, expect, test, vi } from 'vitest'
import { command, type Target } from '@mirai/contracts'
import { dispatch, chatsFor } from '../../apps/service/src/commands'
import { Store } from '../../apps/service/src/storage/database'
afterEach(()=>vi.unstubAllEnvs())

test('WS-07 deriva só a seleção da atividade original', async () => {
  const dir = mkdtempSync(join(tmpdir(),'mirai-source-'))
  vi.stubEnv('MIRAI_WORKSPACE_ROOT',join(dir,'workspaces'))
  vi.stubEnv('MIRAI_CODEX_PATH',resolve('tests/fixtures/codex.mjs'))
  const target = {environmentId:'local'}
  const store = new Store(join(dir,'db'),target.environmentId)
  try {
    const ids = []
    for (const name of ['Site','API']) {
      const path = join(dir,name); execFileSync('git',['init','-q',path])
      trackBranch(path,'origin/main')
      const {id} = await dispatch(store,command('project.save',target,{path,name,reference:'origin/main'}))
      ids.push(id)
    }
    const {id:groupId} = await dispatch(store,command('group.save',target,{name:'Fluxo',projectIds:ids}))
    const group = await dispatch(store,command('group.apply',target,{groupId}))
    const first = await dispatch(store,command('workspace.create',target,{title:'Original',selection:group.selection}))
    const original = first.target as Target
    writeFileSync(join(String(first.path),'nota.md'),'dado privado')
    await dispatch(store,command('chat.send',original,{text:'histórico privado'}))
    await dispatch(store,command('group.save',target,{name:'Fluxo',projectIds:[]}))
    const copy = await dispatch(store,command('workspace.selection',original))
    expect(copy.selection).toEqual(ids.map(projectId=>({projectId,reference:'origin/main'})))
    const final = [{projectId:ids[1],reference:'origin/hotfix'}]
    const second = await dispatch(store,command('workspace.create',target,{title:'Derivada',selection:final}))
    expect((await dispatch(store,command('workspace.selection',second.target as Target))).selection).toEqual(final)
    expect((await dispatch(store,command('workspace.selection',original))).selection).toEqual(copy.selection)
    expect(second.path).not.toBe(first.path)
    expect(readdirSync(String(second.path))).not.toContain('nota.md')
    const threads = chatsFor(store)
    const current = threads.session(second.target as Target)
    expect(current).toMatchObject({cwd:second.path,role:'principal'})
    expect(current.thread_id).not.toBe(threads.session(original).thread_id)
    expect(store.events(0).filter(e=>e.target.workspaceId===current.workspace && e.kind==='chat.message')).toEqual([])
  } finally { chatsFor(store).close();store.close();rmSync(dir,{recursive:true,force:true}) }
})

test('recupera criação interrompida sem duplicar pasta ou principal', async () => {
  const dir = mkdtempSync(join(tmpdir(),'mirai-create-'))
  const root = join(dir,'activities')
  writeFileSync(root,'ocupado')
  vi.stubEnv('MIRAI_WORKSPACE_ROOT',root)
  vi.stubEnv('MIRAI_CODEX_PATH',resolve('tests/fixtures/codex.mjs'))
  let store = new Store(join(dir,'db'),'local')
  const req = command('workspace.create',{environmentId:'local'},{title:'Assunto',selection:[]})
  try {
    await expect(dispatch(store,req)).rejects.toThrow()
    chatsFor(store).close(); store.close()
    rmSync(root)
    store = new Store(join(dir,'db'),'local')
    const first = await dispatch(store,req)
    expect(await dispatch(store,req)).toEqual(first)
    expect(readdirSync(root)).toEqual(['assunto'])
    expect(store.events(0).filter(e=>e.kind==='session.opened')).toHaveLength(1)
    expect((await dispatch(store,command('workspace.selection',first.target as Target))).selection).toEqual([])
  } finally { chatsFor(store).close();store.close();rmSync(dir,{recursive:true,force:true}) }
})

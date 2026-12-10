import {trackBranch} from '../fixtures/catalog'
import { mkdtempSync, rmSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { expect, test, vi } from 'vitest'
import { command, type Target } from '@mirai/contracts'
import { dispatch, chatsFor } from '../../apps/service/src/commands'
import { Store } from '../../apps/service/src/storage/database'

test('PROJ-04 alterar grupo preserva seleção anterior', async () => {
  const root = mkdtempSync(join(tmpdir(),'mirai-group-'))
  vi.stubEnv('MIRAI_WORKSPACE_ROOT',join(root,'activities'))
  vi.stubEnv('MIRAI_CODEX_PATH',resolve('tests/fixtures/codex.mjs'))
  const target = {environmentId:'local'}
  const store = new Store(join(root,'db'),target.environmentId)
  try {
    const ids: string[] = []
    for (const name of ['API','Site']) {
      const path = join(root,name)
      execFileSync('git',['init','-q',path])
      trackBranch(path,'origin/'+name)
      const { id } = await dispatch(store,command('project.save',target,{name,path,reference:'origin/'+name}))
      ids.push(String(id))
    }
    const save = (projectIds: string[]) => dispatch(store,command('group.save',target,{name:'Fluxo',projectIds}))
    const group = await save(ids)
    const read = () => dispatch(store,command('group.apply',target,{groupId:group.id}))
    const first = await read()
    const {target:activity} = await dispatch(store,command('workspace.create',target,{title:'Primeira',selection:first.selection}))
    await save(ids.slice(1))
    expect((await read()).selection).toEqual([{projectId:ids[1],reference:'origin/Site'}])
    const saved = await dispatch(store,command('workspace.selection',activity as Target))
    expect(saved.selection).toEqual([{projectId:ids[0],reference:'origin/API'},{projectId:ids[1],reference:'origin/Site'}])
  } finally { chatsFor(store).close();store.close();vi.unstubAllEnvs(); rmSync(root,{recursive:true,force:true}) }
})

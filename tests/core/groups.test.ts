import { mkdtempSync, rmSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { expect, test } from 'vitest'
import { command } from '@mirai/contracts'
import { dispatch } from '../../apps/service/src/commands'
import { Store } from '../../apps/service/src/storage/database'

test('PROJ-04 alterar grupo preserva seleção anterior', async () => {
  const root = mkdtempSync(join(tmpdir(),'mirai-group-'))
  const target = {environmentId:'local'}
  const store = new Store(join(root,'db'),target.environmentId)
  try {
    const ids: string[] = []
    for (const name of ['API','Site']) {
      const path = join(root,name)
      execFileSync('git',['init','-q',path])
      const { id } = await dispatch(store,command('project.save',target,{name,path,reference:'origin/'+name}))
      ids.push(String(id))
    }
    const save = (projectIds: string[]) => dispatch(store,command('group.save',target,{name:'Fluxo',projectIds}))
    const group = await save(ids)
    const read = () => dispatch(store,command('group.apply',target,{groupId:group.id}))
    const first = await read()
    await save(ids.slice(1))
    expect((await read()).selection).toEqual([{projectId:ids[1],reference:'origin/Site'}])
    expect(first.selection).toEqual([{projectId:ids[0],reference:'origin/API'},{projectId:ids[1],reference:'origin/Site'}])
  } finally { store.close(); rmSync(root,{recursive:true,force:true}) }
})

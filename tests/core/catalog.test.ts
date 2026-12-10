import {trackBranch} from '../fixtures/catalog'
import { mkdtempSync, rmSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { expect, test } from 'vitest'
import { command } from '@mirai/contracts'
import { dispatch } from '../../apps/service/src/commands'
import { Store } from '../../apps/service/src/storage/database'

test('cadastro reabre os clones e referências de cada ambiente', async () => {
  const root = mkdtempSync(join(tmpdir(), 'mirai-catalog-'))
  try {
    for (const id of ['linux', 'outro']) {
      const path = join(root, id)
      execFileSync('git', ['init', '-q', path])
      let store = new Store(join(root, id+'.sqlite'), id)
      trackBranch(path,'origin/'+id)
      const entry = { name: 'API', path, reference: 'origin/'+id }
      try {
        const saved = await dispatch(store, command('project.save', {environmentId:id}, entry))
        store.close()
        store = new Store(join(root,id+'.sqlite'),id)
        expect((await dispatch(store,command('catalog.list',{environmentId:id}))).projects)
          .toEqual([{id:saved.id, environmentId:id, ...entry,name:id}])
      } finally { store.close() }
    }
  } finally { rmSync(root,{recursive:true,force:true}) }
})

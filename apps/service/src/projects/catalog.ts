import { randomUUID } from 'node:crypto'
import { realpathSync } from 'node:fs'
import { isAbsolute } from 'node:path'
import { nativeTools } from '../environment/native'
import { execFileSync } from 'node:child_process'
import type { Command } from '@mirai/contracts'
import type { Store } from '../storage/database'
import { textField } from '../sessions/delegate'

export function initCatalog(store: Store) {
  store.sql.exec(`CREATE TABLE IF NOT EXISTS projects (
    id TEXT PRIMARY KEY, name TEXT NOT NULL, path TEXT NOT NULL UNIQUE, reference TEXT NOT NULL
  )`)
}

export function catalog(store: Store) {
  initCatalog(store)
  return { projects: store.sql.prepare('SELECT *, ? AS environmentId FROM projects ORDER BY name,id').all(store.environmentId) }
}

export function saveProject(store: Store, request: Command) {
  initCatalog(store)
  return store.once(request, () => {
    const name = textField(request.payload.name, 'Nome')
    const reference = textField(request.payload.reference, 'Referência')
    const raw = textField(request.payload.path, 'Caminho')
    if (!isAbsolute(raw)) throw Error('Informe o caminho absoluto do clone')
    const path = realpathSync(raw)
    const top = execFileSync(nativeTools().git, ['-C',path,'rev-parse','--show-toplevel'], {encoding:'utf8'}).trimEnd()
    if (realpathSync(top) !== path) throw Error('Informe a raiz do clone Git')
    const existing = store.sql.prepare('SELECT id FROM projects WHERE path=?').get(path)
    const id = String(existing?.id ?? randomUUID())
    store.sql.prepare(`INSERT INTO projects VALUES (?,?,?,?) ON CONFLICT(path)
      DO UPDATE SET name=excluded.name, reference=excluded.reference`).run(id,name,path,reference)
    return {id}
  })
}

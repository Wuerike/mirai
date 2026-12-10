import { randomUUID } from 'node:crypto'
import type { Command } from '@mirai/contracts'
import type { Store } from '../storage/database'
import { textField } from '../sessions/delegate'
import { initCatalog } from './catalog'

function initGroups(store: Store) {
  initCatalog(store)
  store.sql.exec(`CREATE TABLE IF NOT EXISTS project_groups (id TEXT PRIMARY KEY, name TEXT NOT NULL UNIQUE);
    CREATE TABLE IF NOT EXISTS group_projects (group_id TEXT REFERENCES project_groups, project_id TEXT REFERENCES projects,
    PRIMARY KEY(group_id,project_id))`)
}

export function groups(store: Store) {
  initGroups(store)
  return store.sql.prepare('SELECT * FROM project_groups ORDER BY name').all()
}

export function saveGroup(store: Store, request: Command) {
  initGroups(store)
  return store.once(request, () => {
    const name = textField(request.payload.name,'Grupo')
    const ids = request.payload.projectIds
    if (!Array.isArray(ids) || !ids.every(id => typeof id === 'string')) throw Error('Seleção de projetos inválida')
    const row = store.sql.prepare('SELECT id FROM project_groups WHERE name=?').get(name)
    const id = String(row?.id ?? randomUUID())
    if (!row) store.sql.prepare('INSERT INTO project_groups VALUES(?,?)').run(id,name)
    store.sql.prepare('DELETE FROM group_projects WHERE group_id=?').run(id)
    const insert = store.sql.prepare('INSERT INTO group_projects VALUES(?,?)')
    for (const project of ids) insert.run(id,project)
    return {id}
  })
}

export function applyGroup(store: Store, request: Command) {
  initGroups(store)
  const id = textField(request.payload.groupId,'Grupo')
  if (!store.sql.prepare('SELECT id FROM project_groups WHERE id=?').get(id)) throw Error('Grupo desconhecido')
  return { selection: store.sql.prepare(`SELECT project_id AS projectId, reference FROM group_projects
    JOIN projects ON projects.id=project_id WHERE group_id=? ORDER BY group_projects.rowid`).all(id) }
}

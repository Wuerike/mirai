import type { Command } from '@mirai/contracts'
import type { Store } from '../storage/database'
import type { Chats } from '../sessions/delegate'

export function initArchive(store: Store) {
  store.sql.exec('CREATE TABLE IF NOT EXISTS archived_workspaces (workspace_id TEXT PRIMARY KEY, archived_at INTEGER NOT NULL)')
}

export function archived(store: Store, workspace: string) {
  return !!store.sql.prepare('SELECT 1 FROM archived_workspaces WHERE workspace_id=?').get(workspace)
}

export function markArchived(store:Store, req:Command) {
  const id = req.target.workspaceId ?? ''
  if (!store.sql.prepare('SELECT id FROM workspaces WHERE id=? AND ready=1').get(id)) throw Error('Atividade desconhecida')
  const time = Date.now()
  const inserted = store.sql.prepare('INSERT OR IGNORE INTO archived_workspaces VALUES(?,?)').run(id,time)
  if (inserted.changes) store.append(req,'workspace.archived',{time})
}

export function archiveWorkspace(chats:Chats, req:Command) {
  const result = chats.store.once(req,()=>{markArchived(chats.store,req);return {archived:true}})
  chats.disconnectWorkspace(req.target.workspaceId!)
  return result
}

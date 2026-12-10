import { randomUUID } from 'node:crypto'
import { isRecord, type Command } from '@mirai/contracts'
import type { Store } from '../storage/database'
import { textField } from '../sessions/delegate'

export function initWorktrees(store:Store) {
  store.sql.exec(`CREATE TABLE IF NOT EXISTS worktrees (
    id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL, project_id TEXT NOT NULL,
    UNIQUE(workspace_id,project_id), FOREIGN KEY(workspace_id,project_id) REFERENCES inclusions
  )`)
}

export function insertSelection(store:Store, workspace:string, selection:unknown) {
  if (!Array.isArray(selection)) throw Error('Seleção inválida')
  const insert = store.sql.prepare(`INSERT INTO inclusions(workspace_id,project_id,reference) VALUES(?,?,?)
    ON CONFLICT(workspace_id,project_id) DO NOTHING`)
  for (const entry of selection) {
    if (!isRecord(entry)) throw Error('Projeto inválido')
    insert.run(workspace,textField(entry.projectId,'Projeto'),textField(entry.reference,'Referência'))
  }
}

export function startPending(store:Store, workspaceId:string, operationId:string) {
  const pending = store.sql.prepare("SELECT project_id FROM inclusions WHERE workspace_id=? AND state='pending'").all(workspaceId)
  for (const row of pending) {
    const projectId = String(row.project_id)
    store.transaction(()=>{
      const claimed = store.sql.prepare("UPDATE inclusions SET state='Preparando' WHERE workspace_id=? AND project_id=? AND state='pending'").run(workspaceId,projectId)
      if (!claimed.changes) return
      const worktreeId = randomUUID()
      store.sql.prepare('INSERT INTO worktrees(id,workspace_id,project_id) VALUES(?,?,?)').run(worktreeId,workspaceId,projectId)
      store.append({operationId,target:{environmentId:store.environmentId,workspaceId,projectId,worktreeId}},'worktree.started',{})
    })
  }
}

export function addProjects(store:Store,req:Command) {
  const workspace = textField(req.target.workspaceId,'Atividade')
  const result = store.once(req,()=>{
    if (!store.sql.prepare('SELECT id FROM workspaces WHERE id=? AND ready=1').get(workspace)) throw Error('Atividade desconhecida')
    insertSelection(store,workspace,req.payload.selection)
    return {workspaceId:workspace}
  })
  startPending(store,workspace,req.operationId)
  return result
}

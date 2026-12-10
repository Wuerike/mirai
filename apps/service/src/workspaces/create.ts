import { randomUUID } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync, lstatSync, unlinkSync } from 'node:fs'
import { join } from 'node:path'
import { sessionAccessMode, type Command, type Target } from '@mirai/contracts'
import type { Store } from '../storage/database'
import { sessionProvider } from '../providers/router'
import { Chats, textField } from '../sessions/delegate'
import { recordOwnership } from '../lifecycle/removeActivityDisk'
import { initCatalog } from '../projects/catalog'
import { activityFolder, workspaceRoot } from './folder'

import { recordGlobalCreation } from '../globals/createWorkspace'
import { initWorktrees, insertSelection, startPending } from '../worktrees/prepare'

export function initWorkspaces(store: Store) {
  initCatalog(store)
  store.sql.exec(`CREATE TABLE IF NOT EXISTS workspaces (id TEXT PRIMARY KEY, title TEXT NOT NULL, root TEXT NOT NULL,
    path TEXT UNIQUE, ready INTEGER NOT NULL DEFAULT 0, operation TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS inclusions (workspace_id TEXT NOT NULL REFERENCES workspaces,project_id TEXT NOT NULL REFERENCES projects,
      reference TEXT NOT NULL,state TEXT NOT NULL DEFAULT 'pending',PRIMARY KEY(workspace_id,project_id));`)
  initWorktrees(store)
}

export function workspaceSelection(store: Store, req: Command) {
  initWorkspaces(store)
  const id = textField(req.target.workspaceId,'Atividade')
  if (!store.sql.prepare('SELECT id FROM workspaces WHERE id=? AND ready=1').get(id)) throw Error('Atividade desconhecida')
  const principal=store.sql.prepare("SELECT provider,accessMode FROM chat_sessions WHERE workspace=? AND role='principal'").get(id)
  return {...principal,selection:store.sql.prepare('SELECT project_id AS projectId,reference FROM inclusions WHERE workspace_id=? ORDER BY rowid').all(id) }
}

export function listWorkspaces(store: Store) {
  initWorkspaces(store)
  return { workspaces:store.sql.prepare('SELECT id,title,path FROM workspaces WHERE ready=1 ORDER BY rowid').all() }
}

function ownedFolder(path: string, id: string) {
  if (!lstatSync(path,{throwIfNoEntry:false})?.isDirectory()) return false
  const marker = join(path,'.mirai-reserva')
  return lstatSync(marker,{throwIfNoEntry:false})?.isFile() && readFileSync(marker,'utf8') === id
}

function finishCreation(chats: Chats, id: string) {
  const store = chats.store
  const row = store.sql.prepare('SELECT * FROM workspaces WHERE id=?').get(id)!
  let path = row.path && String(row.path)
  if (!row.ready) {
    if (!path || !ownedFolder(String(path),id)) {
      mkdirSync(String(row.root),{recursive:true,mode:0o700})
      for (;;) {
        path = activityFolder(String(row.root),String(row.title),false,candidate =>
          !!store.sql.prepare('SELECT id FROM workspaces WHERE path=? AND id<>?').get(candidate,id))
        store.sql.prepare('UPDATE workspaces SET path=? WHERE id=?').run(path,id)
        try { mkdirSync(path,{mode:0o700}); break }
        catch (err) { if ((err as NodeJS.ErrnoException).code !== 'EEXIST') throw err }
      }
      writeFileSync(join(path,'.mirai-reserva'),id,{flag:'wx',mode:0o600})
    }
    const cwd = String(path)
    store.transaction(() => {
      const target = {environmentId:store.environmentId,workspaceId:id}
      const req = {version:1 as const,target,action:'workspace.create',operationId:String(row.operation),payload:{}}
      const operation = store.sql.prepare('SELECT request FROM operations WHERE id=?').get(row.operation)
      const source: Command = JSON.parse(String(operation!.request))
      const principal=chats.createPrincipal({...req,payload:{provider:source.payload.provider,accessMode:source.payload.accessMode}},id,cwd)
      store.append({...req,target:principal.target},'workspace.created',{title:row.title,path:cwd})
      if (source.action === 'global.create') recordGlobalCreation(chats,source,principal.target)
      recordOwnership(store,id,cwd)
      store.sql.prepare('UPDATE workspaces SET ready=1 WHERE id=?').run(id)
    })
    unlinkSync(join(cwd,'.mirai-reserva'))
  }
  startPending(store,id,String(row.operation))
  const principal = store.sql.prepare("SELECT id,conversation FROM chat_sessions WHERE workspace=? AND role='principal'").get(id)!
  const target: Target = {environmentId:store.environmentId,workspaceId:id,sessionId:String(principal.id),conversationId:String(principal.conversation)}
  return {target,path:String(path)}
}

export function recoverWorkspaces(chats: Chats) {
  initWorkspaces(chats.store)
  for (const row of chats.store.sql.prepare('SELECT id FROM workspaces WHERE ready=0').all()) {
    try { finishCreation(chats,String(row.id)) }
    catch (err) { console.error('Falha ao recuperar atividade %s: %s',row.id,String(err)) }
  }
}

export async function createWorkspace(chats: Chats, req: Command) {
  const store = chats.store
  initWorkspaces(store)
  const {id} = store.once(req,() => {
    sessionProvider(req.payload.provider)
    sessionAccessMode(req.payload.accessMode,'workspace-write')
    const title = textField(req.payload.title,'Título')
    const id = randomUUID()
    store.sql.prepare('INSERT INTO workspaces(id,title,root,operation) VALUES(?,?,?,?)').run(id,title,workspaceRoot(),req.operationId)
    insertSelection(store,id,req.payload.selection)
    return {id}
  })
  const result = finishCreation(chats,String(id))
  await chats.connect(chats.session(result.target))
  return result
}

export function renameWorkspace(store: Store, req: Command) {
  return store.once(req,() => {
    const id = textField(req.target.workspaceId,'Atividade')
    const title = textField(req.payload.title,'Título')
    const updated = store.sql.prepare('UPDATE workspaces SET title=? WHERE id=? AND ready=1').run(title,id)
    if (!updated.changes) throw Error('Atividade desconhecida')
    store.append(req,'workspace.renamed',{title})
    return {title}
  })
}

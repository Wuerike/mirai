import { appError } from "@mirai/contracts"
import { randomUUID } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync, lstatSync, unlinkSync } from 'node:fs'
import { join } from 'node:path'
import { sessionAccessMode, type Command } from '@mirai/contracts'
import type { Store } from '../storage/database'
import { type Chats, textField } from '../sessions/chats'
import {initialSessionConfiguration} from '../sessions/catalog'
import { recordOwnership } from '../lifecycle/removeActivityDisk'
import { initCatalog } from '../projects/catalog'
import { activityFolder, prepareWorkspaceRoot, verifyDirectoryWrite } from './folder'

import { initWorktrees, insertSelection, startPending, validateSelection } from '../worktrees/prepare'

export function initWorkspaces(store: Store) {
  initCatalog(store)
  store.sql.exec(`CREATE TABLE IF NOT EXISTS workspaces (id TEXT PRIMARY KEY, title TEXT NOT NULL, root TEXT NOT NULL,
    path TEXT UNIQUE, ready INTEGER NOT NULL DEFAULT 0, operation TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS inclusions (workspace_id TEXT NOT NULL REFERENCES workspaces,project_id TEXT NOT NULL REFERENCES projects,
      reference TEXT NOT NULL,state TEXT NOT NULL DEFAULT 'pending',PRIMARY KEY(workspace_id,project_id));`)
  initWorktrees(store)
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

function finishCreation(chats: Chats, id: string, request: Command) {
  const {store}=chats
  const row = store.sql.prepare('SELECT * FROM workspaces WHERE id=?').get(id)!
  const target = {environmentId:store.environmentId,workspaceId:id}
  let path = row.path && String(row.path)
  if (!row.ready) {
    if (!path || !ownedFolder(String(path),id)) {
      prepareWorkspaceRoot(String(row.root))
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
    verifyDirectoryWrite(cwd)
    store.transaction(() => {
      const {target:initialSession}=chats.insertSession(request,id,cwd)
      store.append({...request,target},'workspace.created',{title:row.title,path:cwd,initialSession})
      recordOwnership(store,id,cwd)
      store.sql.prepare('UPDATE workspaces SET ready=1 WHERE id=?').run(id)
    })
    unlinkSync(join(cwd,'.mirai-reserva'))
  }
  startPending(store,id,String(row.operation))
  return {target,path:String(path)}
}

export function recoverWorkspaces(chats: Chats) {
  const {store}=chats
  initWorkspaces(store)
  for (const row of store.sql.prepare('SELECT w.id,o.request FROM workspaces w JOIN operations o ON o.id=w.operation WHERE w.ready=0').all()) {
    try { finishCreation(chats,String(row.id),JSON.parse(String(row.request))) }
    catch (err) { console.error('Falha ao recuperar atividade %s: %s',row.id,String(err)) }
  }
}

export async function createWorkspace(chats: Chats, req: Command) {
  const {store}=chats
  initWorkspaces(store)
  const previous=store.receipt(req)
  if(previous)return finishCreation(chats,String(previous.id),req)
  sessionAccessMode(req.payload.accessMode,'full-access')
  initialSessionConfiguration(req.payload)
  const title = textField(req.payload.title,'Título')
  const selection=await validateSelection(store,req.payload.selection)
  const {id} = store.once(req,() => {
    const root=prepareWorkspaceRoot()
    const id = randomUUID()
    store.sql.prepare('INSERT INTO workspaces(id,title,root,operation) VALUES(?,?,?,?)').run(id,title,root,req.operationId)
    insertSelection(store,id,selection)
    return {id}
  })
  return finishCreation(chats,String(id),req)
}

export function renameWorkspace(store: Store, req: Command) {
  return store.once(req,() => {
    const id = textField(req.target.workspaceId,'Atividade')
    const title = textField(req.payload.title,'Título')
    const updated = store.sql.prepare('UPDATE workspaces SET title=? WHERE id=? AND ready=1').run(title,id)
    if (!updated.changes) throw appError('unknownActivity')
    store.append(req,'workspace.renamed',{title})
    return {title}
  })
}

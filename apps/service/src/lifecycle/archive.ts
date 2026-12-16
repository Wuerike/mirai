import { appError } from "@mirai/contracts"
import { randomUUID } from 'node:crypto'
import type { Command } from '@mirai/contracts'
import type { Store } from '../storage/database'
import type { Chats } from '../sessions/chats'
import { endWorkspaceTerminals, openTerminals } from '../environment/terminal'
import { adoptLegacyFolder } from './removeActivityDisk'
import { archivePreview } from './archivePreview'

export function initArchive(store:Store) {
  store.sql.exec('CREATE TABLE IF NOT EXISTS archived_workspaces (workspace_id TEXT PRIMARY KEY, archived_at INTEGER NOT NULL)')
  const columns=store.sql.prepare('PRAGMA table_info(archived_workspaces)').all().map(c=>c.name)
  if(!columns.includes('expires_at'))store.sql.exec('ALTER TABLE archived_workspaces ADD COLUMN expires_at INTEGER')
  if(!columns.includes('generation'))store.sql.exec('ALTER TABLE archived_workspaces ADD COLUMN generation TEXT')
  store.sql.exec("UPDATE archived_workspaces SET generation=lower(hex(randomblob(16))) WHERE generation IS NULL")
}
export function archiveState(store:Store,id:string){
  if(!store.sql.prepare("SELECT 1 FROM sqlite_master WHERE name='archived_workspaces'").get())return undefined
  return store.sql.prepare('SELECT archived_at AS archivedAt,expires_at AS expiresAt,generation FROM archived_workspaces WHERE workspace_id=?').get(id)
}
export function archived(store:Store,workspace:string){return !!archiveState(store,workspace)}

export function markArchived(store:Store,req:Command) {
  const id=req.target.workspaceId ?? ''
  const existing=archiveState(store,id)
  if(existing)return existing
  if (openTerminals(store,req.target).some(terminal=>terminal.managed)) throw appError('theTerminalIsStillRunning')
  const days=req.payload.days ?? 15, time=Date.now()
  if(typeof days!=='number' || !Number.isInteger(days) || days<1 || !Number.isSafeInteger(time+days*86400000) || time+days*86400000>8.64e15)throw appError('enterAPositiveWholeNumberOfDays')
  const preview=archivePreview(store,{environmentId:store.environmentId,workspaceId:id})
  if((preview.issues.length || req.payload.token!==undefined) && req.payload.token!==preview.token)throw appError('reviewTheCurrentPendingItemsAndConfirmArchiving')
  adoptLegacyFolder(store,id)
  const generation=randomUUID(),expiresAt=time+days*86400000
  store.sql.prepare('INSERT INTO archived_workspaces(workspace_id,archived_at,expires_at,generation) VALUES(?,?,?,?)').run(id,time,expiresAt,generation)
  store.append(req,'workspace.archived',{time,expiresAt,generation})
  return {archivedAt:time,expiresAt,generation}
}

const stopping=new WeakMap<Store,Map<string,Promise<void>>>()
export async function finishArchive(chats:Chats,id:string) {
  const store=chats.store
  if(!archived(store,id))return
  let jobs=stopping.get(store)
  if(!jobs){jobs=new Map();stopping.set(store,jobs)}
  const previous=jobs.get(id)
  if(previous)return previous
  chats.disconnectWorkspace(id)
  const job=endWorkspaceTerminals(store,id)
  jobs.set(id,job)
  try{await job}finally{jobs.delete(id)}
}
export async function archiveWorkspace(chats:Chats,req:Command) {
  const result=chats.store.once(req,()=>({...markArchived(chats.store,req),archived:true}))
  if(result.generation===archiveState(chats.store,req.target.workspaceId!)?.generation)await finishArchive(chats,req.target.workspaceId!)
  return result
}
export function restoreWorkspace(store:Store,req:Command) {
  const id=req.target.workspaceId ?? ''
  return store.once(req,()=>{
    const state=archiveState(store,id)
    if(!state || req.payload.generation!==state.generation || stopping.get(store)?.has(id))throw appError('archiveStateChanged')
    if(store.sql.prepare("SELECT 1 FROM sqlite_master WHERE name='workspace_deletions'").get() &&
       store.sql.prepare('SELECT 1 FROM workspace_deletions WHERE workspace=?').get(id))throw appError('deletionInProgress')
    store.sql.prepare('DELETE FROM archived_workspaces WHERE workspace_id=?').run(id)
    store.append(req,'workspace.restored',{})
    return {archived:false}
  })
}

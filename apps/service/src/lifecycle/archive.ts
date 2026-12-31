import { appError, parseCommand, validArchiveDays } from "@mirai/contracts"
import { randomUUID } from 'node:crypto'
import type { Command } from '@mirai/contracts'
import type { Store } from '../storage/database'
import type { Chats } from '../sessions/chats'
import { endWorkspaceTerminals, hasWorkspaceProcess } from '../environment/terminal'
import { adoptLegacyFolder } from './removeActivityDisk'
import {deletionProgress,recordDeletionFailure} from './deletionStatus'
import { archivePreview } from './archivePreview'

export function initArchive(store:Store) {
  store.sql.exec('CREATE TABLE IF NOT EXISTS archived_workspaces (workspace_id TEXT PRIMARY KEY, archived_at INTEGER NOT NULL, expires_at INTEGER, generation TEXT)')
}
export function archiveState(store:Store,id:string){
  if(!store.sql.prepare("SELECT 1 FROM sqlite_master WHERE name='archived_workspaces'").get())return undefined
  return store.sql.prepare('SELECT archived_at AS archivedAt,expires_at AS expiresAt,generation FROM archived_workspaces WHERE workspace_id=?').get(id)
}
export function archived(store:Store,workspace:string){return !!archiveState(store,workspace)}

export function markArchived(store:Store,req:Command) {
  const id=req.target.workspaceId ?? ''
  const existing=archiveState(store,id)
  if(req.payload.generation!==undefined&&req.payload.generation!==existing?.generation)throw appError('archiveStateChanged')
  if(existing){
    if(deletionProgress(store,id,existing.generation).deleting)throw appError('deletionInProgress')
    if(req.payload.token!==undefined)throw appError('archiveStateChanged')
    return existing
  }
  const days=req.payload.days ?? 15, time=Date.now()
  if(!validArchiveDays(days,time))throw appError('enterAPositiveWholeNumberOfDays')
  const preserveFiles=req.action==='workspace.archive'&&req.payload.preserveFiles===true
  const preview=archivePreview(store,{environmentId:store.environmentId,workspaceId:id},preserveFiles)
  if((preserveFiles || preview.issues.length || req.payload.token!==undefined) && req.payload.token!==preview.token)throw appError('reviewTheCurrentPendingItemsAndConfirmArchiving')
  if(!preserveFiles)adoptLegacyFolder(store,id)
  const generation=randomUUID(),expiresAt=preserveFiles?null:time+days*86400000
  store.sql.prepare('INSERT INTO archived_workspaces(workspace_id,archived_at,expires_at,generation) VALUES(?,?,?,?)').run(id,time,expiresAt,generation)
  store.append(req,'workspace.archived',{time,expiresAt,generation,...preserveFiles&&{preserveFiles}})
  return {archivedAt:time,expiresAt,generation}
}

const stopping=new WeakMap<Store,Map<string,Promise<void>>>()
export function archiveStatus(store:Store,request:Command){
  const id=request.target.workspaceId??''
  if(!store.sql.prepare('SELECT 1 FROM workspaces WHERE id=? AND ready=1').get(id))throw appError('activityUnavailable')
  const state=archiveState(store,id)
  const {deleting,deletionFailed}=deletionProgress(store,id,state?.generation)
  const status={...state,deleting,...deletionFailed&&{deletionFailed},archived:!!state,stopping:!!stopping.get(store)?.has(id),processes:!!state&&hasWorkspaceProcess(store,id)}
  const {action,operationId,payload}=request.payload
  if(action===undefined&&operationId===undefined&&payload===undefined)return status
  if(!['workspace.archive','workspace.restore','memory.generate','memory.approve','memory.dismiss'].includes(String(action)))
    throw appError('invalidOperation')
  const original=parseCommand({...request,action,operationId,payload})
  const applied=!!store.receipt(original)
  if(!applied)return {...status,applied,superseded:false}
  if(original.action.startsWith('memory.')&&original.payload.generation!==undefined)
    return {...status,applied,superseded:state?.generation!==original.payload.generation}
  // A second archive after a restore has a new generation, even if both states read "archived".
  const last=store.sql.prepare(`SELECT operation_id FROM events WHERE json_extract(target,'$.workspaceId')=?
    AND kind IN ('workspace.archived','workspace.restored') ORDER BY sequence DESC LIMIT 1`).get(id)
  return {...status,applied,superseded:last?.operation_id!==operationId}
}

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
    recordDeletionFailure(store,id)
    return {archived:false}
  })
}

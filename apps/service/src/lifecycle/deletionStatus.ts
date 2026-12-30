import {appError,type Command} from '@mirai/contracts'
import type {Store} from '../storage/database'

const failures=new WeakMap<Store,Map<string,string>>()

export function recordDeletionFailure(store:Store,id:string,generation?:string){
  let entries=failures.get(store)
  if(!generation){entries?.delete(id);return}
  if(!entries){entries=new Map();failures.set(store,entries)}
  entries.set(id,generation)
}

export function deletionProgress(store:Store,id:string,generation:unknown){
  const row=store.sql.prepare("SELECT 1 FROM sqlite_master WHERE name='workspace_deletions'").get()&&
    store.sql.prepare('SELECT generation,step FROM workspace_deletions WHERE workspace=?').get(id)
  const failed=!!generation&&failures.get(store)?.get(id)===generation
  return {deleting:!!row,step:row?.step,deletionFailed:failed}
}

// Never start, resume or schedule a deletion while checking its result.
export function deletionStatus(store:Store,req:Command){
  const id=req.target.workspaceId,generation=req.payload.generation
  if(!id||typeof generation!=='string'||!generation.trim())throw appError('selectTheArchiveToDelete')
  if(store.sql.prepare("SELECT 1 FROM sqlite_master WHERE name='deleted_workspaces'").get()&&
    store.sql.prepare('SELECT 1 FROM deleted_workspaces WHERE workspace=? AND generation=?').get(id,generation))
    return {status:'deleted'}
  if(!store.sql.prepare('SELECT 1 FROM archived_workspaces WHERE workspace_id=? AND generation=?').get(id,generation))
    return {status:'changed'}
  const {deleting,step,deletionFailed}=deletionProgress(store,id,generation)
  return {status:deleting?'pending':'unchanged',...deleting&&{step},...deletionFailed&&{failed:true}}
}

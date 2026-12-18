import { appError } from "@mirai/contracts"
import { createHash } from 'node:crypto'
import type { Command } from '@mirai/contracts'
import type { Store } from '../storage/database'
import { activityFiles } from './files'

const pending=new WeakMap<Store,Map<string,Promise<unknown>>>()
function digest(value:string) {return createHash('sha256').update(value).digest('hex')}

function draftTable(store:Store) {
  store.sql.exec(`CREATE TABLE IF NOT EXISTS file_drafts(
    workspace_id TEXT NOT NULL REFERENCES workspaces ON DELETE CASCADE, worktree_id TEXT NOT NULL, path TEXT NOT NULL,
    revision INTEGER NOT NULL, base TEXT NOT NULL, content TEXT, operation TEXT NOT NULL, PRIMARY KEY(workspace_id,worktree_id,path))`)
}

/** The files of an activity holding a draft that differs from what was last saved. */
export function listDrafts(store:Store, req:Command) {
  if(!req.target.workspaceId) throw appError('invalidActivity')
  draftTable(store)
  const rows=store.sql.prepare('SELECT worktree_id,path FROM file_drafts WHERE workspace_id=? AND content IS NOT NULL').all(req.target.workspaceId)
  return {drafts:rows.map(row=>({worktreeId:String(row.worktree_id),path:String(row.path)}))}
}

export async function fileDraft(store:Store, req:Command) {
  const {workspaceId,worktreeId}=req.target, path=req.payload.path
  if(!workspaceId || typeof path!=='string' || !path) throw appError('invalidFile')
  const key=[workspaceId,worktreeId ?? '',path]
  draftTable(store)
  let queue=pending.get(store)
  if(!queue){queue=new Map();pending.set(store,queue)}
  const id=JSON.stringify(key)
  const job=(queue.get(id) ?? Promise.resolve()).catch(()=>{}).then(async()=>{
    let missing:string|undefined
    const disk=await activityFiles(store,{...req,action:'files.read'}).catch((error:NodeJS.ErrnoException)=>{
      if(error.code!=='ENOENT'||req.action==='draft.save')throw error
      missing=error.message
      return {content:'',path}
    })
    const saved=String(disk.content), hash=missing?'missing':digest(saved)
    const row=store.sql.prepare('SELECT revision,base,content,operation FROM file_drafts WHERE workspace_id=? AND worktree_id=? AND path=?').get(...key)
    const revision=Number(row?.revision ?? 0)
    if(req.action==='draft.read') {
      const dirty=row?.content!=null
      if(missing&&!dirty)throw Error(missing)
      return {revision,base:dirty ? row.base : hash,content:row?.content ?? saved,saved,dirty,path:disk.path,
        diskBase:hash,...missing&&{missing},conflict:dirty && (!!missing || row.base!==hash && row.content!==saved)}
    }
    if(row?.operation===req.operationId) return {revision,base:row.base,dirty:row.content!=null}
    if(req.payload.revision!==revision) throw appError('theDraftRevisionChanged')
    let base:string, content:string|null
    if(req.action==='draft.save') {
      if(typeof row?.content!=='string') throw appError('noDraftToSave')
      if(hash!==row.base && saved!==row.content) throw appError('theFileChangedOnDiskYourDraftWas')
      if(saved!==row.content) await activityFiles(store,{...req,action:'files.replace',payload:{path,content:row.content,expectedContent:saved}})
      base=digest(row.content);content=null
    } else {
      if(typeof req.payload.content!=='string' || typeof req.payload.base!=='string') throw appError('invalidDraft')
      base=typeof row?.content==='string' ? String(row.base) : req.payload.base
      content=req.payload.discard===true||(!missing&&req.payload.content===saved) ? null : req.payload.content
    }
    store.sql.prepare(`INSERT INTO file_drafts VALUES(?,?,?,?,?,?,?) ON CONFLICT(workspace_id,worktree_id,path) DO UPDATE SET
      revision=excluded.revision,base=excluded.base,content=excluded.content,operation=excluded.operation`).run(...key,revision+1,base,content,req.operationId)
    return {revision:revision+1,base,dirty:content!==null,...missing&&{missing}}
  })
  queue.set(id,job)
  try{return await job}finally{if(queue.get(id)===job)queue.delete(id)}
}

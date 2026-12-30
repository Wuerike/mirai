import {createHash} from 'node:crypto'
import {lstat,readdir} from 'node:fs/promises'
import {join} from 'node:path'
import {appError,ApplicationError,isInside,type Command,type Target} from '@mirai/contracts'
import type {Store} from '../storage/database'
import {areaOf,resolveInside} from './files'

// Check the entire subtree before undo. A write inside a nested file does not touch the root mtime.
// Do not follow links or retain the names or contents of individual children in the receipt.
export async function transferVersion(full:string){
  const hash=createHash('sha256')
  async function visit(path:string){
    const info=await lstat(path,{bigint:true})
    hash.update([info.dev,info.ino,info.birthtimeNs,info.ctimeNs,info.mtimeNs,info.mode,info.size].join(':')+';')
    if(info.isDirectory())for(const name of (await readdir(path)).sort()){
      hash.update(JSON.stringify(name))
      await visit(join(path,name))
    }
  }
  await visit(full)
  return hash.digest('hex')
}

export function ensureNoDrafts(store:Store,target:Target,paths:string[]){
  if(!target.workspaceId||!store.sql.prepare("SELECT 1 FROM sqlite_master WHERE name='file_drafts'").get())return
  const drafts=store.sql.prepare('SELECT path FROM file_drafts WHERE workspace_id=? AND worktree_id=? AND content IS NOT NULL')
    .all(target.workspaceId,target.worktreeId??'')
  if(drafts.some(row=>paths.some(path=>isInside(String(row.path),path))))throw appError('treeDraftPending')
}

export async function checkVersions(store:Store,{target,payload}:Command,paths:string[]){
  const expected=payload.expectedIdentities
  if(expected===undefined)return
  if(!Array.isArray(expected)||expected.length!==paths.length)throw appError('treeItemChanged')
  const area=await areaOf(store,target)
  for(const [i,path] of paths.entries()){
    const {full}=await resolveInside(area,path)
    if(await transferVersion(full)!==expected[i])throw appError('treeItemChanged')
  }
}

export function transferFailure(error:unknown){
  if(error instanceof ApplicationError)return error
  const code=(error as NodeJS.ErrnoException)?.code
  if(code==='EEXIST'||code==='ENOTEMPTY')return appError('anItemWithThatNameAlreadyExists')
  if(code==='ENOSPC'||code==='EDQUOT')return appError('treeStorageFull')
  if(code==='EACCES'||code==='EPERM'||code==='EROFS')return appError('treeAccessDenied')
  if(code==='ENOENT'||code==='ENOTDIR')return appError('treeFolderMissing')
  if(code==='ENAMETOOLONG'||code==='EINVAL')return appError('invalidName')
  return appError('treeTransferStopped')
}

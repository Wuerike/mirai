import { appError } from "@mirai/contracts"
import type { Store } from '../storage/database'
import type { Command } from '@mirai/contracts'
import { readyCheckout } from './files'

const editors=new WeakMap<Store,Map<string,{workspace?:string;project?:string;tree:string;path:string;owner:object}>>()

export function filesInUse(store:Store,id:string) {
  return [...(editors.get(store)?.values() ?? [])].find(file=>file.tree===id)?.path
}
export function releaseFiles(store:Store,owner:object) {
  const files=editors.get(store)
  if (files) for(const [id,file] of files) if(file.owner===owner) files.delete(id)
}
export function holdFile(store:Store,req:Command,owner:object) {
  const key=req.payload.editorId
  if(typeof key!=='string' || !key) throw appError('invalidEditor')
  let files=editors.get(store)
  if (!files) {files=new Map();editors.set(store,files)}
  const existing=files.get(key)
  if(existing && (existing.owner!==owner || existing.tree!==req.target.worktreeId ||
    existing.workspace!==req.target.workspaceId || existing.project!==req.target.projectId ||
    req.payload.path!==undefined && existing.path!==(req.payload.path||'checkout'))) throw appError('editorBelongsToADifferentTarget')
  if(req.action==='files.held')return {held:!!existing}
  if(req.action==='files.release') files.delete(key)
  else {
    readyCheckout(store,req.target)
    if(typeof req.payload.path!=='string') throw appError('invalidPath')
    files.set(key,{owner,workspace:req.target.workspaceId,project:req.target.projectId,tree:req.target.worktreeId!,path:req.payload.path || 'checkout'})
  }
  return {}
}

export function openFilePaths(store:Store,tree:string) {
  return Array.from(editors.get(store)?.values() ?? []).filter(file=>file.tree===tree).map(file=>file.path)
}

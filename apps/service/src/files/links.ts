import { ApplicationError, appError } from "@mirai/contracts"
import {isAbsolute,relative as relativePath,resolve,sep} from 'node:path'
import {fileURLToPath} from 'node:url'
import type {Command,Target} from '@mirai/contracts'
import type {Store} from '../storage/database'
import type {ChatSession} from '../sessions/chats'
import {activityFiles} from './files'

export function resolveLinkPath(cwd:string,href:string){
  let value=href.replace(/#L\d+(?:C\d+)?(?:-L?\d+)?$/i,'')
  try{value=value.startsWith('file:') ? fileURLToPath(value) : decodeURIComponent(value)}
  catch{throw appError('invalidPath')}
  if(!value || value.includes('\0') || (!isAbsolute(value) && /^[A-Za-z]:[\\/]/.test(value)))throw appError('invalidPath')
  return resolve(cwd,value)
}

export async function resolveFileLink(store:Store,req:Command){
  const {environmentId,workspaceId,sessionId,worktreeId}=req.target
  const session=store.sql.prepare('SELECT * FROM chat_sessions WHERE id=? AND workspace=?').get(sessionId ?? '',workspaceId ?? '') as unknown as ChatSession|undefined
  const workspace=store.sql.prepare('SELECT path FROM workspaces WHERE id=? AND ready=1').get(workspaceId ?? '')
  if(!workspace || !session || typeof req.payload.href!=='string')throw appError('fileUnavailableInThisConversation')
  if(environmentId!==store.environmentId||req.target.conversationId&&session.conversation!==req.target.conversationId)
    throw appError('invalidConversationTarget')
  const roots:{path:string;target:Target}[]=store.sql.prepare(`SELECT w.id,w.path,w.project_id FROM worktrees w
    JOIN inclusions i USING(workspace_id,project_id) WHERE w.workspace_id=? AND i.state='Pronta'`).all(workspaceId!).map(row=>({
      path:String(row.path),target:{environmentId,workspaceId,worktreeId:String(row.id),projectId:String(row.project_id)}}))
  roots.push({path:String(workspace.path),target:{environmentId,workspaceId}})
  const candidates=worktreeId ? roots.filter(root=>root.target.worktreeId===worktreeId &&
    (!req.target.projectId || root.target.projectId===req.target.projectId)) : roots
  if(!candidates.length)throw appError('checkoutUnavailableInThisActivity')
  const absolute=resolveLinkPath(worktreeId ? candidates[0].path : session.cwd,req.payload.href)
  for(const root of candidates){
    const relative=relativePath(root.path,absolute)
    if(!relative || isAbsolute(relative) || relative==='..' || relative.startsWith('..'+sep))continue
    const path=relative.split(sep).join('/')
    try {
      await activityFiles(store,{...req,action:'files.read',target:root.target,payload:{path}})
    } catch (error) {
      // The file passed path and access checks. Its tab can show the matching viewer or fallback.
      if (!(error instanceof ApplicationError) || error.issue.code!=='binaryFile') throw error
    }
    return {kind:'file',path,target:root.target}
  }
  throw appError('fileOutsideTheActivity')
}

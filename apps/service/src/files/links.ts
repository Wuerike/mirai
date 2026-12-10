import {posix,win32} from 'node:path'
import {fileURLToPath} from 'node:url'
import type {Command,Target} from '@mirai/contracts'
import type {Store} from '../storage/database'
import {activityFiles} from './files'

export function resolveLinkPath(cwd:string,href:string,windows=process.platform==='win32'){
  const paths=windows?win32:posix
  let value=href.replace(/#L\d+(?:C\d+)?(?:-L?\d+)?$/i,'')
  value=value.startsWith('file:') ? fileURLToPath(value,{windows}) : decodeURIComponent(value)
  if(windows && /^\/[a-z]:\//i.test(value))value=value.slice(1)
  if(!value || value.includes('\0') || (!windows && /^[A-Za-z]:[\\/]/.test(value)))throw Error('Caminho inválido')
  return paths.resolve(cwd,value)
}

export async function resolveFileLink(store:Store,req:Command){
  const {environmentId,workspaceId,sessionId}=req.target
  const session=store.sql.prepare('SELECT cwd FROM chat_sessions WHERE id=? AND workspace=?').get(sessionId ?? '',workspaceId ?? '')
  const workspace=store.sql.prepare('SELECT path FROM workspaces WHERE id=? AND ready=1').get(workspaceId ?? '')
  if(!workspace || !session || typeof req.payload.href!=='string')throw Error('Arquivo indisponível nesta conversa')
  const absolute=resolveLinkPath(String(session.cwd),req.payload.href)
  const paths=process.platform==='win32'?win32:posix
  const roots:{path:string;target:Target}[]=store.sql.prepare(`SELECT w.id,w.path,w.project_id FROM worktrees w
    JOIN inclusions i USING(workspace_id,project_id) WHERE w.workspace_id=? AND i.state='Pronta'`).all(workspaceId!).map(row=>({
      path:String(row.path),target:{environmentId,workspaceId,worktreeId:String(row.id),projectId:String(row.project_id)}}))
  roots.push({path:String(workspace.path),target:{environmentId,workspaceId}})
  for(const root of roots){
    const relative=paths.relative(root.path,absolute)
    if(!relative || paths.isAbsolute(relative) || relative==='..' || relative.startsWith('..'+paths.sep))continue
    const path=relative.split(paths.sep).join('/')
    await activityFiles(store,{...req,action:'files.read',target:root.target,payload:{path}})
    return {kind:'file',path,target:root.target}
  }
  throw Error('Arquivo fora da atividade')
}

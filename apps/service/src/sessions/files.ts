import { appError, command, type Data, type Target } from '@mirai/contracts'
import { join } from 'node:path'
import { activityFiles } from '../files/files'
import { archived } from '../lifecycle/archive'
import { type Chats, type ChatSession, textField } from './delegate'

export interface SessionWorktree {id:string;name:string;path:string;projectId:string}

export function readyTrees(chats:Chats,workspace:string):SessionWorktree[] {
  if (!chats.store.sql.prepare("SELECT 1 FROM sqlite_master WHERE name='worktrees'").get()) return []
  return chats.store.sql.prepare(`SELECT w.id,w.project_id AS projectId,p.name,w.path FROM worktrees w JOIN inclusions i USING(workspace_id,project_id)
    JOIN projects p ON p.id=w.project_id WHERE w.workspace_id=? AND i.state='Pronta'`).all(workspace) as unknown as SessionWorktree[]
}

export const fileTool={type:'function',name:'mirai_file',description:'Read and list files using relative paths. Rascunhos (Drafts) is the activity file root given in the session context. Do not create a Rascunhos or Drafts subfolder. Without worktreeId, paths are relative to the session directory. Use worktreeId to select a worktree in this activity. Write creates or replaces a complete UTF-8 text file. Use an authorized binary mechanism for ZIP archives.',
  inputSchema:{type:'object',required:['operation','path'],additionalProperties:false,properties:{
    operation:{type:'string',enum:['list','read','write']},path:{type:'string'},worktreeId:{type:'string'},content:{type:'string'},
  }}}

export async function sessionFile(chats:Chats,session:ChatSession,args:Data,callId?:string) {
  if (archived(chats.store,session.workspace)) throw appError('activityArchived')
  const tree=args.worktreeId ? readyTrees(chats,session.workspace).find(tree=>tree.id===args.worktreeId) : undefined
  if (args.worktreeId && !tree) throw appError('worktreeUnavailableInThisActivity')
  const root = tree ? undefined : session.cwd
  const target:Target={...chats.target(session),...(tree ? {worktreeId:tree.id,projectId:tree.projectId} : {})}
  const operation=textField(args.operation,'Operação'), path=args.path
  if (operation==='read' || operation==='list') return JSON.stringify(await activityFiles(chats.store,command('files.'+operation,target,{path}),root))
  if (operation!=='write' || typeof args.content!=='string') throw appError('invalidWrite')
  const destination=join(tree?.path ?? session.cwd,textField(path,'Arquivo'))
  if (session.accessMode==='read-only') throw appError('sessionReadOnly', destination)
  // The file it replaces, for the row's diff: Claude only learns that it was replaced.
  const before=await activityFiles(chats.store,command('files.read',target,{path}),root).then(r=>typeof r.content==='string' ? r.content : undefined,()=>undefined)
  const result=await activityFiles(chats.store,command('files.replace',target,{path,content:args.content}),root).catch(error=>{
    if((error as NodeJS.ErrnoException).code) throw Object.assign(appError('sessionFileWriteDenied',destination,String(error)),{cause:error})
    throw error
  })
  if (callId && before!==undefined && Buffer.byteLength(before)<=1<<20) chats.replaced.set(callId,before)
  return JSON.stringify({...result,...(before!==undefined ? {replaced:true} : {})})
}

export function draftsInstructions(chats:Chats,session:ChatSession) {
  const root=chats.store.sql.prepare('SELECT path FROM workspaces WHERE id=? AND ready=1').get(session.workspace)?.path
  if(typeof root!=='string')throw appError('activityUnavailable')
  const relativePaths=root===session.cwd ? 'Relative mirai_file paths without a worktreeId start at this root.'
    : `Relative mirai_file paths without a worktreeId start in this session directory: ${JSON.stringify(session.cwd)}.`
  return [
    `"Rascunhos" ("Drafts") is the activity file root: ${JSON.stringify(root)}. Use this directory even when it is empty. Do not create a Rascunhos or Drafts subfolder.`,
    relativePaths,
    'The tool mirai_file writes only UTF-8 text. A ZIP requires an authorized binary mechanism within the activity scope.',
  ].join(' ')
}

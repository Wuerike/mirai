import { appError, command, resourceMentions, type Data, type Target } from '@mirai/contracts'
import { isAbsolute, join } from 'node:path'
import { open, readdir } from 'node:fs/promises'
import { constants, lstatSync } from 'node:fs'
import { activityFiles } from '../files/files'
import { archived } from '../lifecycle/archive'
import { type Chats, type ChatSession, textField } from './chats'
import { namingInstructionsForTurn } from './toolCatalog'

export interface SessionWorktree {id:string;name:string;path:string;projectId:string;branch:string|null;reference:string}

export function readyTrees(chats:Chats,workspace:string):SessionWorktree[] {
  if (!chats.store.sql.prepare("SELECT 1 FROM sqlite_master WHERE name='worktrees'").get()) return []
  return chats.store.sql.prepare(`SELECT w.id,w.project_id AS projectId,p.name,w.path,w.branch,i.reference FROM worktrees w JOIN inclusions i USING(workspace_id,project_id)
    JOIN projects p ON p.id=w.project_id WHERE w.workspace_id=? AND i.state='Pronta'`).all(workspace) as unknown as SessionWorktree[]
}

export const fileTool={type:'function',name:'mirai_file',description:'Read and list local files using relative or absolute paths. Search a text file for a literal string using query. Rascunhos (Drafts) is the activity file root given in the session context. Do not create a Rascunhos or Drafts subfolder. Without worktreeId, paths are relative to the session directory. Use worktreeId to select a worktree in this activity. Write creates or replaces a complete UTF-8 text file. Use an authorized binary mechanism for ZIP archives.',
  inputSchema:{type:'object',required:['operation','path'],additionalProperties:false,properties:{
    operation:{type:'string',enum:['list','read','search','write']},path:{type:'string'},query:{type:'string'},worktreeId:{type:'string'},content:{type:'string'},
  }}}

export async function sessionFile(chats:Chats,session:ChatSession,args:Data,callId?:string,turn?:string) {
  if (archived(chats.store,session.workspace)) throw appError('activityArchived')
  const tree=args.worktreeId ? readyTrees(chats,session.workspace).find(tree=>tree.id===args.worktreeId) : undefined
  if (args.worktreeId && !tree) throw appError('worktreeUnavailableInThisActivity')
  const root = tree ? undefined : session.cwd
  const target:Target={...chats.target(session),...(tree ? {worktreeId:tree.id,projectId:tree.projectId} : {})}
  const operation=textField(args.operation,'Operação'), path=args.path
  if (operation==='read' || operation==='list' || operation==='search') {
    const fileOperation=operation==='search' ? 'read' : operation
    const result = !tree && typeof path === 'string' && isAbsolute(path)
      ? await readLocal(path,fileOperation)
      : await activityFiles(chats.store,command('files.'+fileOperation,target,{path}),root)
    if (operation!=='search') return JSON.stringify(result)
    const query=textField(args.query,'Referência')
    const lines=String(result.content ?? '').split('\n')
    const matches=[]
    for (const [index,text] of lines.entries()) {
      if (text.includes(query)) matches.push({line:index+1,text:text.slice(0,4096)})
      if (matches.length===200) break
    }
    return JSON.stringify({path:result.path,matches})
  }
  if (operation!=='write' || typeof args.content!=='string') throw appError('invalidWrite')
  const destination=join(tree?.path ?? session.cwd,textField(path,'Arquivo'))
  // Register the approval synchronously so an immediate stop can expire it.
  let exists:boolean|undefined
  try{exists=!!lstatSync(destination,{throwIfNoEntry:false})}
  catch{ /* An unreadable destination must not be presented as a new file. */ }
  await chats.authorizeTool(session,turn,{
    kind:'approval',tool:'mirai_file',input:{operation,path:destination,content:args.content,exists,relativePath:path,project:tree?.name},
  })
  // The file it replaces, for the row's diff: Claude only learns that it was replaced.
  const before=await activityFiles(chats.store,command('files.read',target,{path}),root).then(r=>typeof r.content==='string' ? r.content : undefined,()=>undefined)
  const result=await activityFiles(chats.store,command('files.replace',target,{path,content:args.content,inspectPrevious:true,...before!==undefined&&{expectedContent:before}}),root).catch(error=>{
    if((error as NodeJS.ErrnoException).code) throw Object.assign(appError('sessionFileWriteDenied',destination,String(error)),{cause:error})
    throw error
  })
  const {replaced,...saved}:Data=result
  if(!replaced)return JSON.stringify(saved)
  const captured=callId&&before!==undefined&&Buffer.byteLength(before)<=1<<20
  if(captured)chats.replaced.set(callId,before)
  return JSON.stringify({...saved,replaced:true,...!captured&&{previousUnavailable:true}})
}

async function readLocal(path: string, operation: 'list'|'read') {
  if (operation==='list') {
    const children=await readdir(path,{withFileTypes:true})
    return {path,entries:children.map(entry=>({name:entry.name,directory:entry.isDirectory()}))}
  }
  const file=await open(path,constants.O_RDONLY|constants.O_NONBLOCK)
  try {
    const info=await file.stat()
    if (!info.isFile()) throw appError('selectARegularFile')
    const limit=1<<20
    const bytes=Buffer.alloc(limit)
    const {bytesRead}=await file.read(bytes,0,limit,0)
    return {path,content:bytes.subarray(0,bytesRead).toString('utf8'),truncated:bytesRead===limit}
  } finally { await file.close() }
}

export function draftsInstructions(chats:Pick<Chats,'store'>,session:ChatSession) {
  const root=chats.store.sql.prepare('SELECT path FROM workspaces WHERE id=? AND ready=1').get(session.workspace)?.path
  if(typeof root!=='string')throw appError('activityUnavailable')
  const relativePaths=root===session.cwd ? 'Relative mirai_file paths without a worktreeId start at this root.'
    : `Relative mirai_file paths without a worktreeId start in this session directory: ${JSON.stringify(session.cwd)}.`
  return [
    `"Rascunhos" ("Drafts") is the activity file root: ${JSON.stringify(root)}. When saving in Rascunhos, use this directory even if it is empty. Do not create a Rascunhos or Drafts subfolder.`,
    relativePaths,
    'The tool mirai_file writes only UTF-8 text. To create a ZIP in the activity, use an authorized binary tool within the activity scope.',
  ].join(' ')
}


export function activityTurnInstructions(chats:Chats,session:ChatSession,text:string) {
  const root=chats.store.sql.prepare('SELECT path FROM workspaces WHERE id=? AND ready=1').get(session.workspace)?.path
  if(typeof root!=='string')throw appError('activityUnavailable')
  const trees=readyTrees(chats,session.workspace)
  const mentioned=resourceMentions(text).flatMap(item=>{
    if(item.kind!=='project')return []
    const tree=trees.find(tree=>tree.projectId===item.id)
    return [`Mentioned project ${item.id}: ${tree?JSON.stringify(tree):'unavailable'}`]
  })
  return [
    `Activity root: ${JSON.stringify(root)}`,
    `Activity worktrees: ${JSON.stringify(trees)}`,
    'Use the worktrees listed here for this activity’s projects. Do not search for other clones outside the activity. Consult mirai_worktrees for current checkout information; if you cannot identify an available project, ask the user.',
    ...mentioned,
    namingInstructionsForTurn(session),
  ].filter(Boolean).join('\n')
}

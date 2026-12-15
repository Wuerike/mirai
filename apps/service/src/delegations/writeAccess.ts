import { blockedError, appError } from "@mirai/contracts"
import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { userInfo } from 'node:os'
import { command, type AccessMode, type Command, type Data, type Target } from '@mirai/contracts'
import { archived } from '../lifecycle/archive'
import { activityFiles } from '../files/files'
import type { Store } from '../storage/database'
import { type Chats,type ChatSession,textField } from '../sessions/delegate'
import { assignment,assignmentEvent,readyTrees,sendAssignmentInstruction,type Assignment,type AssignmentTree } from './assign'
import { conversationBlockers } from '../sessions/lifecycle'

export function initAccess(store:Store) {
  store.sql.exec(`CREATE TABLE IF NOT EXISTS write_reservations (tree TEXT NOT NULL,job TEXT REFERENCES assignments(id),PRIMARY KEY(tree,job));
    CREATE TABLE IF NOT EXISTS edit_conflicts (job TEXT PRIMARY KEY REFERENCES assignments(id),token TEXT NOT NULL,blockers TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS edit_authorizations (id TEXT PRIMARY KEY,job TEXT NOT NULL,blockers TEXT NOT NULL,actor TEXT NOT NULL,time INTEGER NOT NULL);`)
}

function destinations(row:Assignment,session:ChatSession) {
  const trees:AssignmentTree[]=JSON.parse(row.trees)
  return trees.length ? trees.map(t=>({id:t.id,name:t.name,path:t.path})) : [{id:'root-'+session.workspace,name:'Raiz da atividade',path:session.cwd}]
}

/** Forks of a delegated conversation use its assignment's scope, never its result or question tools. */
export function scopedAssignment(chats:Pick<Chats,'store'>,session:ChatSession) {
  if(session.delegation)return assignment(chats.store,session.delegation)
  if(session.role==='branch' && session.parent) {
    const row=chats.store.sql.prepare(`SELECT a.* FROM assignments a JOIN chat_sessions s ON s.id=a.session_id
      WHERE s.id=? AND s.workspace=?`).get(session.parent,session.workspace) as unknown as Assignment|undefined
    if(!row)throw appError('branchAssignmentUnavailable')
    return row
  }
}

export function requiresMediatedTools(chats:Chats,session:ChatSession) {
  if (!session.parent && !session.delegation) return false
  const row=scopedAssignment(chats,session)
  if (!row || !['active','blocked'].includes(row.state) || (row.state==='blocked' && row.intent==='edit'))
    throw appError('assignmentUnavailableForThisTurn')
  if (row.intent!=='edit' || row.state!=='active') return true
  if (!hasReservations(chats.store,row,session))
    throw appError('editingRequiresAnAssignmentReservation')
  // A fork can outlive the source turn. Always recheck its reservation for unprompted writes.
  return session.role==='branch' || session.accessMode!=='full-access'
}

function hasReservations(store: Store, row: Assignment, session: ChatSession) {
  const reserved=store.sql.prepare('SELECT tree FROM write_reservations WHERE job=?').all(row.id)
  return destinations(row,session).every(tree=>reserved.some(entry=>entry.tree===tree.id))
}

export function effectiveAccessMode(chats: Chats, session: ChatSession): AccessMode {
  if (session.accessMode === 'read-only' || !session.parent) return session.accessMode
  const row = scopedAssignment(chats,session)
  return row?.state === 'active' && row.intent === 'edit' && hasReservations(chats.store,row,session) ? session.accessMode : 'read-only'
}

function blockers(chats:Chats,row:Assignment,session:ChatSession) {
  const sql=chats.store.sql, found=[]
  for (const tree of destinations(row,session).sort((a,b)=>a.id.localeCompare(b.id))) {
    const records=sql.prepare(`SELECT s.*,a.goal FROM write_reservations r JOIN assignments a ON a.id=r.job
      JOIN chat_sessions s ON s.id=a.session_id WHERE r.tree=? AND r.job<>? ORDER BY r.job`).all(tree.id,row.id)
    for (const s of records) found.push({tree,goal:String(s.goal),title:String(s.title),target:chats.target(s as unknown as ChatSession)})
  }
  return found
}

function reserve(chats:Chats,row:Assignment,session:ChatSession) {
  for (const tree of destinations(row,session)) chats.store.sql.prepare('INSERT OR IGNORE INTO write_reservations VALUES(?,?)').run(tree.id,row.id)
  chats.store.sql.prepare("UPDATE assignments SET intent='edit',state='active' WHERE id=?").run(row.id)
}

function hold(chats:Chats,row:Assignment,session:ChatSession,occupied:ReturnType<typeof blockers>) {
  const token=randomUUID()
  chats.store.sql.prepare('INSERT OR REPLACE INTO edit_conflicts VALUES(?,?,?)').run(row.id,token,JSON.stringify(occupied))
  chats.store.sql.prepare("UPDATE assignments SET state='blocked' WHERE id=?").run(row.id)
  chats.store.append(command('assignment.conflict',chats.target(session)),'assignment.conflict',{token,blockers:occupied,goal:row.goal})
}

// The caller holds BEGIN IMMEDIATE through assignment creation or a human decision.
export function requestEdit(chats:Chats,session:ChatSession) {
  const row=assignment(chats.store,session.delegation!)!
  const occupied=blockers(chats,row,session)
  if (occupied.length) hold(chats,row,session,occupied)
  else reserve(chats,row,session)
}

// Apply the user's mode and its reservation decision under the same transaction.
export function reconcileAssignmentAccess(chats: Chats, session: ChatSession) {
  const row = assignment(chats.store,session.delegation!)!
  const sql = chats.store.sql
  if (session.accessMode === 'read-only' && row.state === 'blocked') {
    sql.prepare("UPDATE assignments SET state='active',intent='read' WHERE id=?").run(row.id)
    sql.prepare('DELETE FROM edit_conflicts WHERE job=?').run(row.id)
  }
  if (session.accessMode !== 'read-only' && row.state === 'active' && !hasReservations(chats.store,row,session))
    requestEdit(chats,session)
  assignmentEvent(chats,session)
}

export function releaseAccess(chats:Chats,session:ChatSession) {
  const sql=chats.store.sql
  const forks=sql.prepare("SELECT * FROM chat_sessions WHERE role='branch' AND parent=? AND ended_at IS NULL").all(session.id) as unknown as ChatSession[]
  for(const fork of forks){
    const pending=conversationBlockers(chats.store,fork)
    if(pending.length)throw blockedError('namedBlockerList',pending,'; ',fork.title)
  }
  sql.prepare('DELETE FROM write_reservations WHERE job=?').run(session.delegation!)
  sql.prepare('DELETE FROM edit_conflicts WHERE job=?').run(session.delegation!)
  for(const fork of forks)chats.disconnectSession(fork.id)
}

export async function decideAccess(chats:Chats,req:Command) {
  const session=chats.session(req.target)
  if (!session.delegation) throw appError('selectTheAdditionalSession')
  let changed=false
  chats.store.once(req,()=>{
    if (req.action!=='assignment.end' && archived(chats.store,session.workspace)) throw appError('activityArchived')
    const sql=chats.store.sql,row=assignment(chats.store,session.delegation!)!
    if (!row || !['active','blocked'].includes(row.state)) throw appError('assignmentClosed')
    if (req.action==='assignment.end') {
      const blockers=conversationBlockers(chats.store,session)
      if(blockers.length) throw blockedError('assignmentCannotClose',blockers,'; ')
      releaseAccess(chats,session)
      sql.prepare("UPDATE assignments SET state='cancelled' WHERE id=?").run(row.id)
    } else if (req.action==='assignment.promote') {
      if (row.intent!=='read' || row.state!=='active') throw appError('promotionUnavailable')
      requestEdit(chats,session)
    } else {
      const conflict=sql.prepare('SELECT * FROM edit_conflicts WHERE job=?').get(row.id)
      if (!conflict || req.payload.token!==conflict.token) throw appError('conflictDecisionOutOfDate')
      if (req.payload.decision==='deny') {
        sql.prepare('UPDATE assignments SET state=? WHERE id=?').run(row.intent==='read' ? 'active' : 'declined',row.id)
        sql.prepare('DELETE FROM edit_conflicts WHERE job=?').run(row.id)
      } else if (req.payload.decision==='allow') {
        const current=blockers(chats,row,session)
        if (current.length && JSON.stringify(current)!==conflict.blockers) {
          hold(chats,row,session,current)
        } else {
          const actor=userInfo().username, time=Date.now(), blocked=JSON.parse(String(conflict.blockers))
          sql.prepare('INSERT INTO edit_authorizations VALUES(?,?,?,?,?)').run(req.operationId,row.id,conflict.blockers,actor,time)
          chats.store.append(req,'assignment.authorized',{actor,time,delegationId:row.id,blockers:blocked})
          reserve(chats,row,session)
          sql.prepare('DELETE FROM edit_conflicts WHERE job=?').run(row.id)
        }
      } else throw appError('invalidDecision')
    }
    changed=true
    assignmentEvent(chats,session)
    return {target:req.target}
  })
  if (changed && req.action==='assignment.end' && session.accessMode==='full-access') chats.disconnectSession(session.id)
  else if (changed) await chats.refreshAccess(session)
  const current=assignment(chats.store,session.delegation)!
  await sendAssignmentInstruction(chats,session)
  return {target:chats.target(session),state:current.state,intent:current.intent,effectiveAccessMode:effectiveAccessMode(chats,session)}
}

export function draftsInstructions(chats: Chats, session: ChatSession) {
  const root=chats.store.sql.prepare('SELECT path FROM workspaces WHERE id=? AND ready=1').get(session.workspace)?.path
  if (typeof root!=='string') throw appError('activityUnavailable')
  const row=scopedAssignment(chats,session)
  const trees:AssignmentTree[]=row ? JSON.parse(row.trees) : []
  const first=trees[0]
  const location=first
    ? `First assigned worktree: ${JSON.stringify(first.path)} (worktreeId: ${JSON.stringify(first.id)}). Relative mirai_file paths default to this worktree. Writes are limited to assigned worktrees with active reservations. Drafts is outside this assignment.`
    : root===session.cwd ? 'Relative mirai_file paths without a worktreeId start at this root.'
    : `Relative mirai_file paths without a worktreeId start in this session directory: ${JSON.stringify(session.cwd)}.`
  const access=effectiveAccessMode(chats,session)==='read-only' ? 'This session currently has read-only access.' : ''
  return [
    `"Rascunhos" ("Drafts") is the activity file root: ${JSON.stringify(root)}. Use this directory even when it is empty. Do not create a Rascunhos or Drafts subfolder.`,
    location, access,
    'The tool mirai_file writes only UTF-8 text. A ZIP requires an already authorized binary mechanism within the same permissions and scope.',
  ].filter(Boolean).join(' ')
}

export const fileTool={type:'function',name:'mirai_file',description:'Read and list files using relative paths. Rascunhos (Drafts) is the activity file root given in the session context. Do not create a Rascunhos or Drafts subfolder. Without worktreeId, paths start in the first assigned worktree when one is assigned, or in the session directory otherwise. Use worktreeId to select another authorized worktree. Write creates or replaces a complete UTF-8 text file with edit access and any required reservation. Use an authorized binary mechanism for ZIP archives.',
  inputSchema:{type:'object',required:['operation','path'],additionalProperties:false,properties:{
    operation:{type:'string',enum:['list','read','write']},path:{type:'string'},worktreeId:{type:'string'},content:{type:'string'},
  }}}

export async function sessionFile(chats:Chats,session:ChatSession,args:Data,callId?:string) {
  if (archived(chats.store,session.workspace)) throw appError('activityArchived')
  const row=scopedAssignment(chats,session)
  if (session.parent && (!row || !['active','blocked'].includes(row.state))) throw appError('assignmentClosed')
  const trees:AssignmentTree[]=row ? JSON.parse(row.trees) : readyTrees(chats,session.workspace)
  const tree=args.worktreeId ? trees.find(t=>t.id===args.worktreeId) : row ? trees[0] : undefined
  const root = tree ? undefined : session.cwd
  if (args.worktreeId && !tree) throw appError('worktreeOutsideTheAssignment')
  const target:Target={...chats.target(session),...(tree ? {worktreeId:tree.id,projectId:tree.projectId} : {})}
  const operation=textField(args.operation,'Operação'), path=args.path
  if (operation==='read' || operation==='list') return JSON.stringify(await activityFiles(chats.store,command('files.'+operation,target,{path}),root))
  if (operation!=='write' || typeof args.content!=='string') throw appError('invalidWrite')
  const destination=join(tree?.path ?? session.cwd,textField(path,'Arquivo'))
  if (session.accessMode==='read-only') throw appError('sessionReadOnly', destination)
  if (row && !chats.store.sql.prepare('SELECT 1 FROM write_reservations WHERE job=? AND tree=?').get(row.id,tree?.id ?? 'root-'+session.workspace))
    throw appError('missingEditReservation', destination)
  // The file it replaces, for the row's diff: Claude only learns that it was replaced.
  const before=await activityFiles(chats.store,command('files.read',target,{path}),root).then(r=>typeof r.content==='string' ? r.content : undefined,()=>undefined)
  const result=await activityFiles(chats.store,command('files.replace',target,{path,content:args.content}),root).catch(error=>{
    if((error as NodeJS.ErrnoException).code) throw Object.assign(appError('assignmentWriteDenied',destination,String(error)),{cause:error})
    throw error
  })
  if (callId && before!==undefined && Buffer.byteLength(before)<=1<<20) chats.replaced.set(callId,before)
  return JSON.stringify({...result,...(before!==undefined ? {replaced:true} : {})})
}

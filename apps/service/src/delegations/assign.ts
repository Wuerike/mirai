import { blockedError, appError, eventErrorFields } from "@mirai/contracts"
import { accessModes, command, type Command, type Data, type Target } from '@mirai/contracts'
import { type Chats, type ChatSession, textField } from '../sessions/delegate'
import { archived } from '../lifecycle/archive'
import { effectiveAccessMode, requestEdit, releaseAccess } from './writeAccess'
import type { Store } from '../storage/database'
import { pendingActions } from '../sessions/lifecycle'

export interface AssignmentTree {id:string;name:string;path:string;projectId:string}
export interface Assignment {id:string;session_id:string;goal:string;intent:'read'|'edit';state:string;trees:string}

export const assignmentTools = [
  {type:'function',name:'mirai_delegate',description:'Delegate a task within this workspace. Select read (review) or edit and ready worktree IDs from mirai_worktrees. No IDs means the activity root. Omit accessMode to inherit the source mode unless the person explicitly requests a different level.',
    inputSchema:{type:'object',additionalProperties:false,required:['title','instruction'],properties:{
      accessMode:{type:'string',enum:[...accessModes]},title:{type:'string'},instruction:{type:'string'},intent:{type:'string',enum:['read','edit']},
      worktreeIds:{type:'array',items:{type:'string'}},
    }}},
  {type:'function',name:'mirai_worktrees',description:'List ready worktrees in this workspace with their names, paths and IDs.',
    inputSchema:{type:'object',properties:{},additionalProperties:false}},
]

export function delegatedAccess(args: Data, prompt: string | undefined): Data {
  const assignment = { ...args }
  delete assignment.accessMode
  const choice = prompt?.trim().normalize('NFC').toLowerCase()
  if (choice && /\b(?:sem (?:edi(?:tar|ção)|altera(?:r|ções))|não (?:edite|altere|modifique|(?:deve|devem|pode|podem) editar)|(?:somente|apenas|só)(?: de)? leitura|read[- ]only|without (?:edits|editing|changes)|do not (?:edit|modify))\b/u.test(choice))
    return { ...assignment, intent: 'read', accessMode: 'read-only' }
  const requestedMode = choice?.match(/^(?:por favor[ ,]+|please )?(?:delegue|delegate|crie|create) [^\n.!?;:"“”]+ (?:com|with) (editar na atividade|workspace-write|acesso total|full[- ]access)[.!]?$/u)?.[1]
  if (requestedMode) {
    const mode = requestedMode === 'editar na atividade' || requestedMode === 'workspace-write' ? 'workspace-write' : 'full-access'
    return { ...assignment, accessMode: mode }
  }
  return assignment
}

export function initAssignments(store:Store) {
  store.sql.exec(`CREATE TABLE IF NOT EXISTS assignments (id TEXT PRIMARY KEY,session_id TEXT NOT NULL UNIQUE REFERENCES chat_sessions(id),
    goal TEXT NOT NULL,intent TEXT NOT NULL,state TEXT NOT NULL,trees TEXT NOT NULL)`)
}

export function readyTrees(chats:Chats,workspace:string):AssignmentTree[] {
  if (!chats.store.sql.prepare("SELECT 1 FROM sqlite_master WHERE name='worktrees'").get()) return []
  return chats.store.sql.prepare(`SELECT w.id,w.project_id AS projectId,p.name,w.path FROM worktrees w JOIN inclusions i USING(workspace_id,project_id)
    JOIN projects p ON p.id=w.project_id WHERE w.workspace_id=? AND i.state='Pronta'`).all(workspace) as unknown as AssignmentTree[]
}

export function assignment(store:Store,id:string) {
  return store.sql.prepare('SELECT * FROM assignments WHERE id=?').get(id) as unknown as Assignment|undefined
}

export function assignmentEvent(chats:Chats,session:ChatSession) {
  const row=assignment(chats.store,session.delegation!)!
  chats.store.append(command('assignment.update',chats.target(session)),'assignment.updated',{
    goal:row.goal,intent:row.intent,state:row.state,trees:JSON.parse(row.trees),parentId:session.parent,
    effectiveAccessMode:effectiveAccessMode(chats,session),
  })
}

export async function startAssignment(chats:Chats,req:Command) {
  const origin=chats.session(req.target)
  if (archived(chats.store,origin.workspace)) throw appError('activityArchived')
  if (origin.role!=='independent') throw appError('invalidDelegationTarget')
  if(!chats.store.receipt(req))await chats.requireInstalled(origin)
  const {target}=chats.store.once(req,()=>{
    const ids=req.payload.worktreeIds ?? []
    if (!Array.isArray(ids) || !ids.every(id=>typeof id==='string') || new Set(ids).size!==ids.length) throw appError('invalidWorktrees')
    const available=readyTrees(chats,origin.workspace)
    const trees=ids.map(id=>{
      const tree=available.find(t=>t.id===id)
      if (!tree) throw appError('worktreeUnavailableInThisActivity')
      return tree
    })
    const title=textField(req.payload.title,'Título'),goal=textField(req.payload.instruction,'Instrução')
    const intent=req.payload.intent ?? 'read'
    if (intent!=='read' && intent!=='edit') throw appError('invalidIntent')
    const cwd=trees[0]?.path ?? chats.store.sql.prepare('SELECT path FROM workspaces WHERE id=? AND ready=1').get(origin.workspace)?.path
    if(typeof cwd!=='string') throw appError('assignmentDirectoryUnavailable')
    const {target}=chats.createAdditional(req,cwd,title,origin)
    chats.store.sql.prepare('INSERT INTO assignments VALUES(?,?,?,?,?,?)').run(target.delegationId!,target.sessionId!,goal,intent,'active',JSON.stringify(trees))
    if (intent==='edit') requestEdit(chats,chats.session(target))
    assignmentEvent(chats,chats.session(target))
    return {target}
  }) as {target:Target}
  await sendAssignmentInstruction(chats, chats.session(target, true))
  return {target}
}

export async function sendAssignmentInstruction(chats: Chats, session: ChatSession) {
  const row = assignment(chats.store, session.delegation!)
  if (row?.state !== 'active' || session.ended_at !== null) return
  const request = command('chat.send', chats.target(session), { text: row.goal, composed: true }, 'instruction-' + row.id)
  if (!chats.store.sql.prepare('SELECT 1 FROM operations WHERE id=?').get(request.operationId)) await chats.send(request)
}

export function finalAssignmentText(chats: Chats, session: ChatSession, turn: string) {
  if (!session.delegation || assignment(chats.store, session.delegation)?.state !== 'active' ||
      pendingActions(chats.store, session).length) return
  // A later tool call or unfinished text means that this turn ended without a final answer.
  const last = chats.store.sql.prepare(`SELECT payload FROM events WHERE kind='chat.item'
    AND json_extract(target,'$.sessionId')=? AND json_extract(target,'$.turnId')=?
    AND json_extract(payload,'$.parentId') IS NULL ORDER BY sequence DESC LIMIT 1`).get(session.id, turn)
  if (!last) return
  const item = JSON.parse(String(last.payload))
  if (item.kind === 'text' && item.streaming === false && typeof item.text === 'string' && item.text.trim()) return item.text as string
}

export function deliverAssignment(chats: Chats, session: ChatSession, text: string, onComplete?:()=>void) {
  const parent = chats.store.sql.prepare('SELECT * FROM chat_sessions WHERE id=? AND workspace=?').get(session.parent!, session.workspace) as unknown as ChatSession
  if (!parent || parent.ended_at !== null || parent.role !== 'independent') throw appError('invalidResultDestination')
  chats.deliveries.queue(chats.target(session), chats.target(parent), text, () => {
    const reasons = pendingActions(chats.store, session)
    if (reasons.length) throw blockedError('blockerList',reasons,', ')
    onComplete?.()
    completeAssignment(chats, session)
  })
  void chats.deliveries.flush()
}

function completeAssignment(chats:Chats,session:ChatSession) {
  const updated=chats.store.sql.prepare("UPDATE assignments SET state='completed' WHERE id=? AND state<>'completed'").run(session.delegation!)
  if (updated.changes) {
    releaseAccess(chats,session)
    if (session.accessMode==='full-access') chats.disconnectSession(session.id)
    assignmentEvent(chats,session)
  }
}

export async function recoverAssignments(chats:Chats) {
  const pending=chats.store.sql.prepare(`SELECT s.*,a.goal FROM assignments a JOIN chat_sessions s ON a.session_id=s.id
    WHERE a.state='active' AND NOT EXISTS (SELECT 1 FROM operations o WHERE o.id='instruction-'||a.id)`).all()
  for(const row of pending) {
    const target=chats.target(row as unknown as ChatSession)
    try {await chats.send(command('chat.send',target,{text:row.goal,composed:true},'instruction-'+row.delegation))}
    catch(error) {chats.store.append(command('assignment.recover',target),'assignment.failed',eventErrorFields(error))}
  }
}

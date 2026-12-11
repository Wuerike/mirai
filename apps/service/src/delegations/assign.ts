import { accessModes, command, type Command, type Target } from '@mirai/contracts'
import { type Chats, type ChatSession, textField } from '../sessions/delegate'
import { archived } from '../lifecycle/archive'
import { requestEdit, releaseAccess } from './writeAccess'
import type { Store } from '../storage/database'
import { pendingQuestion } from './questions'
import { queued } from '../sessions/queue'

export interface AssignmentTree {id:string;name:string;path:string;projectId:string}
export interface Assignment {id:string;session_id:string;goal:string;intent:'read'|'edit';state:string;trees:string}

export const assignmentTools = [
  {type:'function',name:'mirai_delegate',description:'Delegate a task within this workspace. Select read (review) or edit and ready worktree IDs from mirai_worktrees. No IDs means the activity root.',
    inputSchema:{type:'object',additionalProperties:false,required:['title','instruction'],properties:{
      accessMode:{type:'string',enum:[...accessModes]},title:{type:'string'},instruction:{type:'string'},intent:{type:'string',enum:['read','edit']},
      worktreeIds:{type:'array',items:{type:'string'}},
    }}},
  {type:'function',name:'mirai_worktrees',description:'List ready worktrees in this workspace with their names, paths and IDs.',
    inputSchema:{type:'object',properties:{},additionalProperties:false}},
]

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
  })
}

export async function startAssignment(chats:Chats,req:Command) {
  const origin=chats.session(req.target)
  if (archived(chats.store,origin.workspace)) throw Error('Atividade arquivada')
  if (origin.role!=='independent') throw Error('Destino de delegação inválido')
  const {target}=chats.store.once(req,()=>{
    const ids=req.payload.worktreeIds ?? []
    if (!Array.isArray(ids) || !ids.every(id=>typeof id==='string') || new Set(ids).size!==ids.length) throw Error('Worktrees inválidas')
    const available=readyTrees(chats,origin.workspace)
    const trees=ids.map(id=>{
      const tree=available.find(t=>t.id===id)
      if (!tree) throw Error('Worktree indisponível nesta atividade')
      return tree
    })
    const title=textField(req.payload.title,'Título'),goal=textField(req.payload.instruction,'Instrução')
    const intent=req.payload.intent ?? 'read'
    if (intent!=='read' && intent!=='edit') throw Error('Intenção inválida')
    const cwd=trees[0]?.path ?? chats.store.sql.prepare('SELECT path FROM workspaces WHERE id=? AND ready=1').get(origin.workspace)?.path
    if(typeof cwd!=='string') throw Error('Diretório da atribuição indisponível')
    const {target}=chats.createAdditional(req,cwd,title,origin)
    chats.store.sql.prepare('INSERT INTO assignments VALUES(?,?,?,?,?,?)').run(target.delegationId!,target.sessionId!,goal,intent,'active',JSON.stringify(trees))
    if (intent==='edit') requestEdit(chats,chats.session(target))
    assignmentEvent(chats,chats.session(target))
    return {target}
  }) as {target:Target}
  const row=assignment(chats.store,target.delegationId!)!
  if (row.state==='active') await chats.send(command('chat.send',target,{text:row.goal,composed:true},'instruction-'+row.id))
  return {target}
}

export function completeAssignment(chats:Chats,session:ChatSession) {
  if(pendingQuestion(chats.store,session.conversation)) throw Error('Aguarde a resposta à pergunta pendente antes de entregar o resultado')
  if(queued(chats.store,chats.target(session)).length) throw Error('Há mensagens na fila desta atribuição')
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
    catch(error) {chats.store.append(command('assignment.recover',target),'assignment.failed',{text:String(error)})}
  }
}

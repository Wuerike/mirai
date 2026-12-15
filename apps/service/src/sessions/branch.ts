import { appError } from "@mirai/contracts"
import { randomUUID } from 'node:crypto'
import { accessModes, isRecord, type AccessMode, type Command } from '@mirai/contracts'
import { getClaudeSession, type ClaudeHistoryMessage } from '../providers/claudeHistory'
import { historyEvents } from '../providers/translate'
import { advanceNativeCursor } from './nativeConversations'
import type { Chats, ChatSession } from './delegate'

/** Where a branch lives and which Claude conversation it continues. */
export interface Branch { workspace: string; cwd: string; title: string; titleSource?:{kind:'terminal'}|{kind:'branch';base:string;sessionId:string}; accessMode: AccessMode; thread: string; assignmentSession?:string|null; terminal?:true }

/** Entries the interactive CLI writes for its own commands (`/exit`, `!ls`): not prompts of the person. */
const localCommand = /^\s*<(command-name|command-message|command-args|local-command-stdout|local-command-stderr|local-command-caveat|bash-input|bash-stdout|bash-stderr)>/

function local(m: ClaudeHistoryMessage) {
  if (m.type !== 'user' || !isRecord(m.message)) return false
  const { content } = m.message
  const text = typeof content === 'string' ? content : Array.isArray(content) ? content.filter(b => isRecord(b) && b.type === 'text').map(b => String(b.text)).join('\n') : ''
  return localCommand.test(text)
}

/**
 * A session with neither delegation nor primary role (`branch`): only `mirai_file` and the access instructions.
 * It continues `thread`, whose saved turns are imported as settled turns of its first conversation.
 */
export async function createBranch(chats: Chats, request: Command, branch: Branch) {
  const history=await getClaudeSession(branch.cwd,branch.thread)
  if(!history)throw appError('claudeConversationUnavailableForResume')
  const messages=history.messages.filter(m=>!local(m))
  return chats.store.once(request, () => {
    const { workspace, cwd, title, thread } = branch
    if(branch.terminal){
      const existing=chats.store.sql.prepare(`SELECT s.* FROM chat_sessions s JOIN native_conversations n ON n.session_id=s.id
        WHERE n.provider='claude' AND n.thread_id=?`).get(thread) as unknown as ChatSession | undefined
      if(existing){
        if(existing.workspace!==workspace||existing.cwd!==cwd||existing.role!=='branch'||existing.parent||existing.thread_id!==thread)
          throw appError('terminalClaudeNotFound')
        return {target:chats.target(existing)}
      }
    }
    const parent=branch.assignmentSession ?? null
    let accessMode=branch.accessMode
    if(parent){
      const source=chats.store.sql.prepare('SELECT accessMode FROM chat_sessions WHERE workspace=? AND id=? AND delegation IS NOT NULL').get(workspace,parent)
      if(!source)throw appError('branchAssignmentUnavailable')
      const limit=source.accessMode as AccessMode
      if(accessModes.indexOf(accessMode)>accessModes.indexOf(limit))accessMode=limit
    }
    const session: ChatSession = { accessMode, access_source:'explicit', id: randomUUID(), workspace, conversation: randomUUID(), title, cwd, role: 'branch', parent, delegation: null, thread_id: thread, ended_at:null }
    chats.store.sql.prepare('INSERT INTO chat_sessions(id,workspace,conversation,cwd,title,role,parent,delegation,thread_id,accessMode) VALUES(?,?,?,?,?,?,?,?,?,?)')
      .run(session.id, workspace, session.conversation, cwd, title, 'branch', parent, null, thread, accessMode)
    const target = chats.target(session), req = { ...request, target }
    chats.store.append(req, 'session.opened', { title, cwd, role: 'branch', accessMode,...(branch.titleSource && {titleSource:branch.titleSource}), ...(parent ? {assignmentSession:parent} : {}) })
    // Each prompt is its turn's id, as live turns use the uuid of the message that opened them.
    let turnId: string | undefined
    for (const event of historyEvents(messages, cwd)) {
      if (event.kind === 'prompt') {
        turnId = event.uuid
        chats.store.append(req, 'chat.message', { role: 'user', text: event.text })
        chats.store.append({ ...req, target: { ...target, turnId } }, 'turn.started', { at: Date.now() })
        continue
      }
      if (!turnId) continue
      const at = { ...req, target: { ...target, turnId } }
      if (event.kind === 'item') {
        chats.recordItem(session, at, event.item, event.output)
        continue
      }
      const { kind: _, ...completed } = event
      const final=chats.store.append(at, 'turn.completed', completed)
      advanceNativeCursor(chats.store,session,final.sequence)
    }
    return { target }
  })
}

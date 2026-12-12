import { appError } from "@mirai/contracts"
import { sep } from 'node:path'
import { command, sessionAccessMode, type Command, type Data } from '@mirai/contracts'
import { terminalClaude } from '../environment/terminal'
import { archived } from '../lifecycle/archive'
import { createBranch } from './branch'
import { textField, type Chats, type ChatSession } from './delegate'


/**
 * `chat.adopt {terminalId, accessMode?}`: the Claude Code conversation started in a Mirai terminal goes on in a new
 * branch session. Refused with `claude_running` while Claude Code still runs there (two writers corrupt it).
 */
export async function adopt(chats: Chats, request: Command): Promise<Data> {
  const done = chats.store.sql.prepare('SELECT result FROM operations WHERE id=?').get(request.operationId)
  if (done) return JSON.parse(String(done.result)) as Data
  const { claude, path, target } = terminalClaude(chats.store, request.target, textField(request.payload.terminalId, 'Terminal'))
  const workspace = target.workspaceId
  if (!workspace) throw appError('terminalOutsideAnActivity')
  if (archived(chats.store, workspace)) throw appError('activityArchived')
  if (!claude) throw appError('terminalClaudeNotFound')
  if (claude.endedAt === undefined) throw Error('claude_running')
  const cwd = claude.cwd ?? path
  if (cwd !== path && !cwd.startsWith(path + sep)) throw appError('theClaudeConversationInThisTerminalRunsOutside')
  const sdk = await import('@anthropic-ai/claude-agent-sdk')
  // The id on the command line first; else the conversation written while that process lived (the latest wins).
  // Mirai's own sessions in the same folder write there too: theirs never count, so a terminal that wrote nothing has no conversation.
  let thread = claude.sessionId && await sdk.getSessionInfo(claude.sessionId, { dir: cwd }) ? claude.sessionId : undefined
  if (!thread) {
    const owned = new Set(chats.store.sql.prepare("SELECT thread_id FROM native_conversations WHERE provider='claude'").all().map(r => r.thread_id))
    const written = (await sdk.listSessions({ dir: cwd })).filter(s => s.lastModified >= claude.startedAt && s.lastModified <= (claude.endedAt ?? 0) + 5000)
      .sort((a, b) => b.lastModified - a.lastModified)
    thread = written.find(s => !owned.has(s.sessionId))?.sessionId
  }
  if (!thread) throw appError('terminalClaudeNotFound')
  // Adopted already: that session goes on, since two sessions writing one conversation would corrupt it.
  const adopted = chats.store.sql.prepare(`SELECT s.* FROM chat_sessions s JOIN native_conversations n ON n.conversation=s.conversation
    WHERE n.provider='claude' AND n.thread_id=? AND s.workspace=?`).get(thread, workspace) as unknown as ChatSession | undefined
  if (adopted) {
    const target=chats.target(adopted)
    if(adopted.ended_at!==null)await chats.changeSession(command('session.resume',target,{},'resume-'+request.operationId))
    return chats.store.once(request,()=>({target}))
  }
  const info = await sdk.getSessionInfo(thread, { dir: cwd })
  const name = (info?.customTitle || info?.summary || '').replace(/\s+/g, ' ').trim()
  return createBranch(chats, request, { workspace, cwd, thread, accessMode: sessionAccessMode(request.payload.accessMode, 'workspace-write'),
    title: name ? (name.length > 60 ? `${name.slice(0, 59)}…` : name) : 'Conversa do terminal',...(!name && {titleSource:{kind:'terminal' as const}}) })
}

import type { AccessMode, Target } from '@mirai/contracts'
import type { Store } from '../storage/database'
import type { Ask } from './requests'

export const globalSessionTools = ['ListAgents', 'SendMessage', 'list_agents', 'send_message', 'listagents', 'sendmessage']

export function isGlobalSessionTool(tool: unknown) {
  if (typeof tool !== 'string') return false
  const name = tool.trim().toLowerCase().replace(/[\s_-]/g, '')
  return name === 'listagents' || name === 'sendmessage'
}

export function initGrants(store: Store) {
  store.sql.exec(`CREATE TABLE IF NOT EXISTS session_tool_grants (
    session_id TEXT NOT NULL REFERENCES chat_sessions(id) ON DELETE CASCADE,
    permission TEXT NOT NULL, PRIMARY KEY(session_id,permission)
  )`)
}

export function clearGrants(store: Store, sessionId: string) {
  store.sql.prepare('DELETE FROM session_tool_grants WHERE session_id=?').run(sessionId)
}

export function activeMode(store: Store, target: Target): AccessMode | undefined {
  store.checkTarget({ target })
  return store.sql.prepare(`SELECT accessMode FROM chat_sessions WHERE id=? AND conversation=? AND workspace=? AND ended_at IS NULL
    AND NOT EXISTS (SELECT 1 FROM archived_workspaces WHERE workspace_id=chat_sessions.workspace)`)
    .get(target.sessionId ?? '', target.conversationId ?? '', target.workspaceId ?? '')?.accessMode as AccessMode | undefined
}

export function permissionKey(ask: Ask) {
  if (ask.grantable === false) return undefined
  return ask.access === 'terminal' ? 'terminal' : `tool:${ask.tool}`
}

export function granted(store: Store, target: Target, key: string) {
  return !!store.sql.prepare('SELECT 1 FROM session_tool_grants WHERE session_id=? AND permission=?').get(target.sessionId!, key)
}

export function grant(store: Store, target: Target, key: string) {
  store.sql.prepare('INSERT OR IGNORE INTO session_tool_grants VALUES(?,?)').run(target.sessionId!, key)
}

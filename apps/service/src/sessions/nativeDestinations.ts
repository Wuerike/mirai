import type { Store } from '../storage/database'

export function linkedAssignments(store: Store, workspace: string) {
  const rows = store.sql.prepare(`SELECT child.id, child.parent, a.state
    FROM assignments a JOIN chat_sessions child ON child.id=a.session_id AND child.delegation=a.id
    JOIN chat_sessions parent ON parent.id=child.parent AND parent.workspace=child.workspace
    WHERE parent.workspace=? AND child.role='additional'`).all(workspace) as { id: string; parent: string; state: string }[]
  return new Map(rows.map(row => [row.id, row]))
}

export function nativeDestinations(store: Store, workspace: string) {
  const rows = store.sql.prepare(`SELECT s.id, s.conversation, n.provider, n.thread_id, e.payload,
      (SELECT COUNT(*) FROM native_conversations WHERE conversation=s.conversation) AS bindings
    FROM chat_sessions s
    JOIN native_conversations n ON n.session_id=s.id AND n.conversation=s.conversation AND n.provider=s.provider AND n.thread_id=s.thread_id
    JOIN events e ON json_extract(e.target,'$.sessionId')=s.id
      AND json_extract(e.target,'$.conversationId')=s.conversation
      AND json_extract(e.target,'$.environmentId')=?
      AND json_extract(e.target,'$.workspaceId')=s.workspace
    WHERE s.workspace=? AND e.kind='chat.task'
    ORDER BY e.sequence`).all(store.environmentId, workspace) as {
      id: string; conversation: string; provider: string; thread_id: string; payload: string; bindings: number
    }[]
  const destinations = new Map<string, { id: string; parentId: string; conversationId: string; workspaceId: string; title: string }>()
  for (const row of rows) {
    const task = JSON.parse(row.payload)
    if (typeof task.taskId !== 'string' || !task.taskId || typeof task.description !== 'string') continue
    // Legacy chat.task events were emitted only by Claude. A handoff makes that implicit source ambiguous.
    const linked = task.nativeThreadId === undefined && task.provider === undefined
      ? row.provider === 'claude' && row.bindings === 1
      : task.nativeThreadId === row.thread_id && task.provider === row.provider
    if (!linked) continue
    const id = 'native:' + JSON.stringify([row.id, row.conversation, row.provider, row.thread_id, task.taskId])
    destinations.set(id, { id, parentId: row.id, conversationId: row.conversation, workspaceId: workspace, title: task.description })
  }
  return [...destinations.values()]
}

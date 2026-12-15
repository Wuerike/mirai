import type { Store } from '../storage/database'
import type { ChatSession } from './delegate'

export function initAccessState(store: Store) {
  // Previous versions did not record whether a mode had been chosen or inherited.
  if (!store.sql.prepare("SELECT 1 FROM pragma_table_info('chat_sessions') WHERE name='access_source'").get())
    store.sql.exec("ALTER TABLE chat_sessions ADD COLUMN access_source TEXT NOT NULL DEFAULT 'explicit' CHECK(access_source IN ('explicit','inherited'))")
}

/** Only a prompt submitted to this conversation for the calling turn can carry a choice. */
export function humanTurnPrompt(store: Store, session: ChatSession, turn: string | undefined) {
  if (!turn) return
  const events = store.sql.prepare(`SELECT sequence,kind,json_extract(target,'$.turnId') AS turn,
    json_extract(payload,'$.initiator') AS initiator FROM events
    WHERE json_extract(target,'$.sessionId')=? AND json_extract(target,'$.conversationId')=?
    AND (kind='turn.started' OR kind='turn.completed') ORDER BY sequence DESC LIMIT 2`)
    .all(session.id,session.conversation)
  const [current, previous] = events
  if (current?.kind !== 'turn.started' || current.turn !== turn || current.initiator === 'agent') return
  const prompt = store.sql.prepare(`SELECT e.sequence, e.operation_id AS operation, e.payload,
    json_extract(o.request,'$.action') AS action FROM events e LEFT JOIN operations o ON e.operation_id=o.id
    WHERE json_extract(e.target,'$.sessionId')=? AND json_extract(e.target,'$.conversationId')=? AND e.kind='chat.message'
    AND e.sequence>? AND (e.sequence<? OR json_extract(e.payload,'$.steer')=1)
    ORDER BY e.sequence DESC LIMIT 1`).get(session.id,session.conversation,Number(previous?.sequence ?? 0),Number(current.sequence))
  if (prompt?.action !== 'chat.send') return
  const payload = JSON.parse(String(prompt.payload))
  if (payload.role === 'user' && typeof payload.text === 'string')
    return { text: payload.text as string, sequence: Number(prompt.sequence), operation: String(prompt.operation) }
}

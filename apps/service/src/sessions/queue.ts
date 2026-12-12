import { appError } from "@mirai/contracts"
import { randomUUID } from 'node:crypto'
import type { Command, Data, Target } from '@mirai/contracts'
import type { Store } from '../storage/database'
import { attachmentList, type Attachment } from './attachments'

/** A message sent while a turn ran, waiting for the next one. */
export interface Queued { id: string; operation: string; text: string; attachments: Attachment[]; composed: boolean; paused: boolean }

export function initQueue(store: Store) {
  store.sql.exec(`CREATE TABLE IF NOT EXISTS chat_queue (id TEXT PRIMARY KEY, session TEXT NOT NULL REFERENCES chat_sessions(id),
    conversation TEXT NOT NULL, operation TEXT NOT NULL UNIQUE, text TEXT NOT NULL, attachments TEXT NOT NULL, composed INTEGER NOT NULL,
    position INTEGER NOT NULL, paused INTEGER NOT NULL)`)
}

/** The queued messages of a conversation, in sending order. */
export function queued(store: Store, target: Target): Queued[] {
  return store.sql.prepare('SELECT * FROM chat_queue WHERE session=? AND conversation=? ORDER BY position')
    .all(target.sessionId ?? '', target.conversationId ?? '')
    .map(row => ({ id: String(row.id), operation: String(row.operation), text: String(row.text), attachments: attachmentList(JSON.parse(String(row.attachments))),
      composed: row.composed === 1, paused: row.paused === 1 }))
}

/** Appends queue.updated with the whole list. */
function publish(store: Store, request: Pick<Command, 'operationId' | 'target'>) {
  const items = queued(store, request.target)
  store.append(request, 'queue.updated', { items: items.map(({ id, text, attachments }) => ({ id, text, attachments })), paused: items.some(i => i.paused) })
}

/** Puts a message behind the others, inside the caller's operation so a repeated send enqueues once. A paused queue stays paused. */
export function enqueue(store: Store, request: Command, text: string, composed: boolean, attachments: Attachment[] = []): Data {
  const items = queued(store, request.target)
  const position = Number(store.sql.prepare('SELECT COALESCE(MAX(position),0)+1 AS next FROM chat_queue WHERE session=?').get(request.target.sessionId ?? '')?.next)
  store.sql.prepare('INSERT INTO chat_queue VALUES(?,?,?,?,?,?,?,?,?)').run(randomUUID(), request.target.sessionId ?? '', request.target.conversationId ?? '',
    request.operationId, text, JSON.stringify(attachments), Number(composed), position, Number(items.some(i => i.paused)))
  publish(store, request)
  return { accepted: true, queued: true }
}

export function remove(store: Store, request: Command): Data {
  return store.once(request, () => {
    const removed = store.sql.prepare('DELETE FROM chat_queue WHERE id=? AND session=? AND conversation=?')
      .run(String(request.payload.id), request.target.sessionId ?? '', request.target.conversationId ?? '')
    if (!removed.changes) throw appError('thisMessageIsNoLongerQueued')
    publish(store, request)
    return { removed: true }
  })
}

/** Replaces the text of a waiting message; one with images may be left without text. */
export function edit(store: Store, request: Command): Data {
  return store.once(request, () => {
    const text = typeof request.payload.text === 'string' ? request.payload.text : ''
    const item = queued(store, request.target).find(i => i.id === String(request.payload.id))
    if (!item) throw appError('thisMessageWasAlreadySent')
    if (!text.trim() && !item.attachments.length) throw appError('theMessageCannotBeEmpty')
    store.sql.prepare('UPDATE chat_queue SET text=? WHERE id=?').run(text, item.id)
    publish(store, request)
    return { edited: true }
  })
}

export function resume(store: Store, request: Command): Data {
  return store.once(request, () => {
    store.sql.prepare('UPDATE chat_queue SET paused=0 WHERE session=? AND conversation=?').run(request.target.sessionId ?? '', request.target.conversationId ?? '')
    publish(store, request)
    return { resumed: true }
  })
}

/** An interrupted or failed turn holds the queue until the person resumes it. */
export function pause(store: Store, request: Pick<Command, 'operationId' | 'target'>) {
  const items = queued(store, request.target)
  if (!items.length || items.every(i => i.paused)) return
  store.sql.prepare('UPDATE chat_queue SET paused=1 WHERE session=? AND conversation=?').run(request.target.sessionId ?? '', request.target.conversationId ?? '')
  publish(store, request)
}

/**
 * Takes the message to send: the first one unless the queue is paused, or the one named by `id`
 * ("Enviar agora"). The caller records and sends it, inside its own operation when it has one.
 */
export function next(store: Store, request: Pick<Command, 'operationId' | 'target'>, id?: string): Queued | undefined {
  const items = queued(store, request.target)
  const item = id === undefined ? (items[0]?.paused ? undefined : items[0]) : items.find(i => i.id === id)
  if (!item) return undefined
  store.sql.prepare('DELETE FROM chat_queue WHERE id=?').run(item.id)
  publish(store, request)
  return item
}

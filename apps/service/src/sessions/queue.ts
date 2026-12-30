import { validateCommand } from './commandRoute'
import { appError, command } from "@mirai/contracts"
import { createHash, randomUUID } from 'node:crypto'
import type { AccessMode, Command, Data, ProviderName, SessionMessageSender, Target } from '@mirai/contracts'
import type { Store } from '../storage/database'
import { attachmentList, type Attachment } from './attachments'

/** A message sent while a turn ran, waiting for the next one. */
export interface MessageRoute { origin: Target; originMode: AccessMode; provider: ProviderName; thread: string; approved?: boolean }
export interface Queued { id: string; operation: string; text: string; attachments: Attachment[]; composed: boolean; paused: boolean; sender?: SessionMessageSender; route?: MessageRoute }

export function sessionMessageOperation(origin: Target, key: string) {
  const source = JSON.stringify([origin.environmentId, origin.workspaceId, origin.sessionId, origin.conversationId, key])
  return 'session-message-' + createHash('sha256').update(source).digest('hex')
}

export function initQueue(store: Store) {
  store.sql.exec(`CREATE TABLE IF NOT EXISTS chat_queue (id TEXT PRIMARY KEY, session TEXT NOT NULL REFERENCES chat_sessions(id),
    conversation TEXT NOT NULL, operation TEXT NOT NULL UNIQUE, text TEXT NOT NULL, attachments TEXT NOT NULL, composed INTEGER NOT NULL,
    position INTEGER NOT NULL, paused INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS chat_queue_session_order ON chat_queue(session,conversation,position);
    CREATE TABLE IF NOT EXISTS chat_queue_senders (id TEXT PRIMARY KEY REFERENCES chat_queue(id) ON DELETE CASCADE, sender TEXT NOT NULL)`)
}

/** The queued messages of a conversation, in sending order. */
export function queued(store: Store, target: Target): Queued[] {
  return store.sql.prepare(`SELECT q.*, m.sender FROM chat_queue q LEFT JOIN chat_queue_senders m USING(id)
    WHERE q.session=? AND q.conversation=? ORDER BY q.position`)
    .all(target.sessionId ?? '', target.conversationId ?? '')
    .map(row => {
      const sender: (SessionMessageSender & { route?: MessageRoute }) | undefined = typeof row.sender === 'string' ? JSON.parse(row.sender) : undefined
      return { id: String(row.id), operation: String(row.operation), text: String(row.text), attachments: attachmentList(JSON.parse(String(row.attachments))),
        composed: row.composed === 1, paused: row.paused === 1,
        ...(sender && { sender: { sessionId: sender.sessionId, title: sender.title }, route: sender.route }) }
    })
}

export function recordRouteDecision(store: Store, id: string, approved: boolean) {
  store.sql.prepare("UPDATE chat_queue_senders SET sender=json_set(sender,'$.route.approved',json(?)) WHERE id=?")
    .run(JSON.stringify(approved),id)
}

/** Appends queue.updated with the whole list. */
function publish(store: Store, request: Pick<Command, 'operationId' | 'target'>,cause?:string) {
  const items = queued(store, request.target)
  store.append(request, 'queue.updated', { items: items.map(({ id, text, attachments, sender }) =>
    ({ id, text, attachments, ...(sender && { sender }) })), paused: items.some(i => i.paused),...(cause&&{cause}) })
}

/** Puts a message behind the others, inside the caller's operation so a repeated send enqueues once. A paused queue stays paused. */
export function enqueue(store: Store, request: Command, text: string, composed: boolean, attachments: Attachment[] = [], sender?: SessionMessageSender & { route?: MessageRoute }): Data {
  const items = queued(store, request.target)
  const position = Number(store.sql.prepare('SELECT COALESCE(MAX(position),0)+1 AS next FROM chat_queue WHERE session=?').get(request.target.sessionId ?? '')?.next)
  const id = randomUUID()
  store.sql.prepare('INSERT INTO chat_queue VALUES(?,?,?,?,?,?,?,?,?)').run(id, request.target.sessionId ?? '', request.target.conversationId ?? '',
    request.operationId, text, JSON.stringify(attachments), Number(composed), position, Number(items.some(i => i.paused)))
  if (sender) store.sql.prepare('INSERT INTO chat_queue_senders VALUES(?,?)').run(id, JSON.stringify(sender))
  publish(store, request)
  return { accepted: true, queued: true }
}

function queueState(store:Store,request:Command){
  const items=queued(store,request.target)
  const {expectedIds,expectedText,id}=request.payload
  if(request.action==='chat.queue.resume'){
    if(!items.length)return 'gone'
    return Array.isArray(expectedIds)&&expectedIds.length===items.length&&
      items.every((item,index)=>item.paused&&item.id===expectedIds[index])?'waiting':'changed'
  }
  const item=items.find(item=>item.id===id)
  if(!item)return 'gone'
  return item.text===expectedText?'waiting':'changed'
}

export function checkQueueVersion(store:Store,request:Command){
  const field=request.action==='chat.queue.resume'?'expectedIds':'expectedText'
  if(field in request.payload&&queueState(store,request)!=='waiting')throw appError('thisMessageIsNoLongerQueued')
}

/** Report only the exact receipt or whether the same selection is still waiting. */
export function queueStatus(store:Store,request:Command):Data{
  const {operationId,action,...payload}=request.payload
  if(typeof operationId!=='string'||typeof action!=='string'||
    !['chat.queue.resume','chat.queue.remove','chat.queue.edit','chat.queue.sendNow'].includes(action))return {status:'unknown'}
  const original=command(action,request.target,payload,operationId)
  try{
    if(store.receipt(original))return {status:'applied'}
  }catch{return {status:'unknown'}}
  return {status:queueState(store,original)}
}

export function remove(store: Store, request: Command): Data {
  return store.once(request, () => {
    checkQueueVersion(store,request)
    const removed = store.sql.prepare('DELETE FROM chat_queue WHERE id=? AND session=? AND conversation=?')
      .run(String(request.payload.id), request.target.sessionId ?? '', request.target.conversationId ?? '')
    if (!removed.changes) throw appError('thisMessageIsNoLongerQueued')
    publish(store, request)
    return { removed: true }
  })
}

/** Replaces the text of a waiting message; one with images may be left without text. */
export function edit(store: Store, request: Command, provider:ProviderName|undefined): Data {
  return store.once(request, () => {
    checkQueueVersion(store,request)
    const text = typeof request.payload.text === 'string' ? request.payload.text : ''
    const item = queued(store, request.target).find(i => i.id === String(request.payload.id))
    if (!item) throw appError('thisMessageWasAlreadySent')
    if (item.sender) throw appError('sessionMessagesCannotBeEdited')
    if (!text.trim() && !item.attachments.length) throw appError('theMessageCannotBeEmpty')
    validateCommand(provider,text)
    store.sql.prepare('UPDATE chat_queue SET text=? WHERE id=?').run(text, item.id)
    publish(store, request)
    return { edited: true }
  })
}

export function resume(store: Store, request: Command): Data {
  return store.once(request, () => {
    checkQueueVersion(store,request)
    store.sql.prepare('UPDATE chat_queue SET paused=0 WHERE session=? AND conversation=?').run(request.target.sessionId ?? '', request.target.conversationId ?? '')
    publish(store, request)
    return { resumed: true }
  })
}

/** An interrupted or failed turn holds the queue until the person resumes it. */
export function pause(store: Store, request: Pick<Command, 'operationId' | 'target'>,cause?:string) {
  const items = queued(store, request.target)
  if (!items.length || items.every(i => i.paused)) return
  store.sql.prepare('UPDATE chat_queue SET paused=1 WHERE session=? AND conversation=?').run(request.target.sessionId ?? '', request.target.conversationId ?? '')
  publish(store, request,cause)
}

/**
 * Takes the message to send: the first one unless the queue is paused, or the one named by `id`
 * ("Enviar agora"). The caller records and sends it, inside its own operation when it has one.
 */
export function next(store: Store, request: Pick<Command, 'operationId' | 'target'>, id?: string): Queued | undefined {
  const items = queued(store, request.target)
  const item = id === undefined ? (items[0]?.paused ? undefined : items[0]) : items.find(i => i.id === id)
  if (!item) return undefined
  if (id !== undefined && item.sender) throw appError('sessionMessagesFollowQueueOrder')
  store.sql.prepare('DELETE FROM chat_queue WHERE id=?').run(item.id)
  publish(store, request)
  return item
}

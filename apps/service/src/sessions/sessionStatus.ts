import type { Store } from '../storage/database'
import type { ChatSession } from './chats'

export type SessionStatus='created'|'in_use'|'ended'

export function hasConversationUse(store:Store,{id,conversation}:ChatSession){
  return !!store.sql.prepare(`SELECT 1 FROM events WHERE kind IN ('chat.message','turn.started')
    AND json_extract(target,'$.sessionId')=? AND json_extract(target,'$.conversationId')=? LIMIT 1`).get(id,conversation)
}

// A missing cursor or incomplete legacy history cannot establish that a thread is unused.
export function sessionStatus(store:Store,session:ChatSession):SessionStatus{
  if(session.ended_at!==null)return 'ended'
  const {sql}=store
  const {conversation,id}=session
  if(!sql.prepare(`SELECT 1 FROM events WHERE kind='session.opened'
    AND json_extract(target,'$.conversationId')=? AND json_extract(target,'$.sessionId')=?`).get(conversation,id))return 'in_use'
  if(sql.prepare(`SELECT 1 FROM native_conversations WHERE conversation=? AND last_sequence>0`).get(conversation))return 'in_use'
  if(session.thread_id&&!sql.prepare(`SELECT 1 FROM native_conversations WHERE session_id=? AND conversation=?
    AND provider=? AND thread_id=? AND last_sequence=0`).get(id,conversation,session.provider??'claude',session.thread_id))return 'in_use'
  if(sql.prepare(`SELECT 1 FROM events WHERE json_extract(target,'$.sessionId')=?
    AND json_extract(target,'$.conversationId')=? AND (kind LIKE 'turn.%' OR kind IN
    ('chat.message','chat.item','chat.task','chat.messageDelivery','chat.failed','chat.request')) LIMIT 1`).get(id,conversation))return 'in_use'
  return 'created'
}

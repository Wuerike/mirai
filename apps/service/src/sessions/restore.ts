import { randomUUID } from 'node:crypto'
import { command, type Command, type Target } from '@mirai/contracts'
import type { Chats, ChatSession } from './delegate'
import type { Store } from '../storage/database'

export function initRestore(store:Store) {
  store.sql.exec(`CREATE UNIQUE INDEX IF NOT EXISTS principal_per_workspace ON chat_sessions(workspace) WHERE role='principal';
    CREATE TABLE IF NOT EXISTS previous_conversations (conversation TEXT PRIMARY KEY,session_id TEXT NOT NULL REFERENCES chat_sessions(id),thread_id TEXT);
    CREATE TABLE IF NOT EXISTS history_consent (conversation TEXT PRIMARY KEY, operation TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS navigation (singleton INTEGER PRIMARY KEY CHECK(singleton=1),session_id TEXT NOT NULL REFERENCES chat_sessions(id));`)
}

export function selectSession(chats:Chats, req:Command) {
  return chats.store.once(req,()=>{
    const session=chats.session(req.target)
    chats.store.sql.prepare('INSERT OR REPLACE INTO navigation VALUES(1,?)').run(session.id)
    chats.store.append(req,'navigation.selected',{time:Date.now()})
    return {target:chats.target(session)}
  })
}

export function readNavigation(chats:Chats) {
  const row=chats.store.sql.prepare('SELECT s.* FROM navigation JOIN chat_sessions s ON s.id=navigation.session_id').get() as unknown as ChatSession|undefined
  return {target:row ? chats.target(row) : null}
}

export function archiveConversation(chats:Chats, req:Command) {
  return chats.store.once(req,()=>{
    const current=chats.session(req.target)
    if (current.role!=='principal') throw Error('Selecione a conversa principal para reiniciar')
    const sql=chats.store.sql
    sql.prepare('INSERT INTO previous_conversations VALUES(?,?,?)').run(current.conversation,current.id,current.thread_id)
    const conversation=randomUUID()
    sql.prepare('UPDATE chat_sessions SET conversation=?,thread_id=NULL WHERE id=?').run(conversation,current.id)
    const target={...chats.target(current),conversationId:conversation}
    // No external turn exists for an unattempted result. An uncertain or previously attempted
    // delivery keeps its original conversation for reconciliation and human review.
    sql.prepare(`UPDATE chat_deliveries SET target=? WHERE state='queued'
      AND json_extract(target,'$.sessionId')=? AND json_extract(target,'$.conversationId')=?
      AND NOT EXISTS (SELECT 1 FROM events WHERE operation_id=chat_deliveries.operation AND kind='delivery.sending')`)
      .run(JSON.stringify(target),current.id,current.conversation)
    chats.store.append({...req,target},'session.reset',{previous:current.conversation})
    return {target}
  }) as {target:Target}
}

export function allowHistory(chats:Chats,req:Command) {
  return chats.store.once(req,()=>{
    const session=chats.session(req.target)
    if (session.role!=='principal' || !chats.store.sql.prepare('SELECT 1 FROM previous_conversations WHERE session_id=?').get(session.id))
      throw Error('Sem conversas anteriores nesta principal')
    chats.store.sql.prepare('INSERT OR REPLACE INTO history_consent VALUES(?,?)').run(session.conversation,req.operationId)
    chats.store.append(req,'history.allowed',{})
    return {allowed:true}
  })
}

export function previousMessages(chats:Chats, session:ChatSession) {
  const sql=chats.store.sql
  chats.session(chats.target(session))
  if (!sql.prepare('SELECT 1 FROM history_consent WHERE conversation=?').get(session.conversation))
    throw Error('Autorize a leitura das conversas anteriores nesta sessão.')
  const rows=sql.prepare(`SELECT p.conversation,json_extract(e.payload,'$.role') AS role,json_extract(e.payload,'$.text') AS text
    FROM events e JOIN previous_conversations p ON json_extract(e.target,'$.conversationId')=p.conversation
    WHERE p.session_id=? AND e.kind='chat.message' ORDER BY e.sequence`).all(session.id)
  return JSON.stringify(rows)
}

export async function restorePrincipals(chats:Chats) {
  const rows=chats.store.sql.prepare("SELECT * FROM chat_sessions WHERE role='principal' AND workspace NOT IN (SELECT workspace_id FROM archived_workspaces)").all() as unknown as ChatSession[]
  await Promise.all(rows.map(async row=>{
    try { await chats.connect(row); chats.store.append(command('chat.resume',chats.target(row)),'provider.restored',{}) }
    catch { /* connect persists the intervention in the affected session. */ }
  }))
}

import { blockedError, appError } from "@mirai/contracts"
import { randomUUID } from 'node:crypto'
import { type Command, type Target } from '@mirai/contracts'
import type { Chats, ChatSession } from './delegate'
import type { Store } from '../storage/database'
import { initNativeConversations } from './nativeConversations'
import { conversationBlockers } from './lifecycle'

export function initRestore(store:Store) {
  store.transaction(()=>{
    store.sql.exec(`DROP INDEX IF EXISTS principal_per_workspace;
    UPDATE chat_sessions SET role='independent' WHERE role='principal';
    CREATE TABLE IF NOT EXISTS previous_conversations (conversation TEXT PRIMARY KEY,session_id TEXT NOT NULL REFERENCES chat_sessions(id),thread_id TEXT);
    CREATE TABLE IF NOT EXISTS history_consent (conversation TEXT PRIMARY KEY, operation TEXT NOT NULL);`)
    if (!store.sql.prepare('PRAGMA table_info(chat_sessions)').all().some(c=>c.name==='ended_at'))
      store.sql.exec('ALTER TABLE chat_sessions ADD COLUMN ended_at INTEGER')
    initNativeConversations(store)
    const legacy = store.sql.prepare('PRAGMA table_info(navigation)').all().some(c=>c.name==='session_id')
    if (legacy) store.sql.exec('ALTER TABLE navigation RENAME TO previous_navigation')
    store.sql.exec(`CREATE TABLE IF NOT EXISTS navigation (singleton INTEGER PRIMARY KEY CHECK(singleton=1),workspace_id TEXT NOT NULL)`)
    if (legacy) store.sql.exec(`INSERT INTO navigation SELECT 1,s.workspace FROM previous_navigation n JOIN chat_sessions s ON s.id=n.session_id;
      DROP TABLE previous_navigation`)
    // Older reset events kept the slash command only in the operation receipt.
    const resets=store.sql.prepare(`SELECT e.sequence,json_extract(o.request,'$.payload.text') AS text
      FROM events e JOIN operations o ON o.id=e.operation_id
      WHERE e.kind='session.reset' AND json_extract(e.payload,'$.command') IS NULL`).all()
    const setCommand=store.sql.prepare("UPDATE events SET payload=json_set(payload,'$.command',?) WHERE sequence=?")
    for (const reset of resets) setCommand.run(String(reset.text).trim(),reset.sequence)
    // Fork receipts identify the source even on databases which originally saved every branch with parent=NULL.
    const scoped=store.sql.prepare(`WITH RECURSIVE forks(source,child) AS (
      SELECT json_extract(request,'$.target.sessionId'),json_extract(result,'$.target.sessionId') FROM operations
      WHERE json_extract(request,'$.action')='chat.fork'
    ), scoped(id,owner) AS (
      SELECT id,id FROM chat_sessions WHERE delegation IS NOT NULL
      UNION SELECT f.child,s.owner FROM forks f JOIN scoped s ON f.source=s.id
    ) UPDATE chat_sessions AS branch SET parent=(SELECT owner FROM scoped WHERE id=branch.id)
      WHERE role='branch' AND parent IS NULL AND id IN (SELECT id FROM scoped) RETURNING *`).all() as unknown as ChatSession[]
    const capped=store.sql.prepare(`UPDATE chat_sessions AS child SET accessMode=(SELECT p.accessMode FROM chat_sessions p WHERE p.id=child.parent)
      WHERE role='branch' AND EXISTS (SELECT 1 FROM chat_sessions p WHERE p.id=child.parent AND
      ((p.accessMode='read-only' AND child.accessMode<>'read-only') OR (p.accessMode='workspace-write' AND child.accessMode='full-access'))) RETURNING *`).all() as unknown as ChatSession[]
    for(const s of [...scoped,...capped]) {
      const target={environmentId:store.environmentId,workspaceId:s.workspace,sessionId:s.id,conversationId:s.conversation}
      store.append({operationId:randomUUID(),target},'session.scope',{assignmentSession:s.parent,accessMode:s.accessMode})
    }
  })
}

export function selectActivity(store:Store, req:Command) {
  return store.once(req,()=>{
    const {environmentId,workspaceId}=req.target
    if (!store.sql.prepare('SELECT 1 FROM workspaces WHERE id=? AND ready=1').get(workspaceId ?? '')) throw appError('unknownActivity')
    const target={environmentId,workspaceId}
    store.sql.prepare('INSERT OR REPLACE INTO navigation VALUES(1,?)').run(workspaceId!)
    store.append({...req,target},'navigation.selected',{time:Date.now()})
    return {target}
  })
}

export function readNavigation(store:Store) {
  const row=store.sql.prepare('SELECT workspace_id FROM navigation').get()
  return {target:row ? {environmentId:store.environmentId,workspaceId:String(row.workspace_id)} : null}
}

export function archiveConversation(chats:Chats, req:Command) {
  return chats.store.once(req,()=>{
    const current=chats.session(req.target)
    if (current.role!=='independent') throw appError('selectAnIndependentSessionToRestart')
    const blockers=conversationBlockers(chats.store,current)
    if(blockers.length) throw blockedError('cannotRestart',blockers,'; ')
    const sql=chats.store.sql
    sql.prepare('INSERT INTO previous_conversations VALUES(?,?,?)').run(current.conversation,current.id,current.thread_id)
    const conversation=randomUUID()
    sql.prepare('UPDATE chat_sessions SET conversation=?,thread_id=NULL WHERE id=?').run(conversation,current.id)
    const target={...chats.target(current),conversationId:conversation}
    chats.deliveries.resetTarget(chats.target(current),target)
    chats.store.append({...req,target},'session.reset',{previous:current.conversation,command:String(req.payload.text).trim()})
    return {target}
  }) as {target:Target}
}

export function allowHistory(chats:Chats,req:Command) {
  return chats.store.once(req,()=>{
    const session=chats.session(req.target)
    if (session.role!=='independent' || !chats.store.sql.prepare('SELECT 1 FROM previous_conversations WHERE session_id=?').get(session.id))
      throw appError('noEarlierConversationsInThisSession')
    chats.store.sql.prepare('INSERT OR REPLACE INTO history_consent VALUES(?,?)').run(session.conversation,req.operationId)
    chats.store.append(req,'history.allowed',{})
    return {allowed:true}
  })
}

export function previousMessages(chats:Chats, session:ChatSession) {
  const sql=chats.store.sql
  chats.session(chats.target(session))
  if (!sql.prepare('SELECT 1 FROM history_consent WHERE conversation=?').get(session.conversation))
    throw appError('authorizeReadingEarlierConversationsInThisSession')
  // Claude's answers are the finished top-level text items of the timeline.
  const rows=sql.prepare(`SELECT p.conversation,COALESCE(json_extract(e.payload,'$.role'),'assistant') AS role,json_extract(e.payload,'$.text') AS text
    FROM events e JOIN previous_conversations p ON json_extract(e.target,'$.conversationId')=p.conversation
    WHERE p.session_id=? AND (e.kind='chat.message' OR (e.kind='chat.item' AND json_extract(e.payload,'$.kind')='text'
      AND json_extract(e.payload,'$.streaming')=0 AND json_extract(e.payload,'$.parentId') IS NULL)) ORDER BY e.sequence`).all(session.id)
  return JSON.stringify(rows)
}

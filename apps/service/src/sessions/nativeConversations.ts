import type { Store } from '../storage/database'
import type { ChatSession } from './chats'

/** Runs inside the restore transaction. Legacy references belong to Claude, including resets. */
export function initNativeConversations(store:Store) {
  const {sql}=store
  if(sql.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='native_conversations'").get()) return
  if(!sql.prepare("SELECT 1 FROM pragma_table_info('chat_sessions') WHERE name='provider'").get())
    sql.exec("ALTER TABLE chat_sessions ADD COLUMN provider TEXT NOT NULL DEFAULT 'claude'")
  sql.exec(`
    CREATE TABLE native_conversations (
      session_id TEXT NOT NULL REFERENCES chat_sessions(id) ON DELETE CASCADE,
      conversation TEXT NOT NULL, provider TEXT NOT NULL, thread_id TEXT NOT NULL, last_sequence INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY(conversation,provider)
    );
    WITH legacy(session,conversation,thread) AS (
      SELECT id,conversation,thread_id FROM chat_sessions WHERE thread_id IS NOT NULL
      UNION ALL SELECT session_id,conversation,thread_id FROM previous_conversations WHERE thread_id IS NOT NULL
    ) INSERT INTO native_conversations
      SELECT session,conversation,'claude',thread,COALESCE((
        SELECT MAX(e.sequence) FROM events e WHERE json_extract(e.target,'$.sessionId')=legacy.session
        AND json_extract(e.target,'$.conversationId')=legacy.conversation
        AND e.kind IN ('chat.message','chat.item','turn.completed')
        AND NOT EXISTS (SELECT 1 FROM events failed WHERE failed.operation_id=e.operation_id AND failed.kind='chat.failed')
      ),0) FROM legacy;
    CREATE TRIGGER native_thread_created AFTER INSERT ON chat_sessions WHEN NEW.thread_id IS NOT NULL BEGIN
      INSERT INTO native_conversations(session_id,conversation,provider,thread_id)
        VALUES(NEW.id,NEW.conversation,NEW.provider,NEW.thread_id);
    END;
    CREATE TRIGGER native_thread_changed AFTER UPDATE OF thread_id ON chat_sessions WHEN NEW.thread_id IS NOT NULL BEGIN
      INSERT INTO native_conversations(session_id,conversation,provider,thread_id)
        VALUES(NEW.id,NEW.conversation,NEW.provider,NEW.thread_id)
        ON CONFLICT(conversation,provider) DO UPDATE SET thread_id=excluded.thread_id;
    END;`)
}

export function advanceNativeCursor(store:Store,session:Pick<ChatSession,'conversation'|'provider'|'thread_id'>,sequence:number) {
  if(!store.sql.isOpen) return
  store.sql.prepare(`UPDATE native_conversations SET last_sequence=MAX(last_sequence,?)
    WHERE conversation=? AND provider=? AND thread_id=?`).run(sequence,session.conversation,session.provider ?? 'claude',session.thread_id)
}

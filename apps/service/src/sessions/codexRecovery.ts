import { ApplicationError, appError, command, type Target } from '@mirai/contracts'
import { archived } from '../lifecycle/archive'
import type { ChatProvider, OpenOptions } from '../providers/provider'
import type { Store } from '../storage/database'
import type { ChatSession } from './chats'
import { sessionStatus } from './sessionStatus'

const catalogVersion = 9

export function hasCurrentCatalog(store:Store, session:ChatSession, thread:string) {
  return !!store.sql.prepare(`SELECT 1 FROM native_session_tool_catalogs
    WHERE conversation=? AND provider='codex' AND thread=? AND version>=?`).get(session.conversation,thread,catalogVersion)
}

export function registerCatalog(store:Store, session:ChatSession, thread:string) {
  store.sql.prepare(`INSERT OR IGNORE INTO native_session_tool_catalogs(conversation,provider,thread,version)
    VALUES(?,'codex',?,?)`).run(session.conversation,thread,catalogVersion)
}

// Only for recovery. Check again inside the transaction before replacing the thread.
function canReplaceEmptyThread(store:Store,session:ChatSession){
  if(sessionStatus(store,session)!=='created')return false
  const {sql}=store
  return !sql.prepare('SELECT 1 FROM chat_queue WHERE session=?').get(session.id)
    && !sql.prepare('SELECT 1 FROM agent_handoffs WHERE conversation=?').get(session.conversation)
    && !sql.prepare(`SELECT 1 FROM operations WHERE json_extract(request,'$.action')='chat.send'
      AND json_extract(request,'$.target.conversationId')=? LIMIT 1`).get(session.conversation)
}

interface RecoveryAttempt {
  store:Store
  session:ChatSession
  target:Target
  priorThread:string
  options:OpenOptions
  error:unknown
  current():boolean
  latest():ChatSession
  close():void|Promise<void>
  recovery:NonNullable<ChatProvider['historyRecovery']>
  replace():Promise<string>
}

export async function recoverCodexThread(attempt:RecoveryAttempt) {
  const {store,session,target,priorThread,options,error}=attempt
  function current(){
    if(!attempt.current() || options.signal?.aborted || archived(store,session.workspace))return false
    const now=attempt.latest()
    return now.thread_id===priorThread && now.provider===session.provider && now.ended_at===null &&
      now.accessMode===session.accessMode && now.next_access_mode===session.next_access_mode &&
      now.model===session.model && now.effort===session.effort
  }
  if(!(error instanceof ApplicationError) || error.issue.code!=='codexHistoryUnavailable' ||
    options.strictResume || options.summary || options.catalogProbe || !current() || !canReplaceEmptyThread(store,session))throw error
  await attempt.close()
  if(!current() || !await attempt.recovery.confirmMissing(priorThread) || !current())throw error
  const thread=await attempt.replace()
  if(!attempt.current())throw appError('connectionClosed')
  // Recheck history after the final await, atomically with both native references.
  store.transaction(()=>{
    if(thread===priorThread || !current() || !canReplaceEmptyThread(store,session))
      throw appError('nativeConversationUnverified')
    store.sql.prepare('UPDATE chat_sessions SET thread_id=? WHERE id=?').run(thread,session.id)
    store.sql.prepare("DELETE FROM native_session_tool_catalogs WHERE conversation=? AND provider='codex' AND thread=?")
      .run(session.conversation,priorThread)
    registerCatalog(store,session,thread)
    store.append(command('provider.reconnect',target),'provider.restored',{})
  })
  return thread
}

import { createHash } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import { appError, type Command, type Data } from '@mirai/contracts'
import type { Store } from '../storage/database'
import { advanceNativeCursor } from './nativeConversations'
import { readSessionView, type SessionViewOrigin } from './sessionViewState'

export interface NativeViewHistory extends SessionViewOrigin {
  since: Data | null
  complete: boolean
  messages: readonly { id: string; role: 'user' | 'assistant'; text: string; at: number }[]
  unmaterialized?:true
}

export function requireNativeHistory(origin:SessionViewOrigin,history:NativeViewHistory) {
  if (history.complete!==true || history.provider!==origin.provider || history.threadId!==origin.threadId ||
      history.profile!==origin.profile || history.cwd!==origin.cwd ||
      history.messages.some(m=>typeof m.id!=='string' || !m.id || !['user','assistant'].includes(m.role) ||
        typeof m.text!=='string' || !Number.isFinite(m.at))) throw appError('nativeHistoryUnverified')
}

export function importNativeHistory(store: Store, request: Command, generation: string, history: NativeViewHistory) {
  store.checkTarget(request)
  const { environmentId, workspaceId, sessionId, conversationId }=request.target
  if (!workspaceId || !sessionId || !conversationId) throw appError('invalidConversationTarget')
  return store.transaction(() => {
    const view=readSessionView(store,sessionId)
    if (!view || view.generation!==generation || view.phase!=='returning') throw appError('operationInProgress')
    const { provider, threadId, cwd }=view
    const linked=store.sql.prepare(`SELECT 1 FROM chat_sessions s JOIN native_conversations n ON
      n.session_id=s.id AND n.conversation=s.conversation AND n.provider=s.provider AND n.thread_id=s.thread_id
      WHERE s.id=? AND s.workspace=? AND s.conversation=? AND s.provider=? AND s.thread_id=? AND s.cwd=? AND s.ended_at IS NULL`)
      .get(sessionId,workspaceId,conversationId,provider,threadId,cwd)
    if (!linked || view.conversation!==conversationId) throw appError('nativeHistoryUnverified')
    requireNativeHistory(view,history)

    const nativeKey=[sessionId,conversationId,provider,threadId]
    const receipt=store.sql.prepare(`SELECT sequence FROM native_history_receipts
      WHERE session_id=? AND conversation=? AND provider=? AND thread_id=? AND message_id=?`)
    if (!isDeepStrictEqual(history.since,view.checkpoint)) {
      if (isDeepStrictEqual(history.checkpoint,view.checkpoint) && history.messages.every(m=>receipt.get(...nativeKey,m.id))) return 0
      throw appError('nativeHistoryUnverified')
    }
    const record=store.sql.prepare(`INSERT INTO native_history_receipts
      (session_id,conversation,provider,thread_id,message_id,sequence) VALUES(?,?,?,?,?,?)`)
    const scope={ operationId:request.operationId,target:{environmentId,workspaceId,sessionId,conversationId} }
    let added=0,lastSequence=0
    for (const { id,role,text,at } of history.messages) {
      if (receipt.get(...nativeKey,id)) continue
      const source='terminal'
      const itemId='terminal:'+createHash('sha256').update(JSON.stringify([...nativeKey,id])).digest('hex')
      const event=role==='user'
        ? store.append(scope,'chat.message',{role,text,at,source})
        : store.append(scope,'chat.item',{kind:'text',itemId,text,at,streaming:false,provider,source})
      record.run(...nativeKey,id,event.sequence)
      lastSequence=event.sequence
      added++
    }
    if (lastSequence) advanceNativeCursor(store,{conversation:conversationId,provider,thread_id:threadId},lastSequence)
    store.sql.prepare('UPDATE session_view_transitions SET checkpoint=? WHERE session_id=? AND generation=?')
      .run(history.checkpoint===null ? null : JSON.stringify(history.checkpoint),sessionId,generation)
    return added
  })
}

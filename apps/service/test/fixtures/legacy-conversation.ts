import { command, type Target } from '@mirai/contracts'
import { randomUUID } from 'node:crypto'
import type { Store } from '../../src/storage/database'

/** Writes the profile records from old versions that kept the shortcut only in the operation receipt. */
export function legacyConversation(store:Store,target:Target,shortcut:'/new'|'/clear',text:string):Target {
  const request=command('chat.send',target,{text:shortcut})
  const next={...target,conversationId:randomUUID()}
  store.append(command('provider.event',target),'chat.message',{role:'user',text,at:1})
  store.once(request,()=>{
    store.sql.prepare(`INSERT INTO previous_conversations(conversation,session_id,thread_id)
      SELECT conversation,id,thread_id FROM chat_sessions WHERE id=?`).run(target.sessionId!)
    store.sql.prepare('UPDATE chat_sessions SET conversation=?,thread_id=NULL WHERE id=?').run(next.conversationId,target.sessionId!)
    store.append({...request,target:next},'session.reset',{previous:target.conversationId})
    return {target:next}
  })
  return next
}

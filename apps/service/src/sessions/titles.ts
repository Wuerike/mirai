import { parseEvent, readTitleOffer, projectSessionTitles, type Locale, type Command, type TitleOffer } from '@mirai/contracts'
import type { ChatSession } from './chats'
import type { Store } from '../storage/database'

export function activitySessionTitles(store: Store, workspace: string, language: Locale, through = Number.MAX_SAFE_INTEGER) {
  const events = store.sql.prepare(`SELECT * FROM events
    WHERE kind IN ('session.opened','session.reset','session.renamed','session.titleDecided') AND json_extract(target,'$.workspaceId')=? AND sequence<=?
    ORDER BY sequence`).all(workspace,through).map(row => parseEvent({
      sequence: row.sequence, operationId: row.operation_id, kind: row.kind,
      target: JSON.parse(String(row.target)), payload: JSON.parse(String(row.payload)),
    }))
  return projectSessionTitles(events, language)
}

export function pendingTitleOffer(session: ChatSession) {
  if (session.title_is_default !== 1 || !session.title_suggestion) return
  try { return readTitleOffer(JSON.parse(session.title_suggestion)) }
  catch { return undefined }
}

/** Called inside the transaction recording the human prompt or a completed turn. */
export function expirePendingTitleOffer(store:Store,session:ChatSession,request:Pick<Command,'target'|'operationId'>) {
  const row = store.sql.prepare('SELECT title_is_default,title_suggestion FROM chat_sessions WHERE id=?').get(session.id)
  if (!row) return
  const offer = pendingTitleOffer({...session,title_is_default:Number(row.title_is_default),
    title_suggestion:row.title_suggestion===null?null:String(row.title_suggestion)})
  if (!offer) return
  store.sql.prepare("UPDATE chat_sessions SET title_suggestion='' WHERE id=?").run(session.id)
  store.append(request,'session.titleDecided',{offerId:offer.id,decision:'ignored'})
}

export function publishTitleOffer(store:Store,session:ChatSession,request:Pick<Command,'target'|'operationId'>,offer:TitleOffer,hasHumanQueue:boolean) {
  const result = store.sql.prepare(`UPDATE chat_sessions SET title_suggestion=? WHERE id=? AND conversation=? AND ended_at IS NULL
    AND title_is_default=1 AND title_suggestion IS NULL`).run(hasHumanQueue?'':JSON.stringify(offer),session.id,offer.conversationId)
  if (result.changes) {
    if (hasHumanQueue) store.append(request,'session.titleDecided',{offerId:offer.id,decision:'ignored'})
    else store.append(request,'session.titleSuggested',{offer})
  }
}

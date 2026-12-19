import { parseEvent, readTitleOffer, projectSessionTitles, type Locale } from '@mirai/contracts'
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

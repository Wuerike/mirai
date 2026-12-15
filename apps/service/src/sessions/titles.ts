import { parseEvent, projectSessionTitles, type Locale } from '@mirai/contracts'
import type { Store } from '../storage/database'

export function activitySessionTitles(store: Store, workspace: string, language: Locale) {
  const events = store.sql.prepare(`SELECT * FROM events
    WHERE kind IN ('session.opened','session.reset','session.renamed') AND json_extract(target,'$.workspaceId')=?
    ORDER BY sequence`).all(workspace).map(row => parseEvent({
      sequence: row.sequence, operationId: row.operation_id, kind: row.kind,
      target: JSON.parse(String(row.target)), payload: JSON.parse(String(row.payload)),
    }))
  return projectSessionTitles(events, language)
}

import { liveTerminalCount } from './environment/terminal'
import type { Store } from './storage/database'

const counts=new WeakMap<Store,{sequence:number;turns:number}>()

export function updateBlockers(store:Store) {
  const {sql}=store
  const previous=counts.get(store)
  const sequence=Number(sql.prepare('SELECT MAX(sequence) AS n FROM events').get()?.n ?? 0)
  let turns=previous?.turns ?? 0
  if(!previous || sequence<previous.sequence || sql.prepare(`SELECT 1 FROM events
      WHERE sequence>? AND kind IN ('turn.started','turn.completed') LIMIT 1`).get(previous.sequence)) {
    turns=Number(sql.prepare(`SELECT COUNT(*) AS n FROM (
      SELECT 1 FROM events WHERE kind IN ('turn.started','turn.completed')
      GROUP BY json_extract(target,'$.sessionId'),json_extract(target,'$.turnId')
      HAVING MAX(kind='turn.started') AND NOT MAX(kind='turn.completed')
    )`).get()?.n)
  }
  counts.set(store,{sequence,turns})
  return {turns,terminals:liveTerminalCount(store)}
}

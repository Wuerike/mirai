import type { DatabaseSync } from 'node:sqlite'

export function handoffContextPosition(sql:DatabaseSync,conversation:string):number {
  const row=sql.prepare(`SELECT MAX(sequence) AS seq FROM events WHERE json_extract(target,'$.conversationId')=? AND
    kind IN ('chat.message','chat.item','turn.completed','chat.rewound','session.provider','chat.model','chat.request','session.accessMode','session.scope')`).get(conversation)
  return Number(row?.seq??0)
}

import { attachmentList,loadImages,type Attachment } from './attachments'
import type { Content } from '../providers/provider'
import type { Store } from '../storage/database'
import type { ChatSession } from './delegate'

export interface ContextMessage {sequence:number;role:string;text:string;attachments?:Attachment[]}

export function contextMessages(store:Store,session:ChatSession,from:number,to:number):ContextMessage[]{
  // Keep turn boundaries before the destination's watermark: a later rewind can reach across it.
  const rows=store.sql.prepare(`SELECT sequence,kind,json_extract(target,'$.turnId') AS turn,payload FROM events
    WHERE json_extract(target,'$.sessionId')=? AND json_extract(target,'$.conversationId')=? AND sequence<=? AND (kind IN ('turn.started','chat.rewound') OR
    (sequence>? AND (kind='chat.message' OR (kind='chat.item' AND json_extract(payload,'$.parentId') IS NULL AND
    ((json_extract(payload,'$.kind')='text' AND json_extract(payload,'$.streaming')=0) OR
    (json_extract(payload,'$.kind')='tool' AND json_extract(payload,'$.state') IN ('failed','completed'))))))) ORDER BY sequence`).all(session.id,session.conversation,to,from)
  const entries:ContextMessage[]=[],starts=new Map<string,number>()
  let opener:number|undefined
  for(const row of rows){
    const p=JSON.parse(String(row.payload)),sequence=Number(row.sequence)
    if(row.kind==='turn.started'){
      starts.set(String(row.turn),opener??sequence)
      opener=undefined
    }else if(row.kind==='chat.rewound'){
      const start=starts.get(String(p.fromTurnId))
      if(start!==undefined){
        while(entries.length && entries[entries.length-1].sequence>=start)entries.pop()
        for(const [turn,at] of starts)if(at>=start)starts.delete(turn)
        opener=undefined
      }
    }else{
      // The opening prompt usually precedes turn.started and has no turn ID in the event log.
      if(row.kind==='chat.message' && (p.role==='user'||p.role==='result') && !p.steer && !starts.has(String(row.turn)))opener??=sequence
      const text=p.kind==='tool'?JSON.stringify({tool:p.name,input:p.input,result:p.output}):String(p.text??'')
      const attachments=attachmentList(p.attachments)
      entries.push({sequence,...attachments.length?{attachments}:{},role:row.kind==='chat.message'?String(p.role):String(p.provider??'claude'),text})
    }
  }
  return entries
}

/** The same conversation, in the order shown in the chat, up to the approved cut. */
export function handoffHistory(store:Store,session:ChatSession,cut:number):Content {
  const entries=contextMessages(store,session,0,cut)
  const images=entries.flatMap(entry=>loadImages(store,entry.attachments??[]))
  return {text:JSON.stringify(entries),...(images.length?{images}:{})}
}

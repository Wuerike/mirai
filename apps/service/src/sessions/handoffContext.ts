import { attachmentList,loadImages,type Attachment } from './attachments'
import { decodeSkillMentions, type Data } from '@mirai/contracts'
import type { Content } from '../providers/provider'
import type { Store } from '../storage/database'
import type { ChatSession } from './chats'

export interface ContextMessage {sequence:number;role:string;text:string;attachments?:Attachment[];itemId?:string;parentId?:string}

function finalizedItem(payload:Data){
  return payload.kind==='text'&&payload.streaming===false||
    payload.kind==='tool'&&payload.state!=='running'||
    payload.kind==='orphan'
}

function visibleContext(entries:ContextMessage[]){
  const items=new Map(entries.flatMap(entry=>entry.itemId?[[entry.itemId,entry] as const]:[]))
  return entries.filter(entry=>{
    const visited=new Set<string>()
    let parent=entry.parentId
    while(parent){
      const item=items.get(parent)
      if(!item||visited.has(parent))return false
      visited.add(parent)
      parent=item.parentId
    }
    return true
  })
}

export function contextMessages(store:Store,session:ChatSession,from:number,to:number,{full=false}={}):ContextMessage[]{
  // Keep turn boundaries before the destination's watermark: a later rewind can reach across it.
  const rows=store.sql.prepare(`SELECT sequence,kind,json_extract(target,'$.turnId') AS turn,payload FROM events
    WHERE json_extract(target,'$.sessionId')=? AND json_extract(target,'$.conversationId')=? AND sequence<=?
    AND (kind IN ('turn.started','chat.rewound') OR (sequence>? AND kind IN ('chat.message','chat.item')))
    ORDER BY sequence`).all(session.id,session.conversation,to,from).map(row=>({
      kind:row.kind,turn:row.turn,sequence:Number(row.sequence),payload:JSON.parse(String(row.payload)) as Data,
    }))
  // A timeline item keeps its original position when the provider updates its contents.
  const revisions=new Map<string,{sequence:number;payload:Data}>()
  if(full)for(const {kind,sequence,payload} of rows){
    if(kind!=='chat.item'||typeof payload.itemId!=='string')continue
    const prior=revisions.get(payload.itemId)
    revisions.set(payload.itemId,{sequence:prior?.sequence??sequence,payload})
  }
  const entries:ContextMessage[]=[],starts=new Map<string,number>()
  let opener:number|undefined
  for(const {kind,sequence,turn,payload} of rows){
    if(kind==='turn.started'){
      starts.set(String(turn),opener??sequence)
      opener=undefined
      continue
    }
    if(kind==='chat.rewound'){
      const start=starts.get(String(payload.fromTurnId))
      if(start!==undefined){
        while(entries.length && entries[entries.length-1].sequence>=start)entries.pop()
        for(const [id,at] of starts)if(at>=start)starts.delete(id)
        opener=undefined
      }
      continue
    }
    const revision=full&&kind==='chat.item'&&typeof payload.itemId==='string'?revisions.get(payload.itemId):undefined
    if(revision&&revision.sequence!==sequence)continue
    const p=revision?.payload??payload
    if(kind==='chat.item'){
      if(full&&!finalizedItem(p))continue
      if(!full&&(p.parentId!=null||!(p.kind==='text'&&p.streaming===false||
        p.kind==='tool'&&(p.state==='failed'||p.state==='completed'))))continue
    }
    // The opening prompt usually precedes turn.started and has no turn ID in the event log.
    if(kind==='chat.message' && (p.role==='user'||p.role==='result'||full&&p.role==='session') && p.source!=='terminal' &&
      !p.steer && !starts.has(String(turn)))opener??=sequence
    const raw=p.kind==='tool'?JSON.stringify({tool:p.name,input:p.input,result:p.output,...full?{state:p.state,patch:p.patch}:{}})
      :String((p.kind==='orphan'?p.output:p.text)??'')
    const text=kind==='chat.message'&&p.role==='user'?decodeSkillMentions(raw).text:raw
    const attachments=attachmentList(p.attachments)
    entries.push({sequence,role:kind==='chat.message'?String(p.role):String(p.provider??'claude'),text,
      ...attachments.length?{attachments}:{},
      ...full&&typeof p.itemId==='string'?{itemId:p.itemId}:{},
      ...full&&typeof p.parentId==='string'?{parentId:p.parentId}:{}})
  }
  return full?visibleContext(entries):entries
}

/** The same conversation, in the order shown in the chat, up to the approved cut. */
export function handoffHistory(store:Store,session:ChatSession,cut:number):Content {
  const entries=contextMessages(store,session,0,cut,{full:true})
  const images=entries.flatMap(entry=>loadImages(store,entry.attachments??[]))
  return {text:JSON.stringify(entries),...(images.length?{images}:{})}
}

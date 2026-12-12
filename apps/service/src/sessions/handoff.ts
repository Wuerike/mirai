import {isProviderName,type Command} from '@mirai/contracts'
import {archived} from '../lifecycle/archive'
import {requiresMediatedTools} from '../delegations/writeAccess'
import {conversationBlockers} from './lifecycle'
import type {Chats,ChatSession} from './delegate'
import type {Store} from '../storage/database'

export interface ContextMessage {sequence:number;role:string;text:string}
export function initHandoffs(store:Store){
  store.sql.exec(`CREATE TABLE IF NOT EXISTS agent_handoffs(
    id TEXT PRIMARY KEY,session_id TEXT NOT NULL,conversation TEXT NOT NULL,source TEXT NOT NULL,destination TEXT NOT NULL,
    start_seq INTEGER NOT NULL,end_seq INTEGER NOT NULL,requested_thread TEXT,access_mode TEXT NOT NULL,
    state TEXT NOT NULL,reviewed TEXT,thread TEXT,receipt TEXT)`)
}
export function handoffAvailable(chats:Chats,session:ChatSession){
  if(archived(chats.store,session.workspace))throw Error('Atividade arquivada')
  requiresMediatedTools(chats,session)
  const reasons=conversationBlockers(chats.store,session)
  if(reasons.length)throw Error('Troca indisponível: '+reasons.join(', '))
}
export function contextPosition(store:Store,session:ChatSession){
  const row=store.sql.prepare(`SELECT MAX(sequence) AS seq FROM events WHERE json_extract(target,'$.conversationId')=? AND
    kind IN ('chat.message','chat.item','turn.completed','session.provider','chat.request','session.accessMode')`).get(session.conversation)
  return Number(row?.seq??0)
}
function messages(store:Store,session:ChatSession,from:number,to:number):ContextMessage[]{
  const rows=store.sql.prepare(`SELECT sequence,kind,payload FROM events WHERE json_extract(target,'$.conversationId')=?
    AND sequence>? AND sequence<=? AND (kind='chat.message' OR (kind='chat.item' AND json_extract(payload,'$.parentId') IS NULL AND
    ((json_extract(payload,'$.kind')='text' AND json_extract(payload,'$.streaming')=0) OR
    (json_extract(payload,'$.kind')='tool' AND json_extract(payload,'$.state') IN ('failed','completed'))))) ORDER BY sequence`).all(session.conversation,from,to)
  return rows.map(row=>{
    const p=JSON.parse(String(row.payload))
    const text=p.kind==='tool'?JSON.stringify({tool:p.name,input:p.input,result:p.output}):String(p.text??'')
    return {sequence:Number(row.sequence),role:row.kind==='chat.message'?String(p.role):String(p.provider??'claude'),text}
  })
}
export async function previewHandoff(chats:Chats,request:Command){
  const session=chats.session(request.target),source=session.provider??'claude',destination=request.payload.provider
  if(!isProviderName(destination)||destination===source)throw Error('Escolha outro agente')
  handoffAvailable(chats,session)
  const store=chats.store
  const native=store.sql.prepare('SELECT thread_id,last_sequence FROM native_conversations WHERE conversation=? AND provider=?').get(session.conversation,destination)
  let fresh=false
  if(request.payload.replace){
    const failed=store.sql.prepare("SELECT id FROM agent_handoffs WHERE id=? AND session_id=? AND conversation=? AND destination=? AND state='resume_failed'").get(String(request.payload.replace),session.id,session.conversation,destination)
    if(!failed)throw Error('A retomada precisa falhar antes de substituir a conversa')
    fresh=true
  }
  const from=fresh?0:Number(native?.last_sequence??0),to=contextPosition(store,session)
  const entries=messages(store,session,from,to)
  let text='',reason=''
  try{if(entries.length)text=await chats.summarize(session,entries)}
  catch(error){reason=String(error)}
  return store.once(request,()=>{
    const latest=chats.session(request.target)
    handoffAvailable(chats,latest)
    if(latest.provider!==session.provider||latest.accessMode!==session.accessMode||contextPosition(store,latest)!==to)throw Error('Conversa alterada. Gere uma nova prévia.')
    const thread=fresh?null:native?.thread_id??null
    store.sql.prepare("INSERT INTO agent_handoffs(id,session_id,conversation,source,destination,start_seq,end_seq,requested_thread,access_mode,state) VALUES(?,?,?,?,?,?,?,?,?,'ready')")
      .run(request.operationId,session.id,session.conversation,source,destination,from,to,thread,session.accessMode)
    return {id:request.operationId,source,destination,from,to,resume:!!thread,text,manual:!text,messages:entries,...reason?{reason}:{}}
  })
}

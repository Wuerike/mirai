import { blockedError, appError } from "@mirai/contracts"
import type {ChatProvider} from '../providers/provider'
import {isRecord,isProviderName,type Command,type Data,type ProviderName} from '@mirai/contracts'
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
  if(!store.sql.prepare('PRAGMA table_info(agent_handoffs)').all().some(c=>c.name==='baseline'))store.sql.exec('ALTER TABLE agent_handoffs ADD COLUMN baseline INTEGER')
  store.sql.exec('CREATE TRIGGER IF NOT EXISTS remove_session_handoffs AFTER DELETE ON chat_sessions BEGIN DELETE FROM agent_handoffs WHERE session_id=OLD.id; END;')
  const interrupted=store.sql.prepare("SELECT id,session_id,conversation,destination FROM agent_handoffs WHERE state='sending'").all()
  for(const row of interrupted){
    store.sql.prepare("UPDATE agent_handoffs SET state='uncertain' WHERE id=?").run(row.id)
    const session=store.sql.prepare('SELECT workspace,delegation FROM chat_sessions WHERE id=?').get(row.session_id)
    if(session)store.append({operationId:String(row.id),target:{environmentId:store.environmentId,workspaceId:String(session.workspace),sessionId:String(row.session_id),
      conversationId:String(row.conversation),...(session.delegation?{delegationId:String(session.delegation)}:{})}},'handoff.uncertain',{id:row.id,destination:row.destination})
  }
}
export function handoffAvailable(chats:Chats,session:ChatSession){
  if(archived(chats.store,session.workspace))throw appError('activityArchived')
  requiresMediatedTools(chats,session)
  if(chats.store.sql.prepare("SELECT 1 FROM agent_handoffs WHERE conversation=? AND state IN ('uncertain','sending')").get(session.conversation))
    throw appError('reviewThePendingHandoff')
  const reasons=conversationBlockers(chats.store,session)
  if(reasons.length)throw blockedError('cannotSwitch',reasons,', ')
}
export function contextPosition(store:Store,session:ChatSession){
  const row=store.sql.prepare(`SELECT MAX(sequence) AS seq FROM events WHERE json_extract(target,'$.conversationId')=? AND
    kind IN ('chat.message','chat.item','turn.completed','chat.rewound','session.provider','chat.request','session.accessMode')`).get(session.conversation)
  return Number(row?.seq??0)
}
function messages(store:Store,session:ChatSession,from:number,to:number):ContextMessage[]{
  // Keep turn boundaries before the destination's watermark: a later rewind can reach across it.
  const rows=store.sql.prepare(`SELECT sequence,kind,json_extract(target,'$.turnId') AS turn,payload FROM events
    WHERE json_extract(target,'$.conversationId')=? AND sequence<=? AND (kind IN ('turn.started','chat.rewound') OR
    (sequence>? AND (kind='chat.message' OR (kind='chat.item' AND json_extract(payload,'$.parentId') IS NULL AND
    ((json_extract(payload,'$.kind')='text' AND json_extract(payload,'$.streaming')=0) OR
    (json_extract(payload,'$.kind')='tool' AND json_extract(payload,'$.state') IN ('failed','completed'))))))) ORDER BY sequence`).all(session.conversation,to,from)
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
      entries.push({sequence,role:row.kind==='chat.message'?String(p.role):String(p.provider??'claude'),text})
    }
  }
  return entries
}
export async function previewHandoff(chats:Chats,request:Command){
  const session=chats.session(request.target),source=session.provider??'claude',destination=request.payload.provider
  if(!isProviderName(destination)||destination===source)throw appError('chooseAnotherAgent')
  handoffAvailable(chats,session)
  const store=chats.store
  const native=store.sql.prepare('SELECT thread_id,last_sequence FROM native_conversations WHERE conversation=? AND provider=?').get(session.conversation,destination)
  let fresh=false
  if(request.payload.replace){
    const failed=store.sql.prepare("SELECT id FROM agent_handoffs WHERE id=? AND session_id=? AND conversation=? AND destination=? AND state='resume_failed'").get(String(request.payload.replace),session.id,session.conversation,destination)
    if(!failed)throw appError('resumeMustFailBeforeReplacingTheConversation')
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
    if(latest.provider!==session.provider||latest.accessMode!==session.accessMode||contextPosition(store,latest)!==to)throw appError('conversationChangedGenerateANewPreview')
    const thread=fresh?null:native?.thread_id??null
    store.sql.prepare("INSERT INTO agent_handoffs(id,session_id,conversation,source,destination,start_seq,end_seq,requested_thread,access_mode,state) VALUES(?,?,?,?,?,?,?,?,?,'ready')")
      .run(request.operationId,session.id,session.conversation,source,destination,from,to,thread,session.accessMode)
    return {id:request.operationId,source,destination,from,to,resume:!!thread,...thread?{resumeThread:String(thread)}:{},text,manual:!text,messages:entries,...reason?{reason}:{}}
  })
}

interface Transfer {id:string;session_id:string;conversation:string;source:ProviderName;destination:ProviderName;start_seq:number;end_seq:number;
  requested_thread:string|null;access_mode:string;state:string;reviewed:string|null;thread:string|null;receipt:string|null;baseline:number|null}
function transfer(chats:Chats,request:Command){
  const session=chats.session(request.target)
  const row=chats.store.sql.prepare('SELECT * FROM agent_handoffs WHERE id=? AND session_id=? AND conversation=?')
    .get(String(request.payload.id),session.id,session.conversation) as unknown as Transfer|undefined
  if(!row)throw appError('previewNotFoundInThisConversation')
  return {session,row}
}
function current(chats:Chats,session:ChatSession,row:Transfer){
  handoffAvailable(chats,session)
  if(row.source!==session.provider||row.access_mode!==session.accessMode||contextPosition(chats.store,session)!==row.end_seq)
    throw appError('theConversationOrAccessModeChangedGenerateA')
}
function matching(turns:Data[],text:string){
  return turns.filter(t=>Array.isArray(t.items)&&t.items.some(i=>isRecord(i)&&i.type==='userMessage'&&
    Array.isArray(i.content)&&i.content.filter(isRecord).map(c=>c.text??'').join('')===text))
}
function receipt(chats:Chats,request:Command,row:Transfer,proof:string){
  return chats.store.transaction(()=>{
    const result=chats.store.sql.prepare("UPDATE agent_handoffs SET state='delivered',receipt=? WHERE id=? AND state IN ('sending','uncertain')").run(proof,row.id)
    if(result.changes){
      const event=chats.store.append(request,'handoff.delivered',{id:row.id,source:row.source,destination:row.destination})
      chats.store.sql.prepare('UPDATE native_conversations SET last_sequence=MAX(last_sequence,?) WHERE conversation=? AND provider=?').run(event.sequence,row.conversation,row.destination)
    }
    return {state:'delivered',id:row.id}
  })
}
export async function reconcileHandoff(chats:Chats,request:Command){
  const {session,row}=transfer(chats,request)
  if(row.state!=='uncertain'||session.provider!==row.destination||session.thread_id!==row.thread||row.baseline===null)return {state:row.state,id:row.id}
  const app=await chats.connect(session)
  const hits=matching(await app.history(row.thread!),row.reviewed!)
  if(hits.length===row.baseline+1)return receipt(chats,request,row,'history:'+hits.at(-1)!.id)
  return {state:'uncertain',id:row.id}
}
export function cancelHandoff(chats:Chats,request:Command){
  const {row}=transfer(chats,request)
  if(!['ready','cancelled','resume_failed'].includes(row.state))throw appError('handoffAlreadySent')
  chats.store.sql.prepare("UPDATE agent_handoffs SET state='cancelled' WHERE id=?").run(row.id)
  return {state:'cancelled'}
}
export async function confirmHandoff(chats:Chats,request:Command){
  const {session,row}=transfer(chats,request)
  if(row.state!=='ready')return {state:row.state,id:row.id}
  const text=request.payload.text
  if(typeof text!=='string'||!text.trim())throw appError('enterTheHandoffText')
  current(chats,session,row)
  const sql=chats.store.sql
  await chats.disconnectSession(session.id)
  const target={...session,provider:row.destination,thread_id:row.requested_thread,model:null}
  let app:ChatProvider
  try{app=await chats.connect(target,{strictResume:true},false)}
  catch(error){
    if(!row.requested_thread)throw error
    sql.prepare("UPDATE agent_handoffs SET state='resume_failed' WHERE id=? AND state='ready'").run(row.id)
    return {state:'resume_failed',id:row.id,reason:String(error)}
  }
  let baseline:number|null=0
  if(row.requested_thread){
    try{baseline=matching(await app.history(target.thread_id!),text).length}catch{baseline=null}
  }
  try{
    chats.store.transaction(()=>{
      current(chats,chats.session(request.target),row)
      sql.prepare("UPDATE agent_handoffs SET state='sending',reviewed=?,thread=?,baseline=? WHERE id=?").run(text,target.thread_id,baseline,row.id)
      sql.prepare('UPDATE chat_sessions SET provider=?,thread_id=?,model=NULL WHERE id=?').run(row.destination,target.thread_id,session.id)
      chats.store.append(request,'session.provider',{provider:row.destination})
      chats.store.append(request,'chat.message',{role:'user',text,handoffId:row.id,at:Date.now()})
      chats.store.append(request,'handoff.pending',{id:row.id,source:row.source,destination:row.destination})
    })
  }catch(error){await chats.disconnectSession(session.id);throw error}
  try{
    const id=await (app.sendReviewed?app.sendReviewed(target.thread_id!,text):app.send(target.thread_id!,{text},{composed:true}))
    return receipt(chats,request,row,'ack:'+id)
  }catch{
    sql.prepare("UPDATE agent_handoffs SET state='uncertain' WHERE id=?").run(row.id)
    chats.store.append(request,'handoff.uncertain',{id:row.id,destination:row.destination})
    return {id:row.id,state:'uncertain'}
  }
}

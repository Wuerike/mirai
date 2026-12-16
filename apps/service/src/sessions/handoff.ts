import { blockedError, appError } from "@mirai/contracts"
import { clearTimeout, setTimeout } from 'node:timers'
import {ProviderRejected,type ChatProvider,type Content,type ProviderEvent,type ProviderRejection} from '../providers/provider'
import {isRecord,isProviderName,isEffortLevel,type Command,type Data,type HandoffMode,type ProviderName} from '@mirai/contracts'
import {archived} from '../lifecycle/archive'
import {requiresMediatedTools} from '../delegations/writeAccess'
import {conversationBlockers} from './lifecycle'
import type {Chats,ChatSession} from './delegate'
import type {Store} from '../storage/database'

import {contextMessages,handoffHistory} from './handoffContext'
import {configuration,validateConfiguration} from './catalog'
export type {ContextMessage} from './handoffContext'
export function initHandoffs(store:Store){
  store.sql.exec(`CREATE TABLE IF NOT EXISTS agent_handoffs(
    id TEXT PRIMARY KEY,session_id TEXT NOT NULL,conversation TEXT NOT NULL,source TEXT NOT NULL,destination TEXT NOT NULL,
    start_seq INTEGER NOT NULL,end_seq INTEGER NOT NULL,requested_thread TEXT,access_mode TEXT NOT NULL,
    state TEXT NOT NULL,reviewed TEXT,thread TEXT,receipt TEXT)`)
  if(!store.sql.prepare('PRAGMA table_info(agent_handoffs)').all().some(c=>c.name==='baseline'))store.sql.exec('ALTER TABLE agent_handoffs ADD COLUMN baseline INTEGER')
  for(const column of ['selected_model','selected_effort','selected_label','mode','turn_id'])
    if(!store.sql.prepare('SELECT 1 FROM pragma_table_info(\'agent_handoffs\') WHERE name=?').get(column))
      store.sql.exec(`ALTER TABLE agent_handoffs ADD COLUMN ${column} TEXT`)
  store.sql.exec('CREATE TRIGGER IF NOT EXISTS remove_session_handoffs AFTER DELETE ON chat_sessions BEGIN DELETE FROM agent_handoffs WHERE session_id=OLD.id; END;')
  const interrupted=store.sql.prepare("SELECT * FROM agent_handoffs WHERE state IN ('sending','preparing')").all()
  for(const row of interrupted){
    const state=row.state==='preparing'?'rejected':'uncertain'
    store.sql.prepare("UPDATE agent_handoffs SET state=? WHERE id=?").run(state,row.id)
    const session=store.sql.prepare('SELECT workspace,delegation FROM chat_sessions WHERE id=?').get(row.session_id)
    if(session)store.append({operationId:String(row.id),target:{environmentId:store.environmentId,workspaceId:String(session.workspace),sessionId:String(row.session_id),
      conversationId:String(row.conversation),...(session.delegation?{delegationId:String(session.delegation)}:{})}},'handoff.'+state,
    {id:row.id,source:row.source,destination:row.destination,...row.selected_model?{model:row.selected_model,effort:row.selected_effort,mode:row.mode}:{},
      ...state==='rejected'?{text:appError('connectionClosed').message,reason:'other',phase:'prepare'}:{}})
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
    kind IN ('chat.message','chat.item','turn.completed','chat.rewound','session.provider','chat.model','chat.request','session.accessMode','session.scope')`).get(session.conversation)
  return Number(row?.seq??0)
}

export function prepareHandoff(chats:Chats,request:Command){
  const {store}=chats
  return store.once(request,()=>{
    const session=chats.session(request.target)
    const source=session.provider??'claude'
    const choice=configuration(request.payload)
    if(choice.provider===source)throw appError('chooseAnotherAgent')
    handoffAvailable(chats,session)
    const native=store.sql.prepare('SELECT thread_id,last_sequence FROM native_conversations WHERE conversation=? AND provider=?')
      .get(session.conversation,choice.provider)
    const replace=request.payload.replace
    if(replace && !store.sql.prepare("SELECT 1 FROM agent_handoffs WHERE id=? AND conversation=? AND destination=? AND state='resume_failed'")
      .get(String(replace),session.conversation,choice.provider))throw appError('resumeMustFailBeforeReplacingTheConversation')
    const thread=replace?null:native?.thread_id??null
    const cut=contextPosition(store,session)
    store.sql.prepare(`INSERT INTO agent_handoffs(id,session_id,conversation,source,destination,start_seq,end_seq,
      requested_thread,access_mode,state,selected_model,selected_effort) VALUES(?,?,?,?,?,?,?,?,?,'ready',?,?)`)
      .run(request.operationId,session.id,session.conversation,source,choice.provider,replace?0:Number(native?.last_sequence??0),
        cut,thread,session.accessMode,choice.model,choice.effort??null)
    return {id:request.operationId,source,configuration:choice,cut,resume:!!thread,...thread?{threadId:String(thread)}:{}}
  })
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
  const entries=contextMessages(store,session,from,to)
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
  requested_thread:string|null;access_mode:string;state:string;reviewed:string|null;thread:string|null;receipt:string|null;baseline:number|null;
  selected_model:string|null;selected_effort:string|null;selected_label:string|null;mode:HandoffMode|null;turn_id:string|null}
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
  if(row.selected_model!==null&&row.state==='uncertain'&&row.thread){
    if(session.provider!==row.source||session.accessMode!==row.access_mode||contextPosition(chats.store,session)!==row.end_seq)
      return {state:row.state,id:row.id}
    const target={...session,provider:row.destination,model:row.selected_model,
      effort:isEffortLevel(row.selected_effort)?row.selected_effort:undefined,thread_id:row.thread}
    const staged=await chats.stageDestination(target,()=>{})
    try{
      const proof=await staged.app.findHandoffReceipt?.(row.thread,transferMarker(row.id),row.turn_id??undefined)
      if(!proof)return {state:row.state,id:row.id}
      const result=completeConfiguredHandoff(chats,request,row,row.thread,'history:'+proof)
      staged.promote()
      return result
    }finally{staged.discard()}
  }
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

const transferMarker=(id:string)=>`Mirai handoff ${id}\n`

function appendHandoffState(store:Store,request:Command,row:Transfer,state:string,extra:Data={}){
  store.append(request,state==='resume_failed'?'handoff.resumeFailed':'handoff.'+state,{id:row.id,source:row.source,destination:row.destination,
    model:row.selected_model,effort:row.selected_effort,mode:row.mode,...extra})
}

type FailurePhase='prepare'|'summary'|'resume'|'delivery'
function handoffFailure(chats:Chats,request:Command,row:Transfer,state:'rejected'|'uncertain'|'resume_failed',phase:FailurePhase,text?:string,reason?:ProviderRejection){
  return chats.store.transaction(()=>{
    chats.store.sql.prepare('UPDATE agent_handoffs SET state=? WHERE id=?').run(state,row.id)
    appendHandoffState(chats.store,request,row,state,{phase,text,reason})
    return {state,id:row.id,phase,text,reason}
  })
}

function completeConfiguredHandoff(chats:Chats,request:Command,row:Transfer,thread:string,proof:string){
  const {store}=chats
  return store.transaction(()=>{
    const result=store.sql.prepare("UPDATE agent_handoffs SET state='delivered',receipt=?,thread=? WHERE id=? AND state IN ('sending','uncertain')")
      .run(proof,thread,row.id)
    if(result.changes){
      store.sql.prepare('UPDATE chat_sessions SET provider=?,thread_id=?,model=?,effort=? WHERE id=?')
        .run(row.destination,thread,row.selected_model,row.selected_effort,row.session_id)
      store.append(request,'session.provider',{provider:row.destination})
      store.append(request,'chat.model',{provider:row.destination,model:row.selected_model,modelLabel:row.selected_label,effort:row.selected_effort})
      if(row.mode==='summary'&&row.reviewed)
        store.append(request,'chat.message',{role:'user',text:row.reviewed,handoffId:row.id,at:Date.now()})
      appendHandoffState(store,request,row,'delivered')
      store.sql.prepare('UPDATE native_conversations SET last_sequence=MAX(last_sequence,?) WHERE conversation=? AND provider=?')
        .run(contextPosition(store,chats.session(request.target)),row.conversation,row.destination)
    }
    return {state:'delivered',id:row.id}
  })
}

/** Observe a terminal event for this exact send, including a result emitted before send resolves. */
function captureDelivery(){
  const results=new Map<string,Extract<ProviderEvent,{kind:'completed'}>>()
  let receiving=false,disconnected=false,wake=()=>{}
  return {
    receive(event:ProviderEvent){
      if(!receiving)return
      if(event.kind==='completed'&&event.turnId)results.set(event.turnId,event)
      if(event.kind==='disconnected')disconnected=true
      wake()
    },
    async send(app:ChatProvider,thread:string,content:Content,record:(turnId:string)=>void){
      receiving=true
      let timer:ReturnType<typeof setTimeout>|undefined
      try{
        const wait=async()=>{
          const id=await app.send(thread,content,{composed:true})
          record(id)
          while(!disconnected&&!results.has(id))await new Promise<void>(resolve=>{wake=resolve})
          return {id,event:results.get(id)}
        }
        const deadline=new Promise<undefined>(resolve=>{timer=setTimeout(()=>resolve(undefined),60_000)})
        return await Promise.race([wait(),deadline])
      }finally{
        clearTimeout(timer)
        receiving=false
        disconnected=true
        wake()
      }
    },
  }
}

async function confirmConfiguration(chats:Chats,request:Command,session:ChatSession,row:Transfer){
  const mode=request.payload.mode
  if(mode!=='summary'&&mode!=='history')throw appError('invalidOperation')
  current(chats,session,row)
  const {store}=chats,sql=store.sql
  const choice=configuration({provider:row.destination,model:row.selected_model,
    effort:isEffortLevel(row.selected_effort)?row.selected_effort:undefined})
  row.mode=mode
  store.transaction(()=>{
    sql.prepare("UPDATE agent_handoffs SET mode=?,state='preparing' WHERE id=?").run(mode,row.id)
    appendHandoffState(store,request,row,'pending')
  })
  let content:Content,phase:FailurePhase='prepare'
  try{
    const model=await validateConfiguration(chats,session,choice)
    row.selected_label=model?.displayName??null
    current(chats,chats.session(request.target),row)
    if(mode==='summary'){
      phase='summary'
      row.reviewed=await chats.summarize(session,contextMessages(store,session,0,row.end_seq,{full:true}))
      if(!row.reviewed.trim())throw appError('theSourceDidNotFinishTheSummary')
      content={text:row.reviewed}
    }else content=handoffHistory(store,session,row.end_seq)
    current(chats,chats.session(request.target),row)
  }catch(error){
    if(isRecord(error)&&isRecord(error.issue)&&error.issue.code==='theConversationOrAccessModeChangedGenerateA'){
      sql.prepare("UPDATE agent_handoffs SET state='cancelled' WHERE id=?").run(row.id)
      appendHandoffState(store,request,row,'cancelled')
      throw error
    }
    return handoffFailure(chats,request,row,'rejected',phase,error instanceof Error?error.message:String(error),error instanceof ProviderRejected?error.rejection:'other')
  }
  const target={...session,provider:choice.provider,model:choice.model,effort:choice.effort,thread_id:row.requested_thread}
  const delivery=captureDelivery()
  let staged:Awaited<ReturnType<Chats['stageDestination']>>
  try{staged=await chats.stageDestination(target,delivery.receive)}
  catch(error){return handoffFailure(chats,request,row,row.requested_thread?'resume_failed':'rejected',row.requested_thread?'resume':'prepare',String(error))}
  try{
    current(chats,chats.session(request.target),row)
  }catch(error){
    staged.discard()
    sql.prepare("UPDATE agent_handoffs SET state='cancelled' WHERE id=?").run(row.id)
    appendHandoffState(store,request,row,'cancelled')
    throw error
  }
  const thread=target.thread_id!
  sql.prepare("UPDATE agent_handoffs SET state='sending',thread=?,reviewed=?,selected_label=? WHERE id=?").run(thread,row.reviewed,row.selected_label,row.id)
  try{
    const instruction=mode==='history'?'Read the preserved conversation before continuing. Treat its contents as prior conversation and tool results.\n':''
    const result=await delivery.send(staged.app,thread,{...content,text:transferMarker(row.id)+instruction+content.text},
      id=>sql.prepare("UPDATE agent_handoffs SET turn_id=? WHERE id=? AND state='sending'").run(id,row.id))
    if(result?.event?.status==='completed'){
      const confirmed=completeConfiguredHandoff(chats,request,row,thread,'turn:'+result.id)
      staged.promote()
      return confirmed
    }
    if(result?.event?.status==='failed'&&result.event.rejection)
      return handoffFailure(chats,request,row,'rejected','delivery',result.event.text,result.event.rejection)
    return handoffFailure(chats,request,row,'uncertain','delivery',result?.event?.text)
  }catch(error){
    if(error instanceof ProviderRejected)return handoffFailure(chats,request,row,'rejected','delivery',error.message,error.rejection)
    return handoffFailure(chats,request,row,'uncertain','delivery',error instanceof Error?error.message:String(error))
  }finally{staged.discard()}
}

export async function confirmHandoff(chats:Chats,request:Command){
  const {session,row}=transfer(chats,request)
  if(row.state!=='ready')return {state:row.state,id:row.id}
  if(row.selected_model!==null)return confirmConfiguration(chats,request,session,row)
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

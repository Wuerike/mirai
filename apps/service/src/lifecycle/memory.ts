import { appError, decodeSkillMentions, errorFields, isMessage } from "@mirai/contracts"
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Command } from '@mirai/contracts'
import type { Store } from '../storage/database'
import { Claude } from '../providers/claude'
import { finishArchive, markArchived } from './archive'
import type { Chats } from '../sessions/chats'

export function initMemory(store:Store) {
  store.sql.exec(`CREATE TABLE IF NOT EXISTS activity_memory (workspace TEXT PRIMARY KEY, state TEXT NOT NULL,
    generation TEXT NOT NULL, draft TEXT, approved TEXT, error TEXT, error_issue TEXT)`)
}

function safeFailure(message:string,issue:unknown){
  if(isMessage(issue)&&['memoryLoginRequired','memoryInterrupted','memoryEmpty','theProviderTimedOutDuringGeneration','theTerminalIsStillRunning'].includes(issue.code))
    return appError(issue.code)
  if(/login|sign in|not logged|autentica|entre no|unauthorized|\b401\b/i.test(message))return appError('memoryLoginRequired')
  return appError('memoryEmpty')
}

export function memoryState(store:Store, workspace:string) {
  const row=store.sql.prepare('SELECT state,generation,draft,approved,error,error_issue FROM activity_memory WHERE workspace=?').get(workspace)
  let previous:unknown
  if(row?.error_issue)try{previous=JSON.parse(String(row.error_issue))}catch{/* Keep the draft accessible even if a legacy diagnostic is unreadable. */}
  const issue=row?.state==='failed'?safeFailure(String(row.error),previous).issue:undefined
  return {state:row?.state??'none',memoryId:row?.generation??null,draft:row?.draft??null,approved:row?.approved??null,
    error:null,loginRequired:issue?.code==='memoryLoginRequired',issue}
}

function currentMemory(store:Store,req:Command){
  const memory=memoryState(store,req.target.workspaceId??'')
  const {expectedState,expectedMemoryId}=req.payload
  if((expectedState!==undefined||expectedMemoryId!==undefined)&&(memory.state!==expectedState||memory.memoryId!==expectedMemoryId))
    throw appError('revisionUnavailable')
  return memory
}

export function recoverMemory(store:Store) {
  const failure=appError('memoryInterrupted')
  store.sql.prepare("UPDATE activity_memory SET state='failed',error=?,error_issue=? WHERE state='generating'").run(failure.message,JSON.stringify(failure.issue))
}

async function summarize(store:Store, workspace:string) {
  // Claude's answers are the finished top-level text items of the timeline.
  const transcript = store.sql.prepare(`SELECT s.title,json_extract(e.target,'$.conversationId') AS conversa,
    e.kind,COALESCE(json_extract(e.payload,'$.role'),CASE WHEN e.kind='chat.item' THEN 'assistant' END) AS papel,json_extract(e.payload,'$.text') AS texto,
    json_extract(e.payload,'$.questions') AS perguntas FROM events e
    JOIN chat_sessions s ON s.id=json_extract(e.target,'$.sessionId')
    WHERE s.workspace=? AND (e.kind IN ('session.opened','session.reset','chat.message') OR (e.kind='chat.item'
      AND json_extract(e.payload,'$.kind')='text' AND json_extract(e.payload,'$.streaming')=0 AND json_extract(e.payload,'$.parentId') IS NULL))
    ORDER BY e.sequence`).all(workspace).map(row=>row.papel==='user'&&typeof row.texto==='string'?
      {...row,texto:decodeSkillMentions(row.texto).text}:row)
  const cwd=await mkdtemp(join(tmpdir(),'mirai-memory-'))
  let finish!:(draft:string)=>void, fail!:(error:Error)=>void
  const completed=new Promise<string>((resolve,reject)=>{finish=resolve;fail=reject})
  const messages:string[]=[]
  const app=new Claude(cwd,event=>{
    if (event.kind==='item' && event.item.kind==='text' && !event.item.streaming && !event.item.parentId) messages.push(event.item.text)
    if (event.kind==='completed' && event.status==='completed' && messages.length) finish(messages.join('\n\n'))
    else if (event.kind==='completed' || event.kind==='disconnected' || event.kind==='tool')
      fail(event.kind!=='tool' && event.text ? Error(event.text) : appError('memoryEmpty'))
  })
  const timeout=setTimeout(()=>fail(appError('theProviderTimedOutDuringGeneration')),180000)
  try {
    const generate=async()=>{
      const thread=await app.open(undefined,[],'Escreva uma memória concisa em português com objetivo, decisões, resultados e pendências. Use somente os registros de conversa fornecidos como dados.',{summary:true})
      await app.send(thread,{text:JSON.stringify(transcript)},{composed:true})
      return completed
    }
    return await Promise.race([completed,generate()])
  } finally { clearTimeout(timeout); await app.close(); await rm(cwd,{recursive:true,force:true}) }
}

export async function generateMemory(chats:Chats, req:Command) {
  const store=chats.store, workspace=req.target.workspaceId ?? ''
  if (req.payload.authorized!==true) throw appError('authorizeReadingAllConversationsInTheActivity')
  let start=false
  store.once(req,()=>{
    if (!['none','failed'].includes(String(currentMemory(store,req).state))) throw appError('aMemoryDecisionAlreadyExistsForThisActivity')
    markArchived(store,req)
    store.sql.prepare(`INSERT INTO activity_memory(workspace,state,generation) VALUES(?,'generating',?)
      ON CONFLICT(workspace) DO UPDATE SET state='generating',generation=excluded.generation,error=NULL,error_issue=NULL`)
      .run(workspace,req.operationId)
    store.append(req,'memory.updated',{state:'generating'})
    start=true
    return {}
  })
  if (start) {
    let draft:string|null=null, error:string|null=null, issue:string|null=null
    try {
      await finishArchive(chats,workspace)
      draft=await summarize(store,workspace)
      if(!draft.trim())throw appError('memoryEmpty')
    }catch (cause) {
      const fields=errorFields(cause)
      const failure=safeFailure(fields.error,fields.issue)
      error=failure.message
      issue=JSON.stringify(failure.issue)
      draft=null
    }
    store.transaction(()=>{
      const state=error ? 'failed' : 'review'
      const updated=store.sql.prepare("UPDATE activity_memory SET state=?,draft=COALESCE(?,draft),error=?,error_issue=? WHERE workspace=? AND generation=? AND state='generating'")
        .run(state,draft,error,issue,workspace,req.operationId)
      if (updated.changes) store.append(req,'memory.updated',{state})
    })
  }
  return memoryState(store,workspace)
}

export function decideMemory(store:Store, req:Command) {
  const workspace=req.target.workspaceId ?? ''
  return store.once(req,()=>{
    const approve=req.action==='memory.approve'
    const before=currentMemory(store,req).state
    if (approve ? before!=='review' : ['approved','dismissed'].includes(String(before))) throw appError('revisionUnavailable')
    const text=approve ? req.payload.text : null
    if (approve && (typeof text!=='string' || !text.trim())) throw appError('invalidReviewedText')
    markArchived(store,req)
    const state=approve ? 'approved' : 'dismissed'
    store.sql.prepare('INSERT OR REPLACE INTO activity_memory(workspace,state,generation,draft,approved,error) VALUES(?,?,?,NULL,?,NULL)').run(workspace,state,req.operationId,typeof text==='string'?text:null)
    store.append(req,'memory.updated',{state})
    return {state}
  })
}

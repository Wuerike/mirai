import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Command } from '@mirai/contracts'
import type { Store } from '../storage/database'
import { Claude } from '../providers/claude'
import { finishArchive, markArchived } from './archive'
import type { Chats } from '../sessions/delegate'

export function initMemory(store:Store) {
  store.sql.exec(`CREATE TABLE IF NOT EXISTS activity_memory (workspace TEXT PRIMARY KEY, state TEXT NOT NULL,
    generation TEXT NOT NULL, draft TEXT, approved TEXT, error TEXT)`)
}

export function memoryState(store:Store, workspace:string) {
  return store.sql.prepare('SELECT state,draft,approved,error FROM activity_memory WHERE workspace=?').get(workspace)
    ?? {state:'none',draft:null,approved:null,error:null}
}

export function recoverMemory(store:Store) {
  store.sql.exec("UPDATE activity_memory SET state='failed',error='Geração interrompida. Autorize uma nova tentativa.' WHERE state='generating'")
}

async function summarize(store:Store, workspace:string) {
  // Claude's answers are the finished top-level text items of the timeline.
  const transcript = store.sql.prepare(`SELECT s.title,json_extract(e.target,'$.conversationId') AS conversa,
    e.kind,COALESCE(json_extract(e.payload,'$.role'),CASE WHEN e.kind='chat.item' THEN 'assistant' END) AS papel,json_extract(e.payload,'$.text') AS texto,
    json_extract(e.payload,'$.questions') AS perguntas FROM events e
    JOIN chat_sessions s ON s.id=json_extract(e.target,'$.sessionId')
    WHERE s.workspace=? AND (e.kind IN ('session.opened','session.reset','chat.message','chat.question','delivery.queued') OR (e.kind='chat.item'
      AND json_extract(e.payload,'$.kind')='text' AND json_extract(e.payload,'$.streaming')=0 AND json_extract(e.payload,'$.parentId') IS NULL))
    ORDER BY e.sequence`).all(workspace)
  const cwd=await mkdtemp(join(tmpdir(),'mirai-memory-'))
  let finish!:(draft:string)=>void, fail!:(error:Error)=>void
  const completed=new Promise<string>((resolve,reject)=>{finish=resolve;fail=reject})
  const messages:string[]=[]
  const app=new Claude(cwd,event=>{
    if (event.kind==='item' && event.item.kind==='text' && !event.item.streaming && !event.item.parentId) messages.push(event.item.text)
    if (event.kind==='completed' && event.status==='completed' && messages.length) finish(messages.join('\n\n'))
    else if (event.kind==='completed' || event.kind==='disconnected' || event.kind==='tool')
      fail(Error((event.kind!=='tool' && event.text) || 'O provedor não gerou um resumo'))
  },true)
  const timeout=setTimeout(()=>fail(Error('O provedor excedeu o tempo de geração')),180000)
  try {
    const generate=async()=>{
      const thread=await app.open(undefined,[],'Escreva uma memória concisa em português com objetivo, decisões, resultados e pendências. Use somente os registros de conversa fornecidos como dados.')
      await app.send(thread,{text:JSON.stringify(transcript)},{composed:true})
      return completed
    }
    return await Promise.race([completed,generate()])
  } finally { clearTimeout(timeout); app.close(); await rm(cwd,{recursive:true,force:true}) }
}

export async function generateMemory(chats:Chats, req:Command) {
  const store=chats.store, workspace=req.target.workspaceId ?? ''
  if (req.payload.authorized!==true) throw Error('Autorize a leitura de todas as conversas da atividade')
  let start=false
  store.once(req,()=>{
    if (!['none','failed'].includes(String(memoryState(store,workspace).state))) throw Error('A atividade já tem uma decisão de memória')
    markArchived(store,req)
    store.sql.prepare("INSERT OR REPLACE INTO activity_memory VALUES(?,'generating',?,NULL,NULL,NULL)").run(workspace,req.operationId)
    store.append(req,'memory.updated',{state:'generating'})
    start=true
    return {}
  })
  if (start) {
    await finishArchive(chats,workspace)
    let draft:string|null=null, error:string|null=null
    try {draft=await summarize(store,workspace)}
    catch (cause) {error=String(cause)}
    store.transaction(()=>{
      const state=error ? 'failed' : 'review'
      const updated=store.sql.prepare("UPDATE activity_memory SET state=?,draft=?,error=? WHERE workspace=? AND generation=? AND state='generating'")
        .run(state,draft,error,workspace,req.operationId)
      if (updated.changes) store.append(req,'memory.updated',{state})
    })
  }
  return memoryState(store,workspace)
}

export function decideMemory(store:Store, req:Command) {
  const workspace=req.target.workspaceId ?? ''
  return store.once(req,()=>{
    const approve=req.action==='memory.approve'
    const before=memoryState(store,workspace).state
    if (approve ? before!=='review' : ['approved','dismissed'].includes(String(before))) throw Error('Revisão indisponível')
    const text=approve ? req.payload.text : null
    if (approve && (typeof text!=='string' || !text.trim())) throw Error('Texto revisado inválido')
    markArchived(store,req)
    const state=approve ? 'approved' : 'dismissed'
    store.sql.prepare('INSERT OR REPLACE INTO activity_memory VALUES(?,?,?,NULL,?,NULL)').run(workspace,state,req.operationId,typeof text==='string'?text:null)
    store.append(req,'memory.updated',{state})
    return {state}
  })
}

import type { Command } from '@mirai/contracts'
import { archived } from '../lifecycle/archive'
import type { Store } from '../storage/database'
import { removeSessionTab } from '../workspaces/tabs'
import { type Chats, type ChatSession, textField } from './delegate'

/** Work that would lose its conversation on reset, or its agent on close. */
export function conversationBlockers(store:Store, session:ChatSession) {
  const {sql}=store, reasons:string[]=[]
  if(sql.prepare(`SELECT 1 FROM events start WHERE kind='turn.started' AND json_extract(target,'$.sessionId')=?
    AND NOT EXISTS (SELECT 1 FROM events finish WHERE finish.kind='turn.completed'
      AND json_extract(finish.target,'$.sessionId')=json_extract(start.target,'$.sessionId')
      AND json_extract(finish.target,'$.turnId')=json_extract(start.target,'$.turnId')) LIMIT 1`).get(session.id)) reasons.push('turno em andamento')
  return [...reasons, ...pendingActions(store, session)]
}

export function pendingActions(store: Store, session: ChatSession) {
  const {sql}=store, reasons:string[]=[]
  const latest=(kind:string,idKey:string)=>sql.prepare(`SELECT payload FROM events WHERE sequence IN
    (SELECT MAX(sequence) FROM events WHERE kind=? AND json_extract(target,'$.sessionId')=? GROUP BY json_extract(payload,?))`)
    .all(kind,session.id,'$.'+idKey).map(row=>JSON.parse(String(row.payload)))
  if(latest('chat.task','taskId').some(task=>task.state==='running')) reasons.push('tarefa do agente em execução')
  if(sql.prepare('SELECT 1 FROM chat_queue WHERE session=? LIMIT 1').get(session.id)) reasons.push('mensagem na fila')
  const cards=latest('chat.request','requestId').filter(card=>card.state==='pending')
  if(cards.some(card=>card.kind==='approval')) reasons.push('aprovação pendente')
  if(cards.some(card=>card.kind==='question') || sql.prepare('SELECT 1 FROM pending_questions WHERE conversation=?').get(session.conversation))
    reasons.push('pergunta pendente')
  return reasons
}

export function changeSession(chats:Chats,req:Command) {
  return chats.store.once(req,()=>{
    const s=chats.session(req.target,req.action==='session.resume')
    if(archived(chats.store,s.workspace)) throw Error('Atividade arquivada')
    const sql=chats.store.sql
    if(req.action==='session.decideTitle') {
      if (!s.title_suggestion || req.payload.suggestion !== s.title_suggestion) throw Error('A sugestão de título já foi encerrada')
      let title = s.title
      if (req.payload.decision === 'accept') title = s.title_suggestion
      else if (req.payload.decision === 'edit') title = textField(req.payload.title,'Nome').trim()
      else if (req.payload.decision !== 'dismiss') throw Error('Decisão de título inválida')
      sql.prepare("UPDATE chat_sessions SET title=?, title_suggestion='' WHERE id=?").run(title,s.id)
      chats.store.append(req,'session.titleDecided',{ decision:req.payload.decision })
      if (title !== s.title) chats.store.append(req,'session.renamed',{title})
    } else if(req.action==='session.rename') {
      const title=textField(req.payload.title,'Nome').trim()
      sql.prepare("UPDATE chat_sessions SET title=?, title_suggestion='' WHERE id=?").run(title,s.id)
      chats.store.append(req,'session.renamed',{title})
    } else if(req.action==='session.resume') {
      if(s.ended_at!==null) {
        sql.prepare('UPDATE chat_sessions SET ended_at=NULL WHERE id=?').run(s.id)
        chats.store.append(req,'session.resumed',{})
      }
    } else {
      const reasons=conversationBlockers(chats.store,s)
      const jobs=sql.prepare(`SELECT child.title FROM assignments a JOIN chat_sessions child ON child.id=a.session_id
        WHERE (child.parent=? OR child.id=?) AND a.state IN ('active','blocked')`).all(s.id,s.id)
      for(const job of jobs) reasons.push('atribuição pendente: '+job.title)
      if(sql.prepare(`SELECT 1 FROM chat_deliveries WHERE state<>'delivered' AND
        (json_extract(target,'$.sessionId')=? OR json_extract(origin,'$.sessionId')=?) LIMIT 1`).get(s.id,s.id))
        reasons.push('entrega de resultado não confirmada')
      if(reasons.length) throw Error('Não é possível encerrar: '+reasons.join('; ')+'. Resolva as pendências ou feche apenas a aba.')
      sql.prepare('UPDATE chat_sessions SET ended_at=? WHERE id=?').run(Date.now(),s.id)
      removeSessionTab(chats.store,s.workspace,s.id)
      chats.store.append(req,'session.ended',{})
    }
    return {target:chats.target(s)}
  })
}

import { command, isRecord, sessionKey, appError, blockedError, type SimpleMessage } from "@mirai/contracts"
import type { Command } from '@mirai/contracts'
import { archived } from '../lifecycle/archive'
import type { Store } from '../storage/database'
import { removeSessionTab } from '../workspaces/tabs'
import {activitySessionTitles,pendingTitleOffer} from './titles'
import { clearGrants } from './permissions'
import { type Chats, type ChatSession, textField } from './chats'

/** Work that would lose its conversation on reset, or its agent on close. */
export function conversationBlockers(store:Store, session:ChatSession) {
  const {sql}=store, reasons:SimpleMessage[]=[]
  if(sql.prepare(`SELECT 1 FROM events start WHERE kind='turn.started' AND json_extract(target,'$.sessionId')=?
    AND NOT EXISTS (SELECT 1 FROM events finish WHERE finish.kind='turn.completed'
      AND json_extract(finish.target,'$.sessionId')=json_extract(start.target,'$.sessionId')
      AND json_extract(finish.target,'$.turnId')=json_extract(start.target,'$.turnId')) LIMIT 1`).get(session.id)) reasons.push({code:'activeTurnBlocker',args:[]})
  return [...reasons, ...pendingActions(store, session)]
}

export function pendingActions(store: Store, session: ChatSession) {
  const {sql}=store, reasons:SimpleMessage[]=[]
  const latest=(kind:string,idKey:string)=>sql.prepare(`SELECT payload FROM events WHERE sequence IN
    (SELECT MAX(sequence) FROM events WHERE kind=? AND json_extract(target,'$.sessionId')=? GROUP BY json_extract(payload,?))`)
    .all(kind,session.id,'$.'+idKey).map(row=>JSON.parse(String(row.payload)))
  if(latest('chat.task','taskId').some(task=>task.state==='running')) reasons.push({code:'agentTaskRunning',args:[]})
  if(sql.prepare('SELECT 1 FROM chat_queue WHERE session=? LIMIT 1').get(session.id)) reasons.push({code:'queuedMessage',args:[]})
  const cards=latest('chat.request','requestId').filter(card=>card.state==='pending')
  if(cards.some(card=>card.kind==='approval')) reasons.push({code:'pendingApproval',args:[]})
  if(cards.some(card=>card.kind==='question'))
    reasons.push({code:'pendingQuestion',args:[]})
  return reasons
}

function displayedName(chats:Chats,req:Command,s:ChatSession) {
  if(!s.title_is_default)return s.title
  const language=req.payload.language==='en'?'en':'pt-BR'
  return activitySessionTitles(chats.store,s.workspace,language).get(sessionKey(req.target))??s.title
}

export function sessionName(chats:Chats,req:Command) {
  const s=chats.session(req.target)
  const {operationId,payload}=req.payload
  let decided=false
  if(operationId!==undefined||payload!==undefined){
    if(typeof operationId!=='string'||!operationId||!isRecord(payload))throw appError('invalidTitleDecision')
    decided=!!chats.store.receipt(command('session.decideTitle',req.target,payload,operationId))
  }
  return {title:displayedName(chats,req,s),offerId:pendingTitleOffer(s)?.id??null,decided}
}

export function changeSession(chats:Chats,req:Command) {
  return chats.store.once(req,()=>{
    const s=chats.session(req.target,req.action==='session.resume')
    if(archived(chats.store,s.workspace)) throw appError('activityArchived')
    const sql=chats.store.sql
    if(req.action==='session.decideTitle') {
      const offer = pendingTitleOffer(s)
      if (!offer || req.payload.offerId !== offer.id) throw appError('theTitleSuggestionIsAlreadyClosed')
      const decision = req.payload.decision
      let title = s.title
      if (decision === 'accept') {
        if (typeof req.payload.title !== 'string' || !offer.names.includes(req.payload.title)) throw appError('invalidTitleDecision')
        title = req.payload.title
      } else if (decision === 'edit') title = textField(req.payload.title,'Nome').trim()
      else if (decision !== 'dismiss') throw appError('invalidTitleDecision')
      sql.prepare("UPDATE chat_sessions SET title=?, title_is_default=?, title_suggestion='' WHERE id=?")
        .run(title,decision==='dismiss'?1:0,s.id)
      chats.store.append(req,'session.titleDecided',{offerId:offer.id,decision})
      if (decision !== 'dismiss') chats.store.append(req,'session.renamed',{title})
    } else if(req.action==='session.rename') {
      const title=textField(req.payload.title,'Nome').trim()
      if(req.payload.previousTitle!==undefined&&req.payload.previousTitle!==displayedName(chats,req,s))throw appError('invalidTitle')
      const offer = pendingTitleOffer(s)
      sql.prepare("UPDATE chat_sessions SET title=?, title_is_default=0, title_suggestion='' WHERE id=?").run(title,s.id)
      if (s.title_suggestion !== '') chats.store.append(req,'session.titleDecided',{...offer&&{offerId:offer.id},decision:'renamed'})
      chats.store.append(req,'session.renamed',{title})
    } else if(req.action==='session.resume') {
      if(s.ended_at!==null) {
        sql.prepare('UPDATE chat_sessions SET ended_at=NULL WHERE id=?').run(s.id)
        chats.store.append(req,'session.resumed',{})
      }
    } else {
      const reasons=conversationBlockers(chats.store,s)
      if(reasons.length) throw blockedError('cannotEnd',reasons,'; ')
      sql.prepare('UPDATE chat_sessions SET ended_at=? WHERE id=?').run(Date.now(),s.id)
      clearGrants(chats.store, s.id)
      removeSessionTab(chats.store,s.workspace,s.id)
      chats.store.append(req,'session.ended',{})
    }
    return {target:chats.target(s)}
  })
}

import { appError } from "@mirai/contracts"
import { command, type Command, type Data } from '@mirai/contracts'
import type { Store } from '../storage/database'
import { type Chats, type ChatSession, textField } from '../sessions/delegate'
import { lastRequest } from '../sessions/requests'

export const askTool = {type:'function',name:'mirai_ask',description:'Ask the person a question. End this turn after registering it and wait for their next message.',
  inputSchema:{type:'object',properties:{question:{type:'string'}},required:['question'],additionalProperties:false}}
export const forwardTool = {type:'function',name:'mirai_forward',description:'Forward the person’s guidance to the original additional chat in this workspace.',
  inputSchema:{type:'object',properties:{delegationId:{type:'string'},text:{type:'string'}},required:['delegationId','text'],additionalProperties:false}}
export const pendingTool = {type:'function',name:'mirai_questions',description:'List pending questions from tasks delegated by this session.',
  inputSchema:{type:'object',properties:{},additionalProperties:false}}

export function initQuestions(store:Store) {
  store.sql.exec(`CREATE TABLE IF NOT EXISTS pending_questions(conversation TEXT PRIMARY KEY,request TEXT NOT NULL,questions TEXT NOT NULL)`)
}

export function pendingQuestion(store:Store,conversation:string):{requestId:string|number;questions:Data[]}|undefined {
  const row=store.sql.prepare('SELECT * FROM pending_questions WHERE conversation=?').get(conversation)
  if(row) return {requestId:JSON.parse(String(row.request)),questions:JSON.parse(String(row.questions))}
}
/** The question card of a mirai_ask call (`chat.request`, tool mirai_ask, free answer); a newer question replaces it. */
function questionCard(store:Store,req:Pick<Command,'operationId'|'target'>,requestId:string|number,state:string,answers?:Data) {
  const last=lastRequest(store,String(requestId))
  if(last) store.append({...req,target:last.target},'chat.request',{...last.payload,state,...(answers ? {answers} : {})})
}
export function recordQuestion(store:Store,req:Command,requestId:string|number,questions:Data[]) {
  store.transaction(()=>{
    const previous=pendingQuestion(store,req.target.conversationId!)
    if(previous) questionCard(store,req,previous.requestId,'expired')
    store.sql.prepare('INSERT OR REPLACE INTO pending_questions VALUES(?,?,?)').run(req.target.conversationId!,JSON.stringify(requestId),JSON.stringify(questions))
    store.append(req,'chat.question',{requestId,questions})
    store.append(req,'chat.request',{requestId:String(requestId),kind:'question',tool:'mirai_ask',input:{question:questions[0]?.question},
      questions:questions.map(q=>({question:q.question,options:[],multiSelect:false})),state:'pending'})
    for(const q of questions) store.append(req,'chat.message',{role:'assistant',text:q.question})
  })
}
export function resolveQuestion(store:Store,req:Command,id:string|number) {
  store.transaction(()=>recordAnswer(store,req,id))
}

/** Record an answer in the caller's transaction. Historical completed jobs need no new agent turn. */
export function recordAnswer(store:Store,req:Command,id:string|number) {
  const question=pendingQuestion(store,req.target.conversationId!)
  const removed=store.sql.prepare('DELETE FROM pending_questions WHERE conversation=? AND request=?').run(req.target.conversationId!,JSON.stringify(id))
  if(!removed.changes) return
  store.append(req,'chat.answered',{requestId:id})
  const text=String(req.payload.text ?? '')
  questionCard(store,req,id,'answered',Object.fromEntries((question?.questions ?? []).map(q=>[String(q.question),text])))
}
export function questionsFor(chats:Chats,origin:ChatSession) {
  return chats.store.sql.prepare(`SELECT s.delegation AS delegationId,s.title,q.questions FROM pending_questions q
    JOIN chat_sessions s ON s.conversation=q.conversation WHERE s.parent=? AND s.workspace=?`).all(origin.id,origin.workspace)
    .map(row=>({...row,questions:JSON.parse(String(row.questions))}))
}
export async function forwardGuidance(chats:Chats,req:Command) {
  const origin=chats.session(req.target)
  const child=chats.store.sql.prepare('SELECT * FROM chat_sessions WHERE delegation=? AND parent=? AND workspace=?')
    .get(textField(req.payload.delegationId,'Delegação'),origin.id,origin.workspace) as unknown as ChatSession|undefined
  if (origin.role!=='independent' || !child) throw appError('delegationBelongsToAnotherSession')
  const target=chats.target(child),text=textField(req.payload.text,'Orientação')
  await chats.send(command('chat.send',target,{text,composed:true},'forward-'+req.operationId))
  return {target}
}

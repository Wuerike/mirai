import { appError } from "@mirai/contracts"
import { randomUUID } from 'node:crypto'
import { command, isRecord, type AccessMode, type Command, type Data, type Target } from '@mirai/contracts'
import type { Store } from '../storage/database'
import { activeMode, grant, granted, permissionKey } from './permissions'

/** A structured question. An empty option list accepts a free answer. */
export interface Question { question: string; header?: string; options: { label: string; description?: string }[]; multiSelect: boolean; required?: boolean }
/** `grantable: false`: the card offers no "Permitir nesta sessão" (the session cards this tool every time). `agentId`: the subagent (task id) that asks. */
export interface Ask { kind: 'approval' | 'question'; tool: string; input: Record<string, unknown>; questions?: Question[]; grantable?: boolean; access?: 'read' | 'terminal'; agentId?: string; queuedMessage?: string; signal?: AbortSignal }
export interface Answer { decision: 'allow' | 'allowSession' | 'deny' | 'answer' | 'expired'; message?: string; answers?: Record<string, string>; selections?: Record<string, string[]> }

const states: Record<string, string> = { allow: 'allowed', allowSession: 'allowedSession', deny: 'denied' }

/** The last state of a request in the log. */
export function lastRequest(store: Store, requestId: string): { target: Target; payload: Data } | undefined {
  const row = store.sql.prepare(`SELECT target,payload FROM events WHERE kind='chat.request' AND json_extract(payload,'$.requestId')=?
    ORDER BY sequence DESC LIMIT 1`).get(requestId)
  return row && { target: JSON.parse(String(row.target)), payload: JSON.parse(String(row.payload)) }
}

/**
 * Approval and question cards for `canUseTool`. Each change appends `chat.request` with the whole request:
 * `pending → allowed | allowedSession | denied | answered | expired`.
 */
export class Requests {
  private waiting = new Map<string, { finish: (answer: Answer) => void; key?: string; mode?: AccessMode }>()
  constructor(private store: Store) {}

  /** Apply the effective session mode and ask only for operations that still require a decision. */
  authorize(target: Target, ask: Ask, fromEarlierRestrictedTurn = false): Promise<Answer> {
    if (ask.signal?.aborted) return Promise.resolve({ decision: 'expired' })
    const mode = activeMode(this.store, target)
    if (!mode) return Promise.resolve({ decision: 'deny' })
    if (ask.kind === 'question') return this.open(target, ask)
    const key = permissionKey(ask)
    if ((mode === 'full-access' && !fromEarlierRestrictedTurn) || ask.access === 'read' || (key && granted(this.store, target, key)))
      return Promise.resolve({ decision: 'allow' })
    return this.open(target, ask, key, mode)
  }

  /** Records a pending card and waits for the person, or for the request to expire. */
  private open(target: Target, { signal, ...ask }: Ask, key?: string, mode?: AccessMode): Promise<Answer> {
    if (signal?.aborted) return Promise.resolve({ decision: 'expired' })
    const requestId = randomUUID()
    this.store.append(command('chat.request', target), 'chat.request', {
      requestId, ...ask, ...(ask.kind === 'approval' && { grantable: !!key }), state: 'pending',
    })
    return new Promise(resolve => {
      const abort = () => this.expire({ requestId })
      this.waiting.set(requestId, { key, mode, finish: answer => {
        signal?.removeEventListener('abort', abort)
        this.waiting.delete(requestId)
        resolve(answer)
      } })
      signal?.addEventListener('abort', abort, { once: true })
    })
  }

  /** Resolve a lost reply without authorizing a tool or returning the request content. */
  responseStatus(request:Command):Data{
    const {operationId,...payload}=request.payload
    const {requestId}=payload
    if(typeof operationId!=='string'||typeof requestId!=='string'||!requestId)return {status:'unknown'}
    const last=lastRequest(this.store,requestId)
    if(!last||last.target.sessionId!==request.target.sessionId||last.target.conversationId!==request.target.conversationId||
      last.target.workspaceId!==request.target.workspaceId||last.target.environmentId!==request.target.environmentId)return {status:'missing'}
    const state=last.payload.state
    if(state==='expired')return {status:'expired'}
    try{
      const receipt=this.store.receipt(command('chat.respond',request.target,payload,operationId))
      if(state==='pending'){
        const waiter=this.waiting.get(requestId)
        if(!waiter||waiter.mode&&activeMode(this.store,last.target)!==waiter.mode)return {status:'expired'}
        return {status:receipt?'unknown':'pending'}
      }
      if(state==='allowed'||state==='allowedSession'||state==='denied'||state==='answered')
        return {status:receipt?.state===state?'applied':'changed',state}
      return {status:'unknown'}
    }catch{return {status:'unknown'}}
  }

  /** `chat.respond {requestId, decision: 'allow'|'allowSession'|'deny', message?}` or, for a question, `{requestId, answers}`. */
  respond(request: Command): Data {
    const requestId = typeof request.payload.requestId==='string'?request.payload.requestId:''
    let answer: Answer | undefined
    const result = this.store.once(request, () => {
      const last = lastRequest(this.store, requestId)
      if (!last || last.target.sessionId !== request.target.sessionId || last.target.conversationId !== request.target.conversationId)
        throw appError('requestNotFound')
      if (last.payload.state !== 'pending') throw appError('thisRequestWasAlreadyAnswered')
      const waiter = this.waiting.get(requestId)
      if (!waiter || (waiter.mode && activeMode(this.store, last.target) !== waiter.mode)) throw appError('thisRequestExpired')
      let state: string, extra: Data = {}
      if (last.payload.kind === 'question') {
        const given=request.payload.answers
        const questions=last.payload.questions
        if(!isRecord(given)||!Array.isArray(questions)||!questions.length)throw appError('invalidAnswer')
        const keys=new Set<string>()
        for(const q of questions){
          if(!isRecord(q)||typeof q.question!=='string'||!q.question.trim()||keys.has(q.question))throw appError('invalidAnswer')
          keys.add(q.question)
        }
        if(Object.keys(given).some(key=>!keys.has(key)))throw appError('invalidAnswer')
        const answers: Record<string, string> = Object.create(null)
        const selections: Record<string, string[]> = Object.create(null)
        for (const q of questions) {
          const key = q.question
          const value = Object.hasOwn(given,key) ? given[key] : undefined
          if(Array.isArray(value)){
            if(value.length>1&&q.multiSelect!==true||value.some(item=>typeof item!=='string'||!item.trim()))
              throw appError('invalidAnswer')
          }else if(value!==undefined&&typeof value!=='string')throw appError('invalidAnswer')
          const text = (Array.isArray(value) ? value.join(', ') : value??'').trim()
          if (!text) {
            if (q.required === false) continue
            throw appError('answerAllQuestions')
          }
          answers[key] = text
          if (Array.isArray(value)) selections[key] = [...value]
        }
        state = 'answered'; extra = { answers }; answer = { decision: 'answer', answers, selections }
      } else {
        const decision = request.payload.decision
        if (typeof decision!=='string'||!Object.hasOwn(states, decision) || (decision === 'allowSession' && !waiter.key)) throw appError('invalidDecision')
        if (decision === 'allowSession' && waiter.key) grant(this.store, last.target, waiter.key)
        const message = typeof request.payload.message === 'string' ? request.payload.message.trim() : ''
        state = states[decision]; extra = message ? { message } : {}
        answer = { decision: decision as Answer['decision'], ...(message ? { message } : {}) }
      }
      this.store.append({ ...request, target: last.target }, 'chat.request', { ...last.payload, state, ...extra })
      return { state }
    })
    if (answer) this.waiting.get(requestId)?.finish(answer)
    return result
  }

  /**
   * Pending cards of a session (or one request, or every session when the service starts) become `expired`:
   * the turn ended, was stopped or the session disconnected. `which` keeps the others pending. Claude's wait ends with a denial.
   */
  expire({ sessionId, requestId }: { sessionId?: string; requestId?: string } = {}, which: (payload: Data) => boolean = () => true) {
    const rows = this.store.sql.prepare(`SELECT target,payload FROM events WHERE sequence IN (SELECT MAX(sequence) FROM events
      WHERE kind='chat.request' AND (? IS NULL OR json_extract(target,'$.sessionId')=?) AND (? IS NULL OR json_extract(payload,'$.requestId')=?)
      GROUP BY json_extract(payload,'$.requestId')) AND json_extract(payload,'$.state')='pending'`)
      .all(sessionId ?? null, sessionId ?? null, requestId ?? null, requestId ?? null)
    for (const row of rows) {
      const payload = JSON.parse(String(row.payload))
      if (!which(payload)) continue
      this.store.append(command('chat.expire', JSON.parse(String(row.target))), 'chat.request', { ...payload, state: 'expired' })
      this.waiting.get(payload.requestId)?.finish({ decision: 'expired' })
    }
  }
}

import { appError } from "@mirai/contracts"
import { randomUUID } from 'node:crypto'
import { command, isRecord, type Command, type Data, type Target } from '@mirai/contracts'
import type { Store } from '../storage/database'

/** A question of a card: AskUserQuestion's, or mirai_ask's with no options (free answer). */
export interface Question { question: string; header?: string; options: { label: string; description?: string }[]; multiSelect: boolean }
/** `grantable: false`: the card offers no "Permitir nesta sessão" (the session cards this tool every time). `agentId`: the subagent (task id) that asks. */
export interface Ask { kind: 'approval' | 'question'; tool: string; input: Record<string, unknown>; questions?: Question[]; grantable?: boolean; agentId?: string; signal?: AbortSignal }
export interface Answer { decision: 'allow' | 'allowSession' | 'deny' | 'answer' | 'expired'; message?: string; answers?: Record<string, string> }

const states: Record<string, string> = { allow: 'allowed', allowSession: 'allowedSession', deny: 'denied' }

/** The last state of a request in the log. */
export function lastRequest(store: Store, requestId: string): { target: Target; payload: Data } | undefined {
  const row = store.sql.prepare(`SELECT target,payload FROM events WHERE kind='chat.request' AND json_extract(payload,'$.requestId')=?
    ORDER BY sequence DESC LIMIT 1`).get(requestId)
  return row && { target: JSON.parse(String(row.target)), payload: JSON.parse(String(row.payload)) }
}

/**
 * Approval and question cards for `canUseTool`. Each change appends `chat.request` with the whole request:
 * `pending → allowed | allowedSession | denied | answered | expired`. mirai_ask questions (questions.ts) share the
 * event but are answered by `chat.answer` and never expire with the turn.
 */
export class Requests {
  private waiting = new Map<string, (answer: Answer) => void>()
  constructor(private store: Store) {}

  /** Records a pending card and waits for the person, or for the request to expire. */
  open(target: Target, { signal, ...ask }: Ask): Promise<Answer> {
    const requestId = randomUUID()
    this.store.append(command('chat.request', target), 'chat.request', { requestId, ...ask, state: 'pending' })
    return new Promise(resolve => {
      this.waiting.set(requestId, resolve)
      signal?.addEventListener('abort', () => this.expire({ requestId }), { once: true })
    })
  }

  /** `chat.respond {requestId, decision: 'allow'|'allowSession'|'deny', message?}` or, for a question, `{requestId, answers}`. */
  respond(request: Command): Data {
    const requestId = String(request.payload.requestId ?? '')
    let answer: Answer | undefined
    const result = this.store.once(request, () => {
      const last = lastRequest(this.store, requestId)
      if (!last || last.target.sessionId !== request.target.sessionId || last.target.conversationId !== request.target.conversationId)
        throw appError('requestNotFound')
      if (last.payload.state !== 'pending') throw appError('thisRequestWasAlreadyAnswered')
      if (last.payload.tool === 'mirai_ask') throw appError('answerThisQuestionInTheConversationCard')
      if (!this.waiting.has(requestId)) throw appError('thisRequestExpired')
      let state: string, extra: Data = {}
      if (last.payload.kind === 'question') {
        const given = isRecord(request.payload.answers) ? request.payload.answers : {}
        const answers: Record<string, string> = {}
        for (const q of Array.isArray(last.payload.questions) ? last.payload.questions.filter(isRecord) : []) {
          const value = given[String(q.question)]
          const text = (Array.isArray(value) ? value.map(String).join(', ') : typeof value === 'string' ? value : '').trim()
          if (!text) throw appError('answerAllQuestions')
          answers[String(q.question)] = text
        }
        state = 'answered'; extra = { answers }; answer = { decision: 'answer', answers }
      } else {
        const decision = String(request.payload.decision)
        if (!states[decision] || (decision === 'allowSession' && (last.payload.tool === 'ExitPlanMode' || last.payload.grantable === false))) throw appError('invalidDecision')
        const message = typeof request.payload.message === 'string' ? request.payload.message.trim() : ''
        state = states[decision]; extra = message ? { message } : {}
        answer = { decision: decision as Answer['decision'], ...(message ? { message } : {}) }
      }
      this.store.append({ ...request, target: last.target }, 'chat.request', { ...last.payload, state, ...extra })
      return { state }
    })
    if (answer) { this.waiting.get(requestId)?.(answer); this.waiting.delete(requestId) }
    return result
  }

  /**
   * Pending cards of a session (or one request, or every session when the service starts) become `expired`:
   * the turn ended, was stopped or the session disconnected. `which` keeps the others pending. Claude's wait ends with a denial.
   */
  expire({ sessionId, requestId }: { sessionId?: string; requestId?: string } = {}, which: (payload: Data) => boolean = () => true) {
    const rows = this.store.sql.prepare(`SELECT target,payload FROM events WHERE sequence IN (SELECT MAX(sequence) FROM events
      WHERE kind='chat.request' AND (? IS NULL OR json_extract(target,'$.sessionId')=?) AND (? IS NULL OR json_extract(payload,'$.requestId')=?)
      GROUP BY json_extract(payload,'$.requestId')) AND json_extract(payload,'$.state')='pending' AND json_extract(payload,'$.tool')<>'mirai_ask'`)
      .all(sessionId ?? null, sessionId ?? null, requestId ?? null, requestId ?? null)
    for (const row of rows) {
      const payload = JSON.parse(String(row.payload))
      if (!which(payload)) continue
      this.store.append(command('chat.expire', JSON.parse(String(row.target))), 'chat.request', { ...payload, state: 'expired' })
      this.waiting.get(payload.requestId)?.({ decision: 'expired' })
      this.waiting.delete(payload.requestId)
    }
  }
}

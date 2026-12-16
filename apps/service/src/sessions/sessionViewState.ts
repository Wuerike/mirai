import { randomUUID } from 'node:crypto'
import { appError, type Command, type Data } from '@mirai/contracts'
import type { ProviderId } from '../providers/provider'
import type { Store } from '../storage/database'

export type SessionViewPhase = 'opening' | 'terminal' | 'returning'

export interface SessionViewOrigin {
  provider: ProviderId
  threadId: string
  profile: string
  cwd: string
  checkpoint: Data | null
}

export interface SessionViewTransition extends SessionViewOrigin {
  sessionId: string
  conversation: string
  generation: string
  operationId: string
  phase: SessionViewPhase
  terminalId: string | null
  processId: number | null
  exitCode: number | null
  localProcess: boolean
}

export function sessionViewBlocker(store: Store, sessionId: string) {
  const phase=store.sql.prepare('SELECT phase FROM session_view_transitions WHERE session_id=?').get(sessionId)?.phase
  if (phase==='terminal') return 'agentTerminalHasControl'
  if (phase) return 'operationInProgress'
}

export function requireChatControl(store: Store, sessionId: string) {
  const blocker=sessionViewBlocker(store,sessionId)
  if (blocker) throw appError(blocker)
}

export function readSessionView(store: Store, sessionId: string): SessionViewTransition | undefined {
  const row = store.sql.prepare(`SELECT session_id AS sessionId, conversation, generation, operation_id AS operationId,
    phase, provider, thread_id AS threadId, profile, cwd, checkpoint, terminal_id AS terminalId, process_id AS processId,
    exit_code AS exitCode, local_process AS localProcess
    FROM session_view_transitions WHERE session_id=?`).get(sessionId) as unknown as
    (Omit<SessionViewTransition, 'checkpoint'|'localProcess'> & { checkpoint: string | null; localProcess:number }) | undefined
  if (row) return { ...row, checkpoint: row.checkpoint === null ? null : JSON.parse(row.checkpoint) as Data,localProcess:row.localProcess===1 }
}

export function beginSessionView(store: Store, request: Command, origin: SessionViewOrigin) {
  const { sessionId, conversationId } = request.target
  if (!sessionId || !conversationId) throw appError('invalidConversationTarget')
  let created = false
  const result = store.once(request, () => {
    if (readSessionView(store, sessionId)) throw appError('operationInProgress')
    const generation = randomUUID()
    store.sql.prepare(`INSERT INTO session_view_transitions
      (session_id,generation,operation_id,phase,conversation,provider,thread_id,profile,cwd,checkpoint)
      VALUES(?,?,?,'opening',?,?,?,?,?,?)`).run(sessionId,generation,request.operationId,conversationId,
        origin.provider,origin.threadId,origin.profile,origin.cwd,origin.checkpoint && JSON.stringify(origin.checkpoint))
    created = true
    return { generation }
  })
  return { generation: String(result.generation), created }
}

export function recordSessionViewTerminal(store: Store, sessionId: string, generation: string,
  terminal: { terminalId: string; processId: number }) {
  const result = store.sql.prepare(`UPDATE session_view_transitions SET phase='terminal',terminal_id=?,process_id=?
    WHERE session_id=? AND generation=? AND phase='opening' AND (terminal_id IS NULL OR terminal_id=?)`)
    .run(terminal.terminalId,terminal.processId,sessionId,generation,terminal.terminalId)
  if (!result.changes) throw appError('operationInProgress')
}

export function reserveSessionViewTerminal(store: Store, sessionId: string, generation: string, terminalId: string, localProcess:boolean) {
  const result=store.sql.prepare(`UPDATE session_view_transitions SET terminal_id=?,local_process=?
    WHERE session_id=? AND generation=? AND phase='opening' AND terminal_id IS NULL`).run(terminalId,localProcess?1:0,sessionId,generation)
  if (!result.changes) throw appError('operationInProgress')
}

export function recordSessionTerminalProcess(store:Store,sessionId:string,generation:string,terminalId:string,pid:number) {
  store.sql.prepare(`UPDATE session_view_transitions SET process_id=?
    WHERE session_id=? AND generation=? AND terminal_id=? AND phase='opening'`).run(pid,sessionId,generation,terminalId)
}

export function recordSessionTerminalExit(store:Store,sessionId:string,generation:string,terminalId:string,exitCode:number) {
  store.sql.prepare(`UPDATE session_view_transitions SET exit_code=?
    WHERE session_id=? AND generation=? AND terminal_id=?`).run(exitCode,sessionId,generation,terminalId)
}

export function finishSessionView(store: Store, sessionId: string, generation: string, phase: SessionViewPhase) {
  const result = store.sql.prepare('DELETE FROM session_view_transitions WHERE session_id=? AND generation=? AND phase=?')
    .run(sessionId,generation,phase)
  if (!result.changes) throw appError('operationInProgress')
}

export function beginSessionViewReturn(store: Store, sessionId: string, generation: string) {
  const result=store.sql.prepare(`UPDATE session_view_transitions SET phase='returning'
    WHERE session_id=? AND generation=? AND phase='terminal'`).run(sessionId,generation)
  if (!result.changes) throw appError('operationInProgress')
}

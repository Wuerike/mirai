import { randomUUID } from 'node:crypto'
import { isAbsolute } from 'node:path'
import { realpathSync, statSync } from 'node:fs'
import { command, type Command, type Data, type Target } from '@mirai/contracts'
import { Codex, type ProviderEvent } from '../providers/codex'
import { Deliveries } from './delivery'
import type { Store } from '../storage/database'

export interface ChatSession {
  id: string; workspace: string; conversation: string; cwd: string; title: string
  role: 'principal' | 'additional'; parent: string | null; delegation: string | null; thread_id: string | null
}
export function textField(value: unknown, label: string): string {
  if (typeof value !== 'string' || !value.trim()) throw Error(label + ' inválido')
  return value
}

const delegateTool = { type: 'function', name: 'mirai_delegate', description: 'Delegate a task to a new additional chat in this workspace. The result will arrive in a later turn.',
  inputSchema: { type: 'object', additionalProperties: false, required: ['title', 'instruction'], properties: {
    title: { type: 'string' }, instruction: { type: 'string' },
  } } }

const finishTool = { type: 'function', name: 'mirai_result', description: 'Complete this delegation and deliver its final result to the primary chat.',
  inputSchema: { type: 'object', additionalProperties: false, required: ['result'], properties: { result: { type: 'string' } } } }

export class Chats {
  readonly deliveries: Deliveries
  private locks = new Map<string, Promise<unknown>>()
  private closed = false
  private connections = new Map<string, Promise<Codex>>()
  private questions = new Map<string, ProviderEvent>()
  constructor(readonly store: Store, private executable?: string) {
    store.sql.exec(`CREATE TABLE IF NOT EXISTS chat_sessions (
      id TEXT PRIMARY KEY, workspace TEXT NOT NULL, conversation TEXT NOT NULL UNIQUE, cwd TEXT NOT NULL,
      title TEXT NOT NULL, role TEXT NOT NULL, parent TEXT REFERENCES chat_sessions(id), delegation TEXT UNIQUE, thread_id TEXT
    )`)
    this.deliveries = new Deliveries(store, (target, action) => this.serial(target, async () => {
      const session = this.session(target)
      const app = await this.connect(session)
      const thread = this.session(target).thread_id!
      return action({ history: () => app.history(thread), send: (text, id) => app.send(thread, text, id) })
    }))
  }

  private async serial<T>(target: Target, run: () => Promise<T>): Promise<T> {
    const key = target.sessionId!
    const previous = this.locks.get(key) ?? Promise.resolve()
    const current = previous.then(run, run)
    this.locks.set(key, current)
    try { return await current } finally { if (this.locks.get(key) === current) this.locks.delete(key) }
  }

  target(session: ChatSession): Target {
    return { environmentId: this.store.environmentId, workspaceId: session.workspace, sessionId: session.id,
      conversationId: session.conversation, ...(session.delegation ? { delegationId: session.delegation } : {}) }
  }

  session(target: Target): ChatSession {
    const row = this.store.sql.prepare('SELECT * FROM chat_sessions WHERE id=?').get(target.sessionId ?? '') as unknown as ChatSession | undefined
    if (!row || target.environmentId !== this.store.environmentId || row.workspace !== target.workspaceId ||
      row.conversation !== target.conversationId || (target.delegationId ?? null) !== row.delegation) throw Error('Destino de conversa inválido')
    return row
  }

  createPrincipal(request: Command, workspace: string, cwd: string) {
    return this.create(request,cwd,'Principal',undefined,workspace)
  }

  private create(request: Command, cwd: string, title: string, parent?: ChatSession, workspace?: string) {
    const session: ChatSession = { id: randomUUID(), workspace: parent?.workspace ?? workspace ?? randomUUID(), conversation: randomUUID(),
      title, cwd, role: parent ? 'additional' : 'principal', parent: parent?.id ?? null, delegation: parent ? request.operationId : null, thread_id: null }
    this.store.sql.prepare('INSERT INTO chat_sessions VALUES(?,?,?,?,?,?,?,?,?)')
      .run(session.id, session.workspace, session.conversation, cwd, title, session.role, session.parent, session.delegation, null)
    const target = this.target(session)
    this.store.append({ ...request, target }, 'session.opened', { title, cwd, role: session.role })
    return { target }
  }

  async open(request: Command): Promise<{target: Target}> {
    const path = textField(request.payload.cwd, 'Caminho')
    if (!isAbsolute(path) || !statSync(path).isDirectory()) throw Error('Escolha o caminho absoluto de uma pasta')
    const cwd = realpathSync(path)
    const result = this.store.once(request, () => this.create(request, cwd, 'Principal')) as {target: Target}
    await this.connect(this.session(result.target))
    return result
  }

  connect(session: ChatSession): Promise<Codex> {
    const current = this.connections.get(session.id)
    if (current) return current
    const target = this.target(session)
    const app = new Codex(session.cwd, event => {
      if (this.closed) return
      if (event.kind === 'disconnected') {
        this.connections.delete(session.id)
        this.questions.delete(session.id)
        this.store.append(command('provider.disconnect', target), 'provider.disconnected', { text: event.text })
      } else if (session.thread_id === event.threadId) this.onEvent(session, app, event)
    }, this.executable)
    const connection = app.open(session.thread_id ?? undefined, session.parent ? [finishTool] : [delegateTool],
      session.parent ? 'Use this chat for the delegated task. Ask the person directly here if needed. Once the task is complete, call mirai_result with the final result exactly once.' :
        'You are the primary chat. Whenever asked to delegate, call mirai_delegate. End that turn after dispatch. A later turn brings the result.')
      .then(thread => {
        session.thread_id = thread
        this.store.sql.prepare('UPDATE chat_sessions SET thread_id=? WHERE id=?').run(thread, session.id)
        return app
      }).catch(error => { app.close(); throw error })
    this.connections.set(session.id, connection)
    return connection
  }

  protected onEvent(session: ChatSession, app: Codex, event: ProviderEvent) {
    const target = { ...this.target(session), ...(event.turnId ? {turnId: event.turnId} : {}) }
    const req = command('provider.event', target)
    if (event.kind === 'message') this.store.append(req, 'chat.message', { role: 'assistant', text: event.text })
    if (event.kind === 'started' || event.kind === 'completed') this.store.append(req, 'turn.' + event.kind,
      { status: event.status, text: event.text })
    if (event.kind === 'completed' && session.role === 'principal') void this.deliveries.flush(true, session.id)
    if (event.kind === 'compacted') this.store.append(req, 'thread.compacted', {})
    if (event.kind === 'question') {
      this.questions.set(session.id, event)
      this.store.append(req, 'chat.question', { questions: event.questions, requestId: event.requestId })
      for (const q of event.questions ?? []) this.store.append(req, 'chat.message', { role: 'assistant', text: q.question })
    }
    if (event.kind === 'tool' && event.requestId !== undefined) {
      const id = event.requestId
      void this.tool(session, event).then(result => app.toolResult(id, result, true),
        error => app.toolResult(id, (error as Error).message, false)).catch(() => {})
    }
  }

  protected async tool(origin: ChatSession, event: ProviderEvent): Promise<string> {
    const args = event.args ?? {}
    if (origin.parent && event.tool === 'mirai_result') {
      const parent = this.store.sql.prepare('SELECT * FROM chat_sessions WHERE id=? AND workspace=?').get(origin.parent, origin.workspace) as unknown as ChatSession
      if (!parent || parent.role !== 'principal' || Object.keys(args).some(k => k !== 'result')) throw Error('Destino do resultado inválido')
      this.deliveries.queue(this.target(origin), this.target(parent), textField(args.result, 'Resultado'))
      void this.deliveries.flush()
      return 'Resultado registrado para a principal.'
    }
    if (origin.role !== 'principal' || event.tool !== 'mirai_delegate' || !event.callId ||
        Object.keys(args).some(key => !['title','instruction'].includes(key))) throw Error('Destino de delegação inválido')
    const title = textField(args.title, 'Título')
    const text = textField(args.instruction, 'Instrução')
    const request = command('chat.delegate', { ...this.target(origin), turnId: event.turnId }, { title, text }, event.callId)
    const { target } = this.store.once(request, () => this.create(request, origin.cwd, title, origin)) as { target: Target }
    await this.send(command('chat.send', target, { text }, 'instruction-' + event.callId))
    return JSON.stringify({ sessionId: target.sessionId, delegationId: target.delegationId })
  }

  send(request: Command): Promise<Data> { return this.serial(request.target, () => this.sendNow(request)) }

  private async sendNow(request: Command): Promise<Data> {
    const session = this.session(request.target)
    const text = textField(request.payload.text, 'Mensagem')
    const app = await this.connect(session)
    const question = this.questions.get(session.id)
    if (request.action === 'chat.answer' && (!question || request.payload.requestId !== question.requestId))
      throw Error('Esta pergunta já foi encerrada. Confira a conversa antes de enviar outra mensagem.')
    let fresh = false
    const intent = this.store.once(request, () => {
      fresh = true
      this.store.append(request, 'chat.message', { role: 'user', text })
      return { accepted: true }
    })
    if (!fresh) return intent
    try {
      if (question && question.requestId !== undefined) {
        const replies = request.payload.answers as Record<string,string> | undefined
        const answers = Object.fromEntries((question.questions ?? []).map(q =>
          [String(q.id), { answers: [textField(replies?.[String(q.id)] ?? text, 'Resposta')] }]))
        app.answer(question.requestId, answers)
        this.questions.delete(session.id)
        this.store.append(request, 'chat.answered', { requestId: question.requestId })
      } else await app.send(session.thread_id ?? this.session(request.target).thread_id!, text, request.operationId)
    } catch (error) {
      this.store.append(request, 'chat.failed', { text: String(error) })
      throw error
    }
    return intent
  }

  close() { this.closed = true; for (const connection of this.connections.values()) void connection.then(app => app.close(), () => {}) }
}

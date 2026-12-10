import { randomUUID } from 'node:crypto'
import { isAbsolute } from 'node:path'
import { realpathSync, statSync } from 'node:fs'
import { accessModes, command, sessionAccessMode, type AccessMode, type Command, type Data, type Target } from '@mirai/contracts'
import { initAccess, fileTool, sessionFile, decideAccess, requiresMediatedTools } from '../delegations/writeAccess'
import { askTool, forwardTool, pendingTool, questionsFor, initQuestions, recordQuestion, resolveQuestion, pendingQuestion, forwardGuidance } from '../delegations/questions'
import { assignment, assignmentTools, completeAssignment, initAssignments, readyTrees, startAssignment } from '../delegations/assign'
import { globalTool, globalTools } from '../globals/createWorkspace'
import { providerFor,sessionProvider,type Provider,type ProviderName } from '../providers/router'
import type { ClaudeTransport } from '../providers/claude'
import type { ProviderEvent } from '../providers/codex'
import { Deliveries } from './delivery'
import type { Store } from '../storage/database'

import { allowHistory, archiveConversation, initRestore, previousMessages } from './restore'

import { initMemory } from '../lifecycle/memory'
import { archived, initArchive } from '../lifecycle/archive'

export interface ChatSession {
  accessMode:AccessMode
  provider:ProviderName
  id: string; workspace: string; conversation: string; cwd: string; title: string
  role: 'principal' | 'additional' | 'global'; parent: string | null; delegation: string | null; thread_id: string | null
}
export function textField(value: unknown, label: string): string {
  if (typeof value !== 'string' || !value.trim()) throw Error(label + ' inválido')
  return value
}

const historyTool = { type:'function',name:'mirai_history',description:'Read the previous conversations of this primary session after explicit permission in Mirai.',
  inputSchema:{type:'object',properties:{},additionalProperties:false} }

const finishTool = { type: 'function', name: 'mirai_result', description: 'Complete this delegation and deliver its final result to the primary chat.',
  inputSchema: { type: 'object', additionalProperties: false, required: ['result'], properties: { result: { type: 'string' } } } }

export class Chats {
  readonly deliveries: Deliveries
  private locks = new Map<string, Promise<unknown>>()
  private closed = false
  private connections = new Map<string, Promise<Provider>>()
  private questions = new Map<string, ProviderEvent>()
  constructor(readonly store: Store, private executable?: string,private claudeTransport?:ClaudeTransport) {
    store.sql.exec(`CREATE TABLE IF NOT EXISTS chat_sessions (
      id TEXT PRIMARY KEY, workspace TEXT NOT NULL, conversation TEXT NOT NULL UNIQUE, cwd TEXT NOT NULL,
      title TEXT NOT NULL, role TEXT NOT NULL, parent TEXT REFERENCES chat_sessions(id), delegation TEXT UNIQUE, thread_id TEXT
    )`)
    if (!store.sql.prepare('PRAGMA table_info(chat_sessions)').all().some(col=>col.name==='provider'))
      store.sql.exec("ALTER TABLE chat_sessions ADD COLUMN provider TEXT NOT NULL DEFAULT 'codex'")
    if (!store.sql.prepare('PRAGMA table_info(chat_sessions)').all().some(col=>col.name==='accessMode')) {
      store.transaction(()=>{
        store.sql.exec("ALTER TABLE chat_sessions ADD COLUMN accessMode TEXT NOT NULL DEFAULT 'read-only'")
        store.sql.exec("UPDATE chat_sessions SET accessMode='workspace-write' WHERE role='additional'")
      })
    }
    initMemory(store)
    initArchive(store)
    initQuestions(store)
    initAssignments(store)
    initAccess(store)
    initRestore(store)
    this.deliveries = new Deliveries(store, (target, action) => this.serial(target, async () => {
      const session = this.session(target)
      const app = await this.connect(session)
      const thread = this.session(target).thread_id!
      return action({ history: () => app.history(thread), send: (text, id) => app.send(thread, text, id) })
    }))
  }

  private async serial<T>(target: Target, run: () => Promise<T>, purpose='chat'): Promise<T> {
    const key = JSON.stringify([purpose,target.sessionId])
    const previous = this.locks.get(key) ?? Promise.resolve()
    const current = previous.then(run, run)
    this.locks.set(key, current)
    try { return await current } finally { if (this.locks.get(key) === current) this.locks.delete(key) }
  }

  target(session: ChatSession): Target {
    return { environmentId: this.store.environmentId, ...(session.role === 'global' ? {} : {workspaceId: session.workspace}), sessionId: session.id,
      conversationId: session.conversation, ...(session.delegation ? { delegationId: session.delegation } : {}) }
  }

  session(target: Target): ChatSession {
    const row = this.store.sql.prepare('SELECT * FROM chat_sessions WHERE id=?').get(target.sessionId ?? '') as unknown as ChatSession | undefined
    if (!row || target.environmentId !== this.store.environmentId || (row.role === 'global' ? undefined : row.workspace) !== target.workspaceId ||
      row.conversation !== target.conversationId || (target.delegationId ?? null) !== row.delegation) throw Error('Destino de conversa inválido')
    return row
  }

  createPrincipal(request: Command, workspace: string, cwd: string) {
    return this.create(request,cwd,'Principal',undefined,workspace)
  }

  createAdditional(request:Command,cwd:string,title:string,parent:ChatSession) {
    return this.create(request,cwd,title,parent)
  }

  createGlobal(request: Command, cwd: string, title: string) {
    return this.create(request, cwd, title, undefined, undefined, 'global')
  }

  private create(request: Command, cwd: string, title: string, parent?: ChatSession, workspace?: string, role: ChatSession['role'] = parent ? 'additional' : 'principal') {
    const accessMode = sessionAccessMode(request.payload.accessMode, parent?.accessMode ?? (role==='global' ? 'read-only' : 'workspace-write'))
    const session: ChatSession = { accessMode, provider:sessionProvider(request.payload.provider ?? parent?.provider), id: randomUUID(), workspace: parent?.workspace ?? workspace ?? randomUUID(), conversation: randomUUID(),
      title, cwd, role, parent: parent?.id ?? null, delegation: parent ? request.operationId : null, thread_id: null }
    this.store.sql.prepare('INSERT INTO chat_sessions(id,workspace,conversation,cwd,title,role,parent,delegation,thread_id,provider,accessMode) VALUES(?,?,?,?,?,?,?,?,?,?,?)')
      .run(session.id, session.workspace, session.conversation, cwd, title, session.role, session.parent, session.delegation, null, session.provider, accessMode)
    const target = this.target(session)
    this.store.append({ ...request, target }, 'session.opened', { title, cwd, role: session.role,provider:session.provider,accessMode })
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

  async connect(session: ChatSession): Promise<Provider> {
    if (archived(this.store,session.workspace)) return Promise.reject(Error('Atividade arquivada'))
    const restricted=requiresMediatedTools(this,session)
    const current = this.connections.get(session.id)
    if (current) return current
    const target = this.target(session)
    let opened = false
    const receive = (event:ProviderEvent) => {
      if (this.closed) return
      if (this.connections.get(session.id) !== connection) return
      if (event.kind === 'disconnected') {
        this.connections.delete(session.id)
        this.questions.delete(session.id)
        this.store.append(command('provider.disconnect', target), 'provider.disconnected', { text: event.text })
        if (opened) {
          this.store.append(command('provider.reconnect',target),'provider.reconnecting',{})
          void this.reconnect(target).catch(()=>{})
        }
      } else if (session.thread_id === event.threadId) this.onEvent(session, app, event)
    }
    const app=providerFor(session.provider,session.cwd,receive,restricted,this.executable,this.claudeTransport,session.accessMode)
    const hasPrevious = this.store.sql.prepare('SELECT 1 FROM previous_conversations WHERE session_id=? LIMIT 1').get(session.id)
    const unused = !!session.thread_id && !this.store.sql.prepare(`SELECT 1 FROM events WHERE json_extract(target,'$.conversationId')=?
      AND (kind IN ('chat.message','chat.question','turn.started','turn.completed') OR kind LIKE 'delivery.%') LIMIT 1`).get(session.conversation)
    const accessInstructions = session.accessMode==='read-only' ? 'Mirai access: read only.' : session.parent ?
      'Mirai grants file edits only for reserved assignment directories. Use mirai_file and respect its authorization result.' :
      'The person enabled editing in this Mirai session. Use the Mirai workspace API mirai_file (write, read, list) with a relative path to create, update or inspect files in this activity. Mirai validates the destination and permission for each request.'
    const roleInstructions = session.role === 'global' ? 'You are an independent global conversation for this environment. Use mirai_catalog and mirai_create_workspace for activity creation.' : session.parent ? 'Use mirai_file to inspect the assigned directory and perform authorized file edits. Use this chat for the delegated task. If you need the person to decide, call mirai_ask and end the turn until answered. Once the task is complete, call mirai_result with the final result exactly once.' :
        'You are the primary chat. Whenever asked to delegate, call mirai_delegate. End that turn after dispatch. A later turn brings the result.' + (hasPrevious ? ' Start from this conversation and workspace files. Only use mirai_history to consult earlier conversations after explicit permission. Never retrieve history through shell, provider storage, or another session.' : '')
    const connection = app.open(session.thread_id ?? undefined, session.role === 'global' ? [...globalTools,fileTool] : session.parent ? [finishTool,askTool,fileTool] : [fileTool,...assignmentTools,forwardTool,pendingTool,...(hasPrevious ? [historyTool] : [])],
      roleInstructions+' '+accessInstructions, unused)
      .then(thread => {
        if (this.closed || this.connections.get(session.id)!==connection) {app.close(); throw Error('Conexão encerrada')}
        opened = true
        if (session.thread_id && session.thread_id !== thread)
          this.store.append(command('provider.resume',target),'provider.replaced',{previous:session.thread_id,thread,reason:'empty'})
        session.thread_id = thread
        this.store.sql.prepare('UPDATE chat_sessions SET thread_id=? WHERE id=?').run(thread, session.id)
        return app
      }).catch(error => {
        if (this.connections.get(session.id) === connection) this.connections.delete(session.id)
        app.close()
        if (!this.closed) this.store.append(command('provider.reconnect',target),'provider.intervention',{text:String(error)})
        throw error
      })
    this.connections.set(session.id, connection)
    return connection
  }

  async reconnect(target:Target) {
    await this.connect(this.session(target))
    this.store.append(command('provider.reconnect',target),'provider.reconnected',{})
    return {connected:true}
  }

  allowHistory(request:Command) {return allowHistory(this,request)}

  protected onEvent(session: ChatSession, app: Provider, event: ProviderEvent) {
    const target = { ...this.target(session), ...(event.turnId ? {turnId: event.turnId} : {}) }
    const req = command('provider.event', target)
    if (event.kind === 'message') this.store.append(req, 'chat.message', { role: 'assistant', text: event.text })
    if (event.kind === 'started' || event.kind === 'completed') this.store.append(req, 'turn.' + event.kind,
      { status: event.status, text: event.text })
    if (event.kind === 'completed' && session.role === 'principal') void this.deliveries.flush(true, session.id)
    if (event.kind === 'compacted') this.store.append(req, 'thread.compacted', {})
    if (event.kind === 'question') {
      this.questions.set(session.id, event)
      recordQuestion(this.store,req,event.requestId!,event.questions ?? [])
    }
    if (event.kind === 'tool' && event.requestId !== undefined) {
      const id = event.requestId
      const result=session.parent ? this.serial(target,()=>this.tool(session,event),'tool') : this.tool(session,event)
      void result.then(result => app.toolResult(id, result, true),
        error => app.toolResult(id, (error as Error).message, false)).catch(() => {})
    }
  }

  protected async tool(origin: ChatSession, event: ProviderEvent): Promise<string> {
    let args = event.args ?? {}
    if (event.tool==='mirai_delegate' || event.tool==='mirai_create_workspace') {
      const accessMode=sessionAccessMode(args.accessMode,origin.accessMode)
      if (accessModes.indexOf(accessMode)>accessModes.indexOf(origin.accessMode)) throw Error('Escolha esse modo de acesso no formulário de criação da sessão.')
      args={...args,accessMode}
    }
    if (event.tool==='mirai_file') return sessionFile(this,origin,args)
    if (origin.parent && ['cancelled','declined'].includes(assignment(this.store,origin.delegation!)?.state ?? '')) throw Error('Atribuição encerrada')
    if (origin.parent && event.tool==='mirai_ask' && event.callId) {
      recordQuestion(this.store,command('assignment.ask',this.target(origin)),event.callId,[{id:'answer',question:textField(args.question,'Pergunta')}])
      return 'Pergunta registrada. Encerre o turno e aguarde a resposta.'
    }
    if (origin.role==='principal' && event.tool==='mirai_questions') return JSON.stringify(questionsFor(this,origin))
    if (origin.role==='principal' && event.tool==='mirai_forward' && event.callId)
      return JSON.stringify(await forwardGuidance(this,command('assignment.forward',this.target(origin),args,event.callId)))
    if (origin.role==='principal' && event.tool==='mirai_worktrees') return JSON.stringify(readyTrees(this,origin.workspace))
    if (origin.role === 'global') return globalTool(this,origin,String(event.tool),args,String(event.callId ?? ''))
    if (origin.role === 'principal' && event.tool === 'mirai_history') return previousMessages(this,origin)
    if (origin.parent && event.tool === 'mirai_result') {
      const parent = this.store.sql.prepare('SELECT * FROM chat_sessions WHERE id=? AND workspace=?').get(origin.parent, origin.workspace) as unknown as ChatSession
      if (!parent || parent.role !== 'principal' || Object.keys(args).some(k => k !== 'result')) throw Error('Destino do resultado inválido')
      this.deliveries.queue(this.target(origin), this.target(parent), textField(args.result, 'Resultado'),()=>completeAssignment(this,origin))
      void this.deliveries.flush()
      return 'Resultado registrado para a principal.'
    }
    if (origin.role !== 'principal' || event.tool !== 'mirai_delegate' || !event.callId ||
        Object.keys(args).some(key => !['title','instruction','intent','worktreeIds','provider','accessMode'].includes(key))) throw Error('Destino de delegação inválido')
    const request = command('assignment.start',this.target(origin),args,event.callId)
    const {target} = await startAssignment(this,request)
    return JSON.stringify({ sessionId: target.sessionId, delegationId: target.delegationId })
  }

  access(request:Command) {
    // Completion and file tools share the session lock with cancellation. Starting a turn takes its own lock.
    if(request.action==='assignment.end') return this.serial(request.target,()=>decideAccess(this,request),'tool')
    return decideAccess(this,request)
  }

  send(request: Command): Promise<Data> {
    if (request.target.workspaceId && archived(this.store,request.target.workspaceId)) return Promise.reject(Error('Atividade arquivada'))
    if (request.action === 'chat.send' && ['/clear','/new'].includes(String(request.payload.text).trim())) {
      return this.serial(request.target,async () => {
        const result=archiveConversation(this,request)
        const active=this.store.sql.prepare('SELECT conversation FROM chat_sessions WHERE id=?').get(result.target.sessionId!)
        if (active?.conversation !== result.target.conversationId) return result
        const current=this.session(result.target)
        if (current.thread_id) return result
        const old=this.connections.get(current.id)
        this.connections.delete(current.id)
        this.questions.delete(current.id)
        if (old) await old.then(app=>app.close(),()=>{})
        await this.connect(current)
        void this.deliveries.flush(false,current.id)
        return result
      })
    }
    return this.serial(request.target, () => this.sendNow(request))
  }

  private async sendNow(request: Command): Promise<Data> {
    const session = this.session(request.target)
    const text = textField(request.payload.text, 'Mensagem')
    const app = await this.connect(session)
    requiresMediatedTools(this,session)
    const question = pendingQuestion(this.store,session.conversation)
    let fresh = false
    const intent = this.store.once(request, () => {
      if (request.action==='chat.answer' && (!question || request.payload.requestId!==question.requestId))
        throw Error('Esta pergunta já foi encerrada. Confira a conversa antes de enviar outra mensagem.')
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
        if (this.questions.get(session.id)?.requestId===question.requestId) app.answer(question.requestId, answers)
        else await app.send(this.session(request.target).thread_id!,text,request.operationId)
        this.questions.delete(session.id)
        resolveQuestion(this.store,request,question.requestId)
      } else await app.send(session.thread_id ?? this.session(request.target).thread_id!, text, request.operationId)
    } catch (error) {
      this.store.append(request, 'chat.failed', { text: String(error) })
      throw error
    }
    return intent
  }

  disconnectSession(id:string) {
    const connection=this.connections.get(id)
    this.connections.delete(id)
    this.questions.delete(id)
    if (connection) void connection.then(app=>app.close(),()=>{})
  }

  disconnectWorkspace(workspace: string) {
    for (const row of this.store.sql.prepare('SELECT id FROM chat_sessions WHERE workspace=?').all(workspace)) {
      this.disconnectSession(String(row.id))
    }
  }

  close() { this.closed = true; for (const connection of this.connections.values()) void connection.then(app => app.close(), () => {}) }
}

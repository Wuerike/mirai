import { ApplicationError, appError, eventErrorFields, isRecord, isTarget, resolveLocale, type Locale } from "@mirai/contracts"
import {initHandoffs,cancelHandoff,confirmHandoff,reconcileHandoff,previewHandoff,type ContextMessage} from './handoff'
import {isProviderName,providerNames} from '@mirai/contracts'
import { randomUUID } from 'node:crypto'
import { accessModes, command, readResourceMention, sessionAccessMode, sessionKey, type AccessMode, type Command, type Data, type EffortLevel, type Target } from '@mirai/contracts'
import { setTimeout as delay } from 'node:timers/promises'
import { initAccess, sessionFile, decideAccess, draftsInstructions, effectiveAccessMode, reconcileAssignmentAccess, requiresMediatedTools } from '../delegations/writeAccess'
import { changeDelegatedAccess } from '../delegations/changeAccess'
import { questionsFor, initQuestions, recordQuestion, resolveQuestion, recordAnswer, pendingQuestion, forwardGuidance } from '../delegations/questions'
import { assignment, assignmentEvent, delegatedAccess, finalAssignmentText, deliverAssignment, initAssignments, readyTrees, sendAssignmentInstruction, startAssignment } from '../delegations/assign'
import { ProviderRejected, providerMessageText, type ChatProvider, type Content, type OpenOptions, type ProviderAccess, type ProviderEvent, type ProviderId, type ProviderRegistry } from '../providers/provider'
import { providerRegistry } from '../providers/registry'
import type { ChatItem } from '../providers/translate'
import { Deliveries } from './delivery'
import { edit, enqueue, initQueue, next, pause, queued, remove, resume, type MessageRoute, type Queued } from './queue'
import { lastRequest, Requests } from './requests'
import { initAttachments, loadImages, readImages, saveImages, withoutImages } from './attachments'
import { toolPolicy } from './permissions'
import { fork, rewind } from './rewind'
import { changeSession } from './lifecycle'
import { listSessions } from './directory'
import { mentionedSessionStatus, mentionedTerminal } from './mentionedResources'
import { confirmInHistory, sendSessionMessage } from './message'
import { activitySessionTitles } from './titles'
import { sessionTools, sessionToolInstructions } from './toolCatalog'
import { humanTurnPrompt, initAccessState } from './accessState'
import type { Store } from '../storage/database'

import { advanceNativeCursor } from './nativeConversations'
import { allowHistory, archiveConversation, initRestore, previousMessages } from './restore'

import { initMemory } from '../lifecycle/memory'
import { archived, initArchive } from '../lifecycle/archive'
import { configuration, sessionCatalog, validateConfiguration } from './catalog'

export interface ChatSession {
  display_locale?: Locale
  provider?:ProviderId
  accessMode:AccessMode
  access_source:'explicit' | 'inherited'
  access_sequence?:number
  title_suggestion?:string|null
  id: string; workspace: string; conversation: string; cwd: string; title: string
  role: 'independent' | 'additional' | 'branch'; parent: string | null; delegation: string | null; thread_id: string | null; model?: string | null; effort?:EffortLevel|null; ended_at: number | null
}
const fieldCodes = {
  Terminal:'invalidTerminal', Item:'invalidItem', Atividade:'invalidActivity', Pergunta:'invalidQuestion', Resultado:'invalidResult', Resposta:'invalidAnswer', Mensagem:'invalidMessage', Modelo:'invalidModel', Nome:'invalidName', Turno:'invalidTurn', Delegação:'invalidDelegation', Orientação:'invalidGuidance', Título:'invalidTitle', Instrução:'invalidInstruction', Operação:'invalidOperation', Arquivo:'invalidFile', Caminho:'invalidPath', Referência:'invalidReference', Projeto:'invalidProject'
} as const
export function textField(value: unknown, label: keyof typeof fieldCodes): string {
  if (typeof value !== 'string' || !value.trim()) throw appError(fieldCodes[label])
  return value
}

/** Bytes of a tool output kept in chat_outputs. */
const maxOutput = 1 << 20

/** The names the person sees in the mode picker (apps/ui sessions/AccessModePicker.tsx). */
const modeLabels: Record<AccessMode, string> = { 'read-only': 'Somente leitura', 'workspace-write': 'Editar na atividade', 'full-access': 'Acesso total' }

interface Staging { receive:(event:ProviderEvent)=>void; promoted:boolean; connection?:Promise<ChatProvider> }

export class Chats {
  readonly deliveries: Deliveries
  readonly requests: Requests
  private locks = new Map<string, Promise<unknown>>()
  private sending=0
  private update?:{started:boolean;drains:Map<string,Target>}
  private closed = false
  private preparing=new Set<string>()
  private connections = new Map<string, Promise<ChatProvider>>()
  private staging = new Set<Promise<ChatProvider>>()
  private accessRevisions = new Map<string, number>()
  /** What a mirai_file write replaced, by call, until its settled item is recorded with it (up to 1 MB). */
  readonly replaced = new Map<string, string>()
  /** The turn each subagent call ran in, by session and call. */
  private launches = new Map<string, string>()
  constructor(readonly store: Store, private providers:ProviderRegistry=providerRegistry()) {
    // chat_outputs is keyed by session and item: a fork or an adoption repeats the tool ids of the conversation it continues.
    if (store.sql.prepare('PRAGMA table_info(chat_outputs)').all().some(column => column.name === 'session_id' && column.pk === 0)) store.sql.exec('DROP TABLE chat_outputs')
    store.sql.exec(`CREATE TABLE IF NOT EXISTS chat_sessions (
      id TEXT PRIMARY KEY, workspace TEXT NOT NULL, conversation TEXT NOT NULL UNIQUE, cwd TEXT NOT NULL,
      title TEXT NOT NULL, role TEXT NOT NULL, parent TEXT REFERENCES chat_sessions(id), delegation TEXT UNIQUE, thread_id TEXT,
      accessMode TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS chat_outputs (session_id TEXT NOT NULL REFERENCES chat_sessions(id), item_id TEXT NOT NULL, output TEXT NOT NULL,
      cut INTEGER NOT NULL, PRIMARY KEY(session_id,item_id))`)
    if (!store.sql.prepare('PRAGMA table_info(chat_sessions)').all().some(column => column.name === 'model')) store.sql.exec('ALTER TABLE chat_sessions ADD COLUMN model TEXT')
    if (!store.sql.prepare("SELECT 1 FROM pragma_table_info('chat_sessions') WHERE name='effort'").get()) store.sql.exec('ALTER TABLE chat_sessions ADD COLUMN effort TEXT')
    if (!store.sql.prepare("SELECT 1 FROM pragma_table_info('chat_sessions') WHERE name='display_locale'").get())
      store.sql.exec("ALTER TABLE chat_sessions ADD COLUMN display_locale TEXT NOT NULL DEFAULT 'en'")
    store.sql.exec('CREATE INDEX IF NOT EXISTS chat_sessions_workspace ON chat_sessions(workspace)')
    if (!store.sql.prepare('PRAGMA table_info(chat_sessions)').all().some(column => column.name === 'title_suggestion')) {
      // NULL awaits a first prompt, a nonempty value awaits a decision, and an empty value closes the suggestion.
      store.sql.exec(`ALTER TABLE chat_sessions ADD COLUMN title_suggestion TEXT;
        UPDATE chat_sessions SET title_suggestion='' WHERE id IN (
          SELECT json_extract(target,'$.sessionId') FROM events WHERE kind='session.renamed' OR
          (kind='chat.message' AND json_extract(payload,'$.role')='user'))`)
    }
    initMemory(store)
    initArchive(store)
    initQuestions(store)
    initAssignments(store)
    initAccessState(store)
    initAccess(store)
    initRestore(store)
    store.sql.exec(`CREATE TABLE IF NOT EXISTS native_session_tool_catalogs (
      conversation TEXT NOT NULL, provider TEXT NOT NULL, thread TEXT NOT NULL,
      PRIMARY KEY(conversation,provider,thread),
      FOREIGN KEY(conversation,provider) REFERENCES native_conversations(conversation,provider) ON DELETE CASCADE)`)
    if (!store.sql.prepare("SELECT 1 FROM pragma_table_info('native_session_tool_catalogs') WHERE name='version'").get())
      store.sql.exec('ALTER TABLE native_session_tool_catalogs ADD COLUMN version INTEGER NOT NULL DEFAULT 1')
    initHandoffs(store)
    initQueue(store)
    store.sql.exec("CREATE INDEX IF NOT EXISTS session_message_delivery ON events(operation_id,sequence) WHERE kind='chat.messageDelivery'")
    initAttachments(store)
    this.deliveries = new Deliveries(store, (target, action) => this.serial(target, async () => {
      const session = this.session(target)
      const app = await this.connect(session)
      const thread = this.session(target).thread_id!
      return action({ history: () => app.history(thread), send: (text, opts) => app.send(thread, { text }, opts) })
    }))
    this.endTurns()
    // Cards left pending waited on a Claude process that ended with the service.
    this.requests = new Requests(store)
    this.requests.expire()
    // The turn a queue waited on ended with the service.
    for (const row of store.sql.prepare('SELECT DISTINCT s.* FROM chat_queue q JOIN chat_sessions s ON s.id=q.session AND s.conversation=q.conversation WHERE q.paused=0').all())
      pause(store, command('queue.recover', this.target(row as unknown as ChatSession)))
  }

  /**
   * A turn left open ends interrupted: on start for a stopped service (its tools without a result end unfinished),
   * or for one session whose Claude process was lost (they end interrupted).
   */
  private endTurns(sessionId?: string, toolState: 'unfinished' | 'interrupted' = 'unfinished') {
    const sql = this.store.sql, now = Date.now(), scope = sessionId ?? null
    const running = sql.prepare(`SELECT target,payload FROM events WHERE sequence IN (SELECT MAX(sequence) FROM events
      WHERE kind='chat.item' AND (? IS NULL OR json_extract(target,'$.sessionId')=?) GROUP BY json_extract(payload,'$.itemId'))
      AND json_extract(payload,'$.state')='running'`).all(scope, scope)
    for (const row of running) this.store.append(command('chat.recover', JSON.parse(String(row.target))), 'chat.item',
      { ...JSON.parse(String(row.payload)), state: toolState })
    const open = sql.prepare(`SELECT target,payload FROM events s WHERE kind='turn.started' AND (? IS NULL OR json_extract(target,'$.sessionId')=?)
      AND NOT EXISTS (SELECT 1 FROM events c WHERE c.kind='turn.completed' AND json_extract(c.target,'$.sessionId')=json_extract(s.target,'$.sessionId')
      AND json_extract(c.target,'$.turnId')=json_extract(s.target,'$.turnId'))`).all(scope, scope)
    for (const row of open) {
      const at = Number(JSON.parse(String(row.payload)).at)
      this.store.append(command('turn.recover', JSON.parse(String(row.target))), 'turn.completed',
        { status: 'interrupted', at: now, durationMs: Number.isFinite(at) ? now - at : 0 })
    }
    this.endTasks(sessionId)
  }

  /** The latest `chat.task` of each subagent still running, in one session or all. */
  private runningTasks(sessionId?: string) {
    const scope = sessionId ?? null
    return this.store.sql.prepare(`SELECT target,payload FROM events WHERE sequence IN (SELECT MAX(sequence) FROM events
      WHERE kind='chat.task' AND (? IS NULL OR json_extract(target,'$.sessionId')=?) GROUP BY json_extract(target,'$.sessionId'), json_extract(payload,'$.taskId'))
      AND json_extract(payload,'$.state')='running'`).all(scope, scope)
  }

  /** Subagents still running when their Claude process ended or the person stopped the turn end without a conclusion. */
  private endTasks(sessionId?: string) {
    const now = Date.now()
    for (const row of this.runningTasks(sessionId)) this.store.append(command('chat.recover', JSON.parse(String(row.target))), 'chat.task',
      { ...JSON.parse(String(row.payload)), state: 'unfinished', endedAt: now, at: now })
  }

  output(request: Command) {
    const row = this.store.sql.prepare(`SELECT o.output,o.cut FROM chat_outputs o JOIN chat_sessions s ON s.id=o.session_id
      WHERE o.item_id=? AND s.id=? AND s.workspace=?`).get(textField(request.payload.itemId, 'Item'), request.target.sessionId ?? '', request.target.workspaceId ?? '')
    if (!row) throw appError('outputNotFound')
    return { output: String(row.output), cut: row.cut === 1 }
  }

  get updateConflict() {
    return this.locks.size>0 || this.sending>0 || this.update?.started===true
  }

  reserveUpdate(){
    if(this.update || this.updateConflict)throw appError('operationInProgress')
    this.update={started:false,drains:new Map()}
  }

  cancelUpdate(){
    const held=this.update
    this.update=undefined
    if(!held || this.closed)return
    for(const target of held.drains.values())void this.drain(target).catch(()=>{})
    void this.deliveries.flush()
  }

  // Sending can outlive the session lock before the provider reports turn.started.
  private trackSend(pending:Promise<void>){
    this.sending++
    void pending.finally(()=>{this.sending--})
  }

  private async serial<T>(target: Target, run: () => Promise<T> | T, purpose='chat'): Promise<T> {
    if(this.update)throw appError('operationInProgress')
    const key = JSON.stringify([purpose,target.sessionId])
    const previous = this.locks.get(key) ?? Promise.resolve()
    const current = previous.then(run, run)
    this.locks.set(key, current)
    try { return await current } finally { if (this.locks.get(key) === current) this.locks.delete(key) }
  }

  target(session: ChatSession): Target {
    return { environmentId: this.store.environmentId, workspaceId: session.workspace, sessionId: session.id,
      conversationId: session.conversation, ...(session.delegation ? { delegationId: session.delegation } : {}) }
  }

  session(target: Target, includeEnded=false): ChatSession {
    const row = this.store.sql.prepare('SELECT * FROM chat_sessions WHERE id=?').get(target.sessionId ?? '') as unknown as ChatSession | undefined
    if (!row || target.environmentId !== this.store.environmentId || row.workspace !== target.workspaceId ||
      row.conversation !== target.conversationId || (target.delegationId ?? null) !== row.delegation) throw appError('invalidConversationTarget')
    if (!includeEnded && row.ended_at!==null) throw appError('sessionEnded')
    return row
  }

  canReceiveMessage(session: ChatSession) {
    if (session.ended_at !== null || !this.providers[session.provider ?? 'claude']) return false
    try { requiresMediatedTools(this, session) }
    catch (error) { if (error instanceof ApplicationError) return false; throw error }
    return true
  }

  createIndependent(request:Command) {
    return this.store.once(request,()=>{
      const workspace=textField(request.target.workspaceId,'Atividade')
      const row=this.store.sql.prepare('SELECT path FROM workspaces WHERE id=? AND ready=1').get(workspace)
      if(!row || archived(this.store,workspace))throw appError('activityUnavailable')
      if(request.payload.worktreeId!==undefined || request.payload.projectId!==undefined || request.target.worktreeId || request.target.projectId)
        throw appError('newIndependentSessionsStartAtTheActivityRoot')
      return this.insertIndependent(request,workspace,String(row.path))
    })
  }

  /** Called inside the transaction that creates the session or its activity. */
  insertIndependent(request:Command,workspace:string,cwd:string) {
    const count=this.store.sql.prepare("SELECT COUNT(*) AS n FROM chat_sessions WHERE workspace=? AND role='independent'").get(workspace)!
    return this.create(request,cwd,'Sessão '+(Number(count.n)+1),workspace)
  }

  changeSession(request:Command) {
    return this.serial(request.target,()=>{
      const result=changeSession(this,request)
      // A retry after /resume must not close the reopened agent.
      if(request.action==='session.end' && this.store.sql.prepare('SELECT ended_at FROM chat_sessions WHERE id=?').get(request.target.sessionId!)?.ended_at!=null)
        this.disconnectSession(request.target.sessionId!)
      return result
    })
  }

  createAdditional(request:Command,cwd:string,title:string,parent:ChatSession) {
    return this.create(request,cwd,title,parent.workspace,parent)
  }

  private create(request: Command, cwd: string, title: string, workspace: string, parent?: ChatSession) {
    const role: ChatSession['role'] = parent ? 'additional' : 'independent'
    const accessMode = sessionAccessMode(request.payload.accessMode, parent?.accessMode ?? 'workspace-write')
    const provider=(parent ? parent.provider : request.payload.provider)??'claude'
    if(!isProviderName(provider))throw appError('invalidAgent')
    const access_source = parent && request.payload.accessMode === undefined ? 'inherited' : 'explicit'
    const session: ChatSession = { accessMode,access_source,provider, id: randomUUID(), workspace, conversation: randomUUID(),
      title, cwd, role, parent: parent?.id ?? null, delegation: parent ? request.operationId : null, thread_id: null, ended_at:null }
    this.store.sql.prepare('INSERT INTO chat_sessions(id,workspace,conversation,cwd,title,role,parent,delegation,thread_id,accessMode,provider,display_locale,access_source) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)')
      .run(session.id, session.workspace, session.conversation, cwd, title, session.role, session.parent, session.delegation, null, accessMode,provider, parent?.display_locale ?? 'en',access_source)
    const target = this.target(session)
    this.store.append({ ...request, target }, 'session.opened', { title, cwd, role: session.role,accessMode,provider })
    return { target }
  }

  handoff(req:Command){
    return this.serial(req.target,async()=>{
      if(req.action==='handoff.cancel')return cancelHandoff(this,req)
      if(req.action==='handoff.check')return reconcileHandoff(this,req)
      const session=this.session(req.target)
      this.preparing.add(session.id)
      try{return await confirmHandoff(this,req)}finally{this.preparing.delete(session.id)}
    })
  }
  preview(req:Command){return previewHandoff(this,req)}

  async summarize(session:ChatSession,entries:ContextMessage[]):Promise<string>{
    const factory=await this.requireInstalled(session)
    const parts=new Map<string,string>()
    let finish!:(value:string)=>void,fail!:(error:Error)=>void
    const result=new Promise<string>((resolve,reject)=>{finish=resolve;fail=reject})
    const app=factory(session.cwd,event=>{
      if(event.kind==='item'&&event.item.kind==='text')parts.set(event.item.itemId,event.item.text)
      if(event.kind==='completed'){
        if(event.status==='completed')finish([...parts.values()].join('\n'))
        else if(event.rejection)fail(new ProviderRejected(event.text??appError('theSourceDidNotFinishTheSummary').message,event.rejection))
        else fail(appError('theSourceDidNotFinishTheSummary'))
      }
      if(event.kind==='disconnected')fail(Error(event.text))
      if(event.kind==='tool')app.toolResult(event.requestId,'Resumo sem ferramentas',false)
    },{mode:'read-only',mediated:true,policy:()=>({'read-only':[],'workspace-write':[]}),ask:async()=>({decision:'deny'})})
    let timer:ReturnType<typeof setTimeout>|undefined
    try{
      const run=async()=>{
        const thread=await app.open(undefined,[],'Resuma somente os registros fornecidos. Indique objetivo, decisões, arquivos, resultados e pendências. Preserve incertezas.',{summary:true,model:session.model??undefined})
        await app.send(thread,{text:JSON.stringify(entries.map(({role,text})=>({role,text})))})
      }
      const deadline=new Promise<never>((_,reject)=>{timer=setTimeout(()=>reject(appError('summaryTimedOut')),45000)})
      const [,text]=await Promise.race([Promise.all([run(),result]),deadline])
      return text
    }finally{clearTimeout(timer);app.close()}
  }

  selectProvider(req:Command){
    return this.serial(req.target,async()=>{
      const session=this.session(req.target), provider=req.payload.provider
      if(!isProviderName(provider))throw appError('invalidAgent')
      if(archived(this.store,session.workspace))throw appError('activityArchived')
      return this.store.once(req,()=>{
        if(this.store.sql.prepare("SELECT 1 FROM events WHERE json_extract(target,'$.conversationId')=? AND kind IN ('chat.message','turn.started')").get(session.conversation))throw appError('useAHandoffAfterTheFirstSend')
        this.disconnectSession(session.id)
        this.store.sql.prepare('UPDATE chat_sessions SET provider=?,thread_id=NULL,model=NULL,effort=NULL WHERE id=?').run(provider,session.id)
        this.store.append(req,'session.provider',{provider})
        return {provider}
      })
    })
  }

  async requireInstalled(session:ChatSession){
    const provider=session.provider??'claude'
    const factory=this.providers[provider]
    if(!factory)throw appError('providerUnavailable',provider)
    if(this.providers.checkInstallation)await this.providers.checkInstallation(provider,session.cwd)
    return factory
  }

  async stageDestination(session:ChatSession, receive:Staging['receive']){
    const stage:Staging={receive,promoted:false}
    const app=await this.connect(session,{strictResume:true},false,stage)
    const connection=stage.connection!
    return {
      app,
      promote:()=>{
        const source=this.connections.get(session.id)
        stage.promoted=true
        this.staging.delete(connection)
        this.connections.set(session.id,connection)
        void source?.then(agent=>agent.close(),()=>{})
        if(session.provider==='codex'&&session.thread_id)
          this.store.sql.prepare('INSERT OR IGNORE INTO native_session_tool_catalogs(conversation,provider,thread,version) VALUES(?,?,?,4)')
            .run(session.conversation,session.provider,session.thread_id)
      },
      discard:()=>{
        if(this.staging.delete(connection))app.close()
      },
    }
  }

  /** The session's agent process, opened on first use. Options can reopen it at an earlier point. */
  async connect(session: ChatSession, options: OpenOptions = {}, persist=true, stage?:Staging): Promise<ChatProvider> {
    this.session(this.target(session))
    if (archived(this.store,session.workspace)) return Promise.reject(appError('activityArchived'))
    const restricted=requiresMediatedTools(this,session)
    if(persist && this.preparing.has(session.id))throw appError('agentSwitchInProgress')
    const factory=await this.requireInstalled(session)
    this.session(this.target(session))
    const current = this.connections.get(session.id)
    if (current&&!stage) return current
    const fileInstructions = draftsInstructions(this, session)
    const target = this.target(session)
    const active=()=>stage?stage.promoted:persist || this.store.sql.prepare('SELECT provider FROM chat_sessions WHERE id=?').get(session.id)?.provider===session.provider
    let opened = false
    const receive = (event:ProviderEvent) => {
      if (this.closed) return
      if(stage&&!stage.promoted){
        if(!this.staging.has(connection))return
        if(event.kind==='tool')app.toolResult(event.requestId,'A passagem aguarda confirmação',false)
        else stage.receive(event)
        return
      }
      if (this.connections.get(session.id) !== connection) return
      if(!active()){
        if(event.kind==='tool')app.toolResult(event.requestId,'A passagem aguarda confirmação',false)
        return
      }
      if (event.kind === 'disconnected') {
        this.connections.delete(session.id)
        this.requests.expire({ sessionId: session.id })
        this.endTurns(session.id, 'interrupted')
        pause(this.store, command('queue.pause', target))
        this.store.append(command('provider.disconnect', target), 'provider.disconnected', { text: event.text,...(event.issue && {issue:event.issue}) })
        if (opened) {
          this.store.append(command('provider.reconnect',target),'provider.reconnecting',{})
          void this.reconnect(target).catch(()=>{})
        }
      } else if (session.thread_id === event.threadId) this.onEvent(session, app, event)
    }
    const provider=session.provider ?? 'claude'
    const app=factory(session.cwd,receive,{mode:effectiveAccessMode(this,session),mediated:restricted,policy:()=>toolPolicy(this.store),
      current:()=>this.liveAccess(target),
      ask:(turnId,ask)=>!active()?Promise.resolve({decision:'deny'}):this.requests.open({...this.target(session),...(turnId ? {turnId} : {})},ask)})
    const hasPrevious = this.store.sql.prepare('SELECT 1 FROM previous_conversations WHERE session_id=? LIMIT 1').get(session.id)
    const accessInstructions = session.accessMode==='read-only' ? 'Mirai access: read only.' : session.parent ?
      'Mirai grants file edits only for reserved assignment directories. Use mirai_file and respect its authorization result.' :
      'The person enabled editing in this Mirai session. Use the Mirai workspace API mirai_file (write, read, list) with a relative path to create, update or inspect files in this activity. Mirai validates the destination and permission for each request.'
    const branch = session.role === 'branch'
    const roleInstructions = branch ? '' : session.parent ? 'Use mirai_file to inspect the assigned directory and perform authorized file edits. Use this chat for the delegated task. If you need the person to decide, call mirai_ask and end the turn until answered. End with the final result in your reply. Mirai delivers it to the assigning session. You may also deliver it explicitly with mirai_result.' :
        'Whenever asked to delegate, call mirai_delegate. End that turn after dispatch. A later turn brings the result back to this session.' + (hasPrevious ? ' Start from this conversation and workspace files. Only use mirai_history to consult earlier conversations after explicit permission. Never retrieve history through shell, provider storage, or another session.' : '')
    const priorThread = session.thread_id
    const catalogVersion = 4
    const legacyCatalog = provider === 'codex' && !!priorThread && !this.store.sql.prepare(`SELECT 1 FROM native_session_tool_catalogs
      WHERE conversation=? AND provider=? AND thread=? AND version>=?`).get(session.conversation, provider, priorThread, catalogVersion)
    const connection = app.open(priorThread ?? undefined, sessionTools(session, !!hasPrevious),
      `${roleInstructions} ${accessInstructions} ${fileInstructions} ${sessionToolInstructions}`.trim(),
      { model:session.model??undefined,effort:session.effort??undefined,legacyCatalog, ...provider==='claude'&&priorThread?{
        strictResume:!!this.store.sql.prepare('SELECT 1 FROM native_conversations WHERE conversation=? AND provider=? AND last_sequence>0')
          .get(session.conversation,provider),
      }:{}, ...options })
      .then(thread => {
        if (this.closed || (stage?!this.staging.has(connection):this.connections.get(session.id)!==connection)){
          app.close()
          throw appError('connectionClosed')
        }
        opened = true
        session.thread_id = thread
        if(persist)this.store.sql.prepare('UPDATE chat_sessions SET thread_id=? WHERE id=?').run(thread, session.id)
        if (persist && provider === 'codex' && !priorThread)
          this.store.sql.prepare('INSERT OR IGNORE INTO native_session_tool_catalogs(conversation,provider,thread,version) VALUES(?,?,?,?)')
            .run(session.conversation, provider, thread, catalogVersion)
        return app
      }).catch(error => {
        this.staging.delete(connection)
        if (this.connections.get(session.id) === connection) this.connections.delete(session.id)
        app.close()
        if (persist && !this.closed) this.store.append(command('provider.reconnect',target),'provider.intervention',eventErrorFields(error))
        throw error
      })
    if(stage){stage.connection=connection;this.staging.add(connection)}
    else this.connections.set(session.id, connection)
    return connection
  }

  async reconnect(target:Target) {
    const app = await this.connect(this.session(target))
    await this.reconcileSessionMessages(this.session(target), app)
    this.store.append(command('provider.reconnect',target),'provider.reconnected',{})
    return {connected:true}
  }

  allowHistory(request:Command) {return allowHistory(this,request)}

  /** Appends a timeline item; a tool output longer than the event's head is kept whole (up to 1 MB) in chat_outputs. */
  recordItem(session: ChatSession, request: Pick<Command, 'operationId' | 'target'>, item: ChatItem, output?: string) {
    const before = item.kind === 'tool' && item.state !== 'running' ? this.replaced.get(item.itemId) : undefined
    if (item.kind === 'tool' && before !== undefined) { this.replaced.delete(item.itemId); item = { ...item, before } }
    if (output !== undefined) {
      const bytes = Buffer.from(output), cut = bytes.length > maxOutput
      this.store.sql.prepare('INSERT OR REPLACE INTO chat_outputs(item_id,session_id,output,cut) VALUES(?,?,?,?)')
        .run(item.itemId, session.id, cut ? bytes.subarray(0, maxOutput).toString() : output, Number(cut))
    }
    this.store.append(request, 'chat.item', {...item,provider:session.provider??'claude'})
  }

  /** The turn of the call that launched a subagent: its items and tasks arrive without one, also after that turn ended. */
  private launchTurn(sessionId: string, itemId: string): string | undefined {
    const known = this.launches.get(sessionId + ':' + itemId)
    if (known) return known
    const row = this.store.sql.prepare(`SELECT json_extract(target,'$.turnId') AS turn FROM events WHERE kind='chat.item'
      AND json_extract(target,'$.sessionId')=? AND json_extract(payload,'$.itemId')=? ORDER BY sequence DESC LIMIT 1`).get(sessionId, itemId)
    return typeof row?.turn === 'string' ? row.turn : undefined
  }

  protected onEvent(session: ChatSession, app: ChatProvider, event: ProviderEvent) {
    const parent = event.kind === 'item' ? event.item.parentId : event.kind === 'task' ? event.task.toolUseId : undefined
    const turnId = event.turnId ?? (parent ? this.launchTurn(session.id, parent) : undefined)
    const target = { ...this.target(session), ...(turnId ? { turnId } : {}) }
    const req = command('provider.event', target)
    if (event.kind === 'item') {
      this.recordItem(session, req, event.item, event.output)
      if (turnId && event.item.kind === 'tool' && ['Agent', 'Task'].includes(event.item.name)) this.launches.set(session.id + ':' + event.item.itemId, turnId)
    }
    if (event.kind === 'task') {
      this.store.append(req, 'chat.task', { ...event.task, provider: session.provider ?? 'claude', nativeThreadId: event.threadId })
      if (event.task.state !== 'running') this.requests.expire({ sessionId: session.id }, p => p.agentId === event.task.taskId)
    }
    if (event.kind === 'started') {
      if(this.update)this.update.started=true
      this.store.append(req, 'turn.started', { at: event.at, ...(event.initiator ? { initiator: event.initiator } : {}) })
    }
    if (event.kind === 'completed') {
      if (turnId && this.store.sql.prepare(`SELECT 1 FROM events WHERE kind='turn.completed' AND json_extract(target,'$.sessionId')=?
        AND json_extract(target,'$.turnId')=? LIMIT 1`).get(session.id, turnId)) return
      const final = event.status === 'completed' && session.role === 'additional' && turnId
        ? finalAssignmentText(this, session, turnId) : undefined
      // The main agent's cards end with the turn; a subagent still running keeps its own until it ends.
      const running = new Set(this.runningTasks(session.id).map(row => String(JSON.parse(String(row.payload)).taskId)))
      this.requests.expire({ sessionId: session.id }, p => typeof p.agentId !== 'string' || !running.has(p.agentId))
      const { status, at, durationMs, usage, contextWindow, resetsAt, lastAssistantUuid, text } = event
      const record = () => {
        const event=this.store.append(req, 'turn.completed', { status, at, durationMs, usage, contextWindow, resetsAt, lastAssistantUuid, text })
        advanceNativeCursor(this.store,session,event.sequence)
        return event
      }
      if (final) deliverAssignment(this, session, final, record)
      else record()
      // A completed turn sends the next queued message; an interrupted or failed one holds the queue.
      if (status === 'completed') void this.drain(this.target(session)).catch(() => {})
      else pause(this.store, command('queue.pause', this.target(session)))
    }
    if (event.kind === 'completed' && session.role === 'independent') void this.deliveries.flush(true, session.id)
    if (event.kind === 'compacted') this.store.append(req, 'thread.compacted', {})
    if (event.kind === 'tool') {
      const id = event.requestId
      const owner=session.role==='branch' && session.parent ? {...target,sessionId:session.parent} : target
      // Claude streams native tool items. The other protocols deliver the file invocation and wait for our result.
      const mediatedWrite = (session.provider ?? 'claude')!=='claude' && event.tool==='mirai_file' && event.args.operation==='write'
      const item = mediatedWrite ? {kind:'tool' as const,itemId:JSON.stringify([session.id,turnId,event.callId]),
        name:event.tool,input:event.args,at:Date.now()} : undefined
      if(item)this.recordItem(session,req,{...item,state:'running'})
      const call=item ? {...event,callId:item.itemId} : event
      const result=session.parent ? this.serial(owner,()=>this.tool(session,call),'tool') : this.tool(session,call)
      const finish=(output:string,success:boolean)=>{
        try {
          if(item)this.recordItem(session,req,{...item,state:success?'completed':'failed',output})
        } finally { app.toolResult(id,output,success) }
      }
      void result.then(output=>finish(output,true),error=>finish((error as Error).message,false)).catch(()=>{})
    }
  }

  protected async tool(session: ChatSession, event: Extract<ProviderEvent, { kind: 'tool' }>): Promise<string> {
    if(this.update)throw appError('operationInProgress')
    const origin=this.session(this.target(session))
    const args = event.args ?? {}
    if (event.tool==='mirai_list_sessions') return JSON.stringify(listSessions(this, this.target(origin), args))
    if (event.tool==='mirai_terminal')
      return JSON.stringify(await mentionedTerminal(this,origin,event.turnId,args,()=>this.liveAccess(this.target(origin))))
    if (event.tool==='mirai_session_status') return JSON.stringify(mentionedSessionStatus(this,origin,event.turnId,args))
    if (event.tool==='mirai_send_message') return JSON.stringify(await sendSessionMessage(this, this.target(origin), args, event.callId))
    if (event.tool==='mirai_set_access') return JSON.stringify(await changeDelegatedAccess(this, origin, event))
    if (event.tool==='mirai_file') return sessionFile(this,origin,args,event.callId)
    if (origin.role==='branch') throw appError('toolUnavailableInThisBranch')
    if (origin.parent && ['cancelled','declined'].includes(assignment(this.store,origin.delegation!)?.state ?? '')) throw appError('assignmentClosed')
    if (origin.parent && event.tool==='mirai_ask' && assignment(this.store,origin.delegation!)?.state==='completed') throw appError('assignmentCompleted')
    if (origin.parent && event.tool==='mirai_ask' && event.callId) {
      recordQuestion(this.store,command('assignment.ask',this.target(origin)),event.callId,[{id:'answer',question:textField(args.question,'Pergunta')}])
      return 'Pergunta registrada. Encerre o turno e aguarde a resposta.'
    }
    if (origin.role==='independent' && event.tool==='mirai_questions') return JSON.stringify(questionsFor(this,origin))
    if (origin.role==='independent' && event.tool==='mirai_forward' && event.callId)
      return JSON.stringify(await forwardGuidance(this,command('assignment.forward',this.target(origin),args,event.callId)))
    if (origin.role==='independent' && event.tool==='mirai_worktrees') return JSON.stringify(readyTrees(this,origin.workspace))
    if (origin.role === 'independent' && event.tool === 'mirai_history') return previousMessages(this,origin)
    if (origin.parent && event.tool === 'mirai_result') {
      if (Object.keys(args).some(k => k !== 'result')) throw appError('invalidResultDestination')
      deliverAssignment(this, origin, textField(args.result, 'Resultado'))
      return 'Resultado registrado para a sessão de origem.'
    }
    if (origin.role !== 'independent' || event.tool !== 'mirai_delegate' || !event.callId ||
        Object.keys(args).some(key => !['title','instruction','intent','worktreeIds','accessMode'].includes(key))) throw appError('invalidDelegationTarget')
    const prompt = humanTurnPrompt(this.store, origin, event.turnId)
    const request = command('assignment.start',this.target(origin),delegatedAccess(args, prompt?.text),event.callId)
    const {target} = await startAssignment(this,request)
    return JSON.stringify({ sessionId: target.sessionId, delegationId: target.delegationId })
  }

  access(request:Command) {
    // Completion and file tools share the session lock with cancellation. Starting a turn takes its own lock.
    if(request.action==='assignment.end') return this.serial(request.target,()=>decideAccess(this,request),'tool')
    return decideAccess(this,request)
  }

  send(request: Command): Promise<Data> {
    if (request.target.workspaceId && archived(this.store,request.target.workspaceId)) return Promise.reject(appError('activityArchived'))
    if (request.action==='chat.send' && String(request.payload.text).trim()==='/resume') return Promise.reject(appError('chooseTheSessionToResumeInMirai'))
    if (request.action === 'chat.send' && ['/clear','/new'].includes(String(request.payload.text).trim())) {
      return this.serial(request.target,async () => {
        const result=archiveConversation(this,request)
        const active=this.store.sql.prepare('SELECT conversation FROM chat_sessions WHERE id=?').get(result.target.sessionId!)
        if (active?.conversation !== result.target.conversationId) return result
        const current=this.session(result.target)
        if (current.thread_id) return result
        // The old process ends like a lost one: its subagents end unfinished and its cards expire.
        await this.disconnectSession(current.id)
        await this.connect(current)
        void this.deliveries.flush(false,current.id)
        return result
      })
    }
    return this.serial(request.target, () => this.sendNow(request))
  }

  /** Sends at once when the session is idle; while a turn runs, or others wait in the queue, the message joins the queue. */
  private async sendNow(sent: Command): Promise<Data> {
    const session = this.session(sent.target)
    const { displayLocale, ...payload } = sent.payload
    sent = { ...sent, payload }
    if (displayLocale !== undefined) {
      session.display_locale = resolveLocale(displayLocale)
      this.store.sql.prepare('UPDATE chat_sessions SET display_locale=? WHERE id=?').run(session.display_locale, session.id)
    }
    if(session.delegation && assignment(this.store,session.delegation)?.state==='completed') {
      // Older versions accepted results with an unanswered question. Preserve the answer without restarting a completed job.
      if(sent.action!=='chat.answer')throw appError('assignmentCompleted')
      return this.store.once(sent,()=>{
        const q=pendingQuestion(this.store,session.conversation)
        if(!q || sent.payload.requestId!==q.requestId)throw appError('questionAlreadyClosed')
        const text=textField(sent.payload.text,'Resposta')
        this.store.append(sent,'chat.message',{role:'user',text,at:Date.now()})
        recordAnswer(this.store,sent,q.requestId)
        return {accepted:true}
      })
    }
    // Images go to disk and to Claude; the operation log and the events keep only their names.
    const images = readImages(sent.payload.images), request = withoutImages(sent, images)
    const text = images.length ? String(request.payload.text ?? '') : textField(request.payload.text, 'Mensagem'), composed = request.payload.composed === true
    const previous=this.store.receipt(request)
    if(previous)return previous
    const app = await this.connect(session)
    session.thread_id=this.session(sent.target).thread_id
    requiresMediatedTools(this,session)
    const question = pendingQuestion(this.store,session.conversation)
    const waiting = app.running || queued(this.store, request.target).some(item => !item.paused)
    let sequence=0
    let fresh = false
    const intent = this.store.once(request, () => {
      if (request.action==='chat.answer' && (!question || request.payload.requestId!==question.requestId)) {
        const state=lastRequest(this.store,String(request.payload.requestId ?? ''))?.payload.state
        throw appError(state!==undefined && state!=='pending' ? 'thisRequestWasAlreadyAnswered' : 'questionClosedBeforeSending')
      }
      fresh = true
      // A slash command starts with a command name (possibly plugin:name).
      // An absolute path such as /var/log/app.log is ordinary prompt text.
      const slashCommand = /^\s*\/[\p{L}\p{N}_:-]+(?=\s|$)/u.test(text)
      if (request.action === 'chat.send' && !composed && text.trim() && !slashCommand && /^Sessão \d+$/.test(session.title)) {
        const words = text.trim().split(/\s+/u)
        const first = words.slice(0, 8).map(word=>readResourceMention(word)?.label ?? word).join(' ')
        const title = Array.from(first).slice(0, 64).join('') + (words.length > 8 || first.length > 64 ? '…' : '')
        const updated = this.store.sql.prepare('UPDATE chat_sessions SET title_suggestion=? WHERE id=? AND title_suggestion IS NULL AND title=?')
          .run(title, session.id, session.title)
        if (updated.changes) this.store.append(request, 'session.titleSuggested', { title })
      }
      const attachments = saveImages(this.store, session.id, images)
      if (waiting) return enqueue(this.store, request, text, composed, attachments)
      sequence=this.store.append(request, 'chat.message', { role: 'user', text, at: Date.now(), ...(attachments.length ? { attachments } : {}) }).sequence
      return { accepted: true }
    })
    if (!fresh) return intent
    if (waiting) {
      if (question && question.requestId !== undefined) resolveQuestion(this.store,request,question.requestId)
      if (!app.running) void this.drain(request.target).catch(() => {})
      return intent
    }
    // The lock is free once the turn is written, so a message sent before Claude answers joins the queue.
    this.trackSend(app.send(session.thread_id ?? this.session(request.target).thread_id!, { text, images: images.map(({ mediaType, data }) => ({ mediaType, data })) }, { composed }).then(() => {
      advanceNativeCursor(this.store,session,sequence)
      if (question && question.requestId !== undefined) resolveQuestion(this.store,request,question.requestId)
    }, error => {this.store.append(request, 'chat.failed', eventErrorFields(error))}))
    return intent
  }

  acceptSessionMessage(request: Command, selected: ChatSession) {
    const recipient = this.target(selected)
    return this.serial(recipient, async () => {
      this.session(request.target)
      const previous = this.store.receipt(request)
      if (previous) return previous
      const unavailable = () => appError('sessionDestinationUnavailable')
      let current: ChatSession
      try {
        current = this.session(recipient)
        if (!this.canReceiveMessage(current) || current.provider !== selected.provider ||
            (selected.thread_id !== null && current.thread_id !== selected.thread_id)) throw unavailable()
        const thread = current.thread_id
        await this.connect(current, { strictResume: !!thread }).catch(() => { throw unavailable() })
        const opened = this.session(recipient)
        if (!this.canReceiveMessage(opened) || opened.provider !== current.provider || !opened.thread_id ||
            opened.thread_id !== (thread ?? current.thread_id)) throw unavailable()
        return this.enqueueSessionMessage(request, recipient, {
          origin: request.target, provider: opened.provider ?? 'claude', thread: opened.thread_id,
        })
      } catch (error) {
        if (error instanceof ApplicationError && ['invalidConversationTarget','sessionEnded'].includes(error.issue.code)) throw unavailable()
        throw error
      }
    })
  }

  enqueueSessionMessage(request: Command, recipient: Target, route?: MessageRoute) {
    if (this.update) throw appError('operationInProgress')
    const origin = this.session(request.target)
    if (recipient.environmentId !== request.target.environmentId || recipient.workspaceId !== origin.workspace)
      throw appError('sessionCommunicationActivityOnly')
    let fresh = false
    const result = this.store.once(request, () => {
      const destination = this.session(recipient)
      const title = activitySessionTitles(this.store, origin.workspace, resolveLocale(destination.display_locale)).get(sessionKey(request.target)) ?? origin.title
      fresh = true
      return { ...enqueue(this.store, { ...request, target: recipient }, textField(request.payload.text, 'Mensagem'), true, [],
        { sessionId: origin.id, title, route }), sessionId: destination.id }
    })
    if (fresh) void this.drain(recipient).catch(() => {})
    return result
  }

  /** Records the prompt in the same transaction that removes it from the queue. */
  private recordQueued(session: ChatSession, item: Queued, steer = false) {
    const request = command('chat.send', this.target(session), {}, item.operation)
    return this.store.append(request, 'chat.message', { role: item.sender ? 'session' : 'user', text: item.text, at: Date.now(),
      ...(item.sender && { sender: item.sender }), ...(item.route && { route: item.route }),
      ...(item.attachments.length ? { attachments: item.attachments } : {}), ...(steer ? { steer: true } : {}) })
  }

  private deliver(session: ChatSession, app: ChatProvider, item: Queued, sequence: number, steer = false) {
    const request = command('chat.send', this.target(session), {}, item.operation)
    const content: Content = { text: item.text, images: loadImages(this.store, item.attachments),
      ...(item.sender && { sessionMessage: { operation: item.operation, sender: item.sender } }) }
    const thread = session.thread_id ?? this.session(request.target).thread_id!
    this.trackSend(Promise.resolve().then(() => item.sender && app.sendReviewed
      ? app.sendReviewed(thread, providerMessageText(content))
      : app.send(thread, content, { composed: item.composed, ...(steer ? { priority: 'now' as const } : {}) }))
      .then(turnId => {
        advanceNativeCursor(this.store, session, sequence)
        if (item.sender) this.recordMessageDelivery(request, 'delivered', turnId)
      }, async error => {
        if (!this.store.sql.isOpen) return
        if (!item.sender) { this.store.append(request, 'chat.failed', eventErrorFields(error)); return }
        const turnId = await confirmInHistory(app, thread, content)
        this.recordMessageDelivery(request, turnId ? 'delivered' : 'uncertain', turnId)
      }))
  }

  private recordMessageDelivery(request: Command, state: 'delivered' | 'uncertain' | 'unavailable', turnId?: string) {
    if (!this.store.sql.isOpen) return
    const previous = this.store.sql.prepare(`SELECT json_extract(payload,'$.state') AS state FROM events
      WHERE operation_id=? AND kind='chat.messageDelivery' ORDER BY sequence DESC LIMIT 1`).get(request.operationId)?.state
    if (previous === state || previous === 'delivered') return
    this.store.append(request, 'chat.messageDelivery', { state, ...(turnId && { turnId }),
      ...(state !== 'delivered' && eventErrorFields(appError(state === 'uncertain' ? 'sessionMessageUncertain' : 'sessionDestinationUnavailable'))) })
  }

  private async reconcileSessionMessages(session: ChatSession, app: ChatProvider) {
    if (!session.thread_id) return
    const messages = this.store.sql.prepare(`SELECT m.operation_id,m.payload FROM events m
      WHERE m.kind='chat.message' AND json_extract(m.payload,'$.role')='session'
      AND json_extract(m.target,'$.sessionId')=? AND json_extract(m.target,'$.conversationId')=?
      AND json_extract(m.payload,'$.route.thread')=? AND json_extract(m.payload,'$.route.provider')=?
      AND NOT EXISTS (SELECT 1 FROM events d WHERE d.operation_id=m.operation_id AND kind='chat.messageDelivery' AND json_extract(d.payload,'$.state')='delivered')`)
      .all(session.id, session.conversation, session.thread_id, session.provider ?? 'claude')
    for (const row of messages) {
      const { text, sender } = JSON.parse(String(row.payload))
      if (typeof text !== 'string' || !isRecord(sender) || typeof sender.sessionId !== 'string' || typeof sender.title !== 'string') continue
      const operation = String(row.operation_id)
      const turnId = await confirmInHistory(app, session.thread_id, { text,
        sessionMessage: { operation, sender: { sessionId: sender.sessionId, title: sender.title } } })
      this.recordMessageDelivery(command('session.message', this.target(session), {}, operation), turnId ? 'delivered' : 'uncertain', turnId)
    }
  }

  private currentMessageRoute(session: ChatSession, route: MessageRoute | undefined) {
    if (!route) return true
    if (!isTarget(route.origin) || route.origin.workspaceId !== session.workspace ||
        route.provider !== (session.provider ?? 'claude') || route.thread !== session.thread_id || !this.canReceiveMessage(session)) return false
    try { this.session(route.origin); return true }
    catch (error) { if (error instanceof ApplicationError) return false; throw error }
  }

  /** Sends the first queued message when no turn runs and the queue is not paused. */
  private drain(target: Target) {
    if(this.update){
      this.update.drains.set(target.sessionId!,target)
      return Promise.resolve()
    }
    return this.serial(target, async () => {
      while (true) {
        const waiting = queued(this.store, target)[0]
        if (!waiting || waiting.paused) return
        const session = this.session(target, true)
        const valid = (entry: Queued) => this.currentMessageRoute(this.session(target, true), entry.route)
        const app = valid(waiting) ? await this.connect(session, { strictResume: !!waiting.route }).catch(error => {
          if (!waiting.route || error instanceof ApplicationError && error.issue.code==='agentUnavailableDetail') throw error
          return undefined
        }) : undefined
        if (app?.running) return
        const delivery = this.store.transaction(() => {
          if (queued(this.store, target)[0]?.id !== waiting.id) return undefined
          const item = next(this.store, command('queue.next', target))
          if (!item) return undefined
          if (app && valid(item)) return { item, sequence: this.recordQueued(session, item).sequence }
          this.recordMessageDelivery(command('session.message', target, {}, item.operation), 'unavailable')
          return undefined
        })
        if (delivery && app) { this.deliver(session, app, delivery.item, delivery.sequence); return }
      }
    })
  }

  /** `chat.queue.remove`, `chat.queue.edit`, `chat.queue.resume` and `chat.queue.sendNow` ("Enviar agora": into the running turn, or as a new one). */
  queue(request: Command): Promise<Data> | Data {
    this.session(request.target)
    if (request.action === 'chat.queue.remove') return remove(this.store, request)
    if (request.action === 'chat.queue.edit') return edit(this.store, request)
    if (request.action === 'chat.queue.resume') {
      const result = resume(this.store, request)
      void this.drain(request.target).catch(() => {})
      return result
    }
    return this.serial(request.target, async () => {
      const session = this.session(request.target)
      const previous=this.store.receipt(request)
      if(previous)return previous
      const app = await this.connect(session)
      let item: Queued | undefined, steer = false, sequence = 0
      const result = this.store.once(request, () => {
        steer = app.running
        if(steer&&app.supportsSteering===false)throw appError('immediateSendUnavailableWhileRunning',providerNames[session.provider??'claude'])
        item = next(this.store, request, String(request.payload.id))
        if (!item) throw appError('thisMessageIsNoLongerQueued')
        sequence = this.recordQueued(session, item, steer).sequence
        return { sent: true }
      })
      if (item) this.deliver(session, app, item, sequence, steer)
      return result
    })
  }

  models(request:Command){return sessionCatalog(this,request)}

  configure(request:Command){
    return this.serial(request.target,async()=>{
      const existing=this.store.receipt(request)
      if(existing)return existing
      const session=this.session(request.target)
      if(archived(this.store,session.workspace))throw appError('activityArchived')
      const provider=session.provider??'claude'
      const choice=configuration(request.action==='chat.setEffort'?
        {provider,model:session.model??'default',effort:request.payload.effort}:request.payload)
      const switching=provider!==choice.provider
      if(switching&&this.store.sql.prepare(`SELECT 1 FROM events WHERE json_extract(target,'$.conversationId')=?
        AND kind IN ('chat.message','turn.started') LIMIT 1`).get(session.conversation))throw appError('useAHandoffAfterTheFirstSend')
      const model=await validateConfiguration(this,session,choice)
      this.session(request.target)
      const connection=this.connections.get(session.id)
      const app=await connection
      if(switching){
        await this.disconnectSession(session.id)
      }else if(app){
        while(app.running&&!this.closed&&this.connections.get(session.id)===connection)await delay(25)
        this.session(request.target)
        if(this.closed||this.connections.get(session.id)!==connection)throw appError('agentDisconnected',providerNames[provider])
        try{
          if(choice.model!==(session.model??'default'))await app.setModel(choice.model)
          if(choice.effort||session.effort){
            if(!app.setEffort)throw appError('invalidEffort')
            await app.setEffort(choice.effort)
          }
        }catch(error){
          // Reconnect from the last confirmed tuple if a provider changed only part of it.
          await this.disconnectSession(session.id)
          throw error
        }
      }
      return this.store.once(request,()=>{
        if(switching){
          this.store.sql.prepare('UPDATE chat_sessions SET provider=?,thread_id=NULL WHERE id=?').run(choice.provider,session.id)
          this.store.append(request,'session.provider',{provider:choice.provider})
        }
        this.store.sql.prepare('UPDATE chat_sessions SET model=?,effort=? WHERE id=?').run(choice.model,choice.effort??null,session.id)
        this.store.append(request,'chat.model',{...choice,modelLabel:model?.displayName})
        return choice
      })
    })
  }

  /** The `/` commands the session's Claude Code offers, plus Mirai's "/clear" and "/new" (both archive the conversation). */
  async commands(request: Command) {
    const session=this.session(request.target)
    const own = session.role==='independent' ? ['clear','new'].map(name=>({name,description:'Reiniciar contexto desta sessão',argumentHint:''})) : []
    own.push({name:'resume',description:'Retomar uma sessão desta atividade',argumentHint:''})
    // Typing the local /resume command, including its initial slash, must not start a provider.
    const app = request.payload.connect===false ? await this.connections.get(session.id) : await this.connect(session)
    if(!app)return {commands:own,localOnly:true}
    const offered = (await app.commands()).filter(c => !['new','clear','resume'].includes(c.name))
      .map(({ name, description, argumentHint }) => ({ name, description, argumentHint }))
    return { commands: [...own, ...offered] }
  }

  /** The next turn uses the chosen model, and so does the session after reopening. */
  async setModel(request: Command) {
    const session = this.session(request.target), model = textField(request.payload.model, 'Modelo')
    const app = await this.connect(session)
    await app.setModel(model)
    return this.store.once(request, () => {
      this.store.sql.prepare('UPDATE chat_sessions SET model=?,effort=NULL WHERE id=?').run(model, session.id)
      this.store.append(request, 'chat.model', { model })
      return { model }
    })
  }

  private accessMode(id: string): AccessMode {
    return sessionAccessMode(this.store.sql.prepare('SELECT accessMode FROM chat_sessions WHERE id=?').get(id)?.accessMode, 'read-only')
  }

  /**
   * `session.setAccessMode {accessMode}`: kept for the session, applied by its live Claude from the next tool call on
   * (also inside the running turn), and told to Claude with the next message.
   */
  async setAccessMode(request: Command, humanSequence?: number) {
    const session = this.session(request.target), accessMode = accessModes.find(mode => mode === request.payload.accessMode)
    if (!accessMode) throw appError('invalidAccessMode')
    if (archived(this.store, session.workspace)) throw appError('activityArchived')
    const changed:ChatSession[]=[]
    this.store.once(request, () => {
      if (session.role==='branch' && session.parent && accessModes.indexOf(accessMode) > accessModes.indexOf(this.accessMode(session.parent)))
        throw appError('limitedByTheOriginatingSessionSAccessMode')
      if (session.delegation) {
        if (humanSequence !== undefined && humanSequence <= (session.access_sequence ?? 0)) return { accessMode: session.accessMode }
        const choice = this.store.append({...request,target:this.target(session)}, 'session.accessMode', { accessMode })
        this.store.sql.prepare("UPDATE chat_sessions SET access_source='explicit',access_sequence=? WHERE id=?")
          .run(humanSequence ?? choice.sequence, session.id)
        reconcileAssignmentAccess(this,{...session,accessMode})
      }
      if(accessMode!==session.accessMode || session.delegation)changed.push(session)
      const inherited=this.store.sql.prepare(`SELECT * FROM chat_sessions WHERE parent=? AND delegation IS NOT NULL
        AND access_source='inherited' AND accessMode<>?`).all(session.id,accessMode) as unknown as ChatSession[]
      changed.push(...inherited)
      const forks=this.store.sql.prepare("SELECT * FROM chat_sessions WHERE parent=? AND role='branch'")
      for (const owner of [...changed]) {
        const branches = forks.all(owner.id) as unknown as ChatSession[]
        changed.push(...branches.filter(branch=>accessModes.indexOf(branch.accessMode)>accessModes.indexOf(accessMode)))
      }
      for (const s of changed) {
        this.store.sql.prepare('UPDATE chat_sessions SET accessMode=? WHERE id=?').run(accessMode, s.id)
        if (s.id !== session.id || !session.delegation)
          this.store.append({...request,target:this.target(s)}, 'session.accessMode', { accessMode })
        if (s.delegation && s.id !== session.id) assignmentEvent(this,{...s,accessMode})
      }
      return { accessMode }
    })
    await Promise.all(changed.map(s=>this.refreshAccess(s)))
    const current = this.session(request.target, true)
    if (current.delegation && changed.length) await sendAssignmentInstruction(this,current)
    return { accessMode:current.accessMode, effectiveAccessMode:effectiveAccessMode(this,current) }
  }

  private liveAccess(target: Target): ProviderAccess {
    const revision=this.accessRevisions.get(target.sessionId!) ?? 0
    try {
      const current=this.session(target)
      return { mode:effectiveAccessMode(this,current), mediated:requiresMediatedTools(this,current), revision }
    } catch {
      return { mode:'read-only', mediated:true, revision }
    }
  }

  async refreshAccess(session: ChatSession) {
    this.accessRevisions.set(session.id,(this.accessRevisions.get(session.id) ?? 0)+1)
    this.requests.expire({sessionId:session.id},p=>p.kind==='approval')
    const app=await this.connections.get(session.id)?.catch(()=>undefined)
    if(!app)return
    const {mode,mediated}=this.liveAccess(this.target(session))
    app.setAccess(mode, mediated, `Mirai: modo de acesso agora é ${modeLabels[mode]}`)
  }

  /** `chat.rewind` and `chat.fork`, holding the session while Claude reopens. */
  rewind(request: Command) { return this.serial(request.target, () => request.action === 'chat.fork' ? fork(this, request) : rewind(this, request)) }

  /** `chat.respond`: the person's answer to an approval or question card. */
  respond(request: Command) {
    this.session(request.target)
    return this.requests.respond(request)
  }

  /** Interrupts the running turn without ending the session. */
  async stop(request: Command) {
    const session = this.session(request.target)
    let fresh = false
    const result = this.store.once(request, () => { fresh = true; return { stopped: true } })
    const app = fresh ? await this.connections.get(session.id)?.catch(() => undefined) : undefined
    if (app?.running) await app.interrupt()
    if (fresh) { this.requests.expire({ sessionId: session.id }); this.endTasks(session.id) }
    return result
  }

  /** Closes the session's Claude process; the returned promise settles once it is closed. */
  disconnectSession(id:string) {
    const connection=this.connections.get(id)
    this.connections.delete(id)
    this.requests.expire({ sessionId: id })
    this.endTurns(id,'interrupted')
    return connection?.then(app=>app.close(),()=>{})
  }

  disconnectWorkspace(workspace: string) {
    for (const row of this.store.sql.prepare('SELECT id FROM chat_sessions WHERE workspace=?').all(workspace)) {
      this.disconnectSession(String(row.id))
    }
  }

  close() { this.closed = true; for (const connection of [...this.connections.values(),...this.staging]) void connection.then(app => app.close(), () => {}) }
}

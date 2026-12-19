import { sessionFile, readyTrees, draftsInstructions, activityTurnInstructions } from './files'
import { ApplicationError, appError, eventErrorFields, isRecord, isTarget, resolveLocale, type Locale } from "@mirai/contracts"
import {initHandoffs,cancelHandoff,confirmHandoff,reconcileHandoff,previewHandoff,prepareHandoff,type ContextMessage} from './handoff'
import {isProviderName,providerNames} from '@mirai/contracts'
import { createHash, randomUUID } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'
import { accessModes, command, decodeSkillMentions, sessionAccessMode, sessionKey, sessionNameOptions, type TitleOffer, type AccessMode, type Command, type Data,
  type EffortLevel, type SessionCommandCatalog, type SessionCommandContext, type Target } from '@mirai/contracts'
import { accessUnchanged, providerCommandName, providerMessageText, ProviderRejected,
  type ChatProvider, type Content, type OpenOptions, type ProviderAccess, type ProviderEvent, type ProviderId, type ProviderRegistry } from '../providers/provider'
import { providerRegistry } from '../providers/registry'
import { codexComposerActions, codexComposerReads } from '../providers/codexComposer'
import type { ChatItem } from '../providers/translate'
import { edit, enqueue, initQueue, next, pause, queued, recordRouteDecision, remove, resume, type MessageRoute, type Queued } from './queue'
import { Requests, type Ask } from './requests'
import { sessionExecute } from './execute'
import { clearGrants, initGrants } from './permissions'
import { initAttachments, loadImages, readImages, saveImages, withoutImages } from './attachments'
import { changeSession } from './lifecycle'
import { checkDirectoryScope, listSessions } from './directory'
import { mentionedSessionStatus, mentionedTerminal, listTerminals, sessionHistory } from './mentionedResources'
import { confirmInHistory, sendSessionMessage } from './message'
import { activitySessionTitles, expirePendingTitleOffer, publishTitleOffer } from './titles'
import { sessionTools, sessionToolInstructions, sessionNamingInstructions } from './toolCatalog'
import type { Store } from '../storage/database'

import { advanceNativeCursor } from './nativeConversations'
import { allowHistory, initRestore, previousMessages } from './restore'

import { initMemory } from '../lifecycle/memory'
import { archived, initArchive } from '../lifecycle/archive'
import { closeSessionCatalog, configuration, initialSessionConfiguration, sessionCatalog, validateInitialAvailability, validateConfiguration, validateDelegation } from './catalog'

export interface ChatSession {
  display_locale?: Locale
  provider?:ProviderId
  accessMode:AccessMode
  next_access_mode?: AccessMode | null
  title_suggestion?:string|null
  title_is_default?:number
  id: string; workspace: string; conversation: string; cwd: string; title: string
  thread_id: string | null; model?: string | null; effort?: EffortLevel | null; ended_at: number | null
}
const fieldCodes = {
  Terminal:'invalidTerminal', Item:'invalidItem', Atividade:'invalidActivity', Pergunta:'invalidQuestion', Resultado:'invalidResult', Resposta:'invalidAnswer', Mensagem:'invalidMessage', Modelo:'invalidModel', Nome:'invalidName', Turno:'invalidTurn', Título:'invalidTitle', Instrução:'invalidInstruction', Operação:'invalidOperation', Arquivo:'invalidFile', Caminho:'invalidPath', Referência:'invalidReference', Projeto:'invalidProject'
} as const
export function textField(value: unknown, label: keyof typeof fieldCodes): string {
  if (typeof value !== 'string' || !value.trim()) throw appError(fieldCodes[label])
  return value
}

/** Bytes of a tool output kept in chat_outputs. */
const maxOutput = 1 << 20
const catalogVersion = 9
const modeInstructions: Record<AccessMode,string> = {
  'ask-for-approval': 'This turn uses Ask for approval. Reading and searching local files is allowed. Mirai asks before edits, commands, network access or external tool calls that still require approval.',
  'full-access': 'This turn uses Full access. Use native tools to edit files and run commands beyond the activity when the task calls for it. Mirai does not require tool approval in this mode.',
}

interface Staging { receive:(event:ProviderEvent)=>void; promoted:boolean; connection?:Promise<ChatProvider> }

export class Chats {
  readonly requests: Requests
  private locks = new Map<string, Promise<unknown>>()
  private sending=0
  private update?:{started:boolean;drains:Map<string,Target>}
  private closed = false
  private preparing=new Set<string>()
  private connections = new Map<string, Promise<ChatProvider>>()
  private commandConnections = new WeakMap<ChatProvider,string>()
  private closing = new Map<string,Promise<void>>()
  private messageApprovals = new Map<string, AbortController>()
  private staging = new Set<Promise<ChatProvider>>()
  private accessRevisions = new Map<string, number>()
  /** What a mirai_file write replaced, by call, until its settled item is recorded with it (up to 1 MB). */
  readonly replaced = new Map<string, string>()
  /** The turn each subagent call ran in, by session and call. */
  private launches = new Map<string, string>()
  private titleCandidates = new Map<string, TitleOffer>()
  private cancelledNaming = new Set<string>()
  constructor(readonly store: Store, private providers:ProviderRegistry=providerRegistry()) {
    if (store.sql.prepare('PRAGMA table_info(chat_outputs)').all().some(column => column.name === 'session_id' && column.pk === 0)) store.sql.exec('DROP TABLE chat_outputs')
    store.sql.exec(`CREATE TABLE IF NOT EXISTS chat_sessions (
      id TEXT PRIMARY KEY, workspace TEXT NOT NULL, conversation TEXT NOT NULL UNIQUE, cwd TEXT NOT NULL,
      title TEXT NOT NULL, thread_id TEXT,
      accessMode TEXT NOT NULL, next_access_mode TEXT
    );
    CREATE TABLE IF NOT EXISTS chat_outputs (session_id TEXT NOT NULL REFERENCES chat_sessions(id), item_id TEXT NOT NULL, output TEXT NOT NULL,
      cut INTEGER NOT NULL, PRIMARY KEY(session_id,item_id))`)
    if (!store.sql.prepare('PRAGMA table_info(chat_sessions)').all().some(column => column.name === 'model')) store.sql.exec('ALTER TABLE chat_sessions ADD COLUMN model TEXT')
    if (!store.sql.prepare("SELECT 1 FROM pragma_table_info('chat_sessions') WHERE name='effort'").get()) store.sql.exec('ALTER TABLE chat_sessions ADD COLUMN effort TEXT')
    if (!store.sql.prepare("SELECT 1 FROM pragma_table_info('chat_sessions') WHERE name='display_locale'").get())
      store.sql.exec("ALTER TABLE chat_sessions ADD COLUMN display_locale TEXT NOT NULL DEFAULT 'en'")
    store.sql.exec('CREATE INDEX IF NOT EXISTS chat_sessions_workspace ON chat_sessions(workspace)')
    if (!store.sql.prepare("SELECT 1 FROM pragma_table_info('chat_sessions') WHERE name='title_suggestion'").get())
      store.sql.exec('ALTER TABLE chat_sessions ADD COLUMN title_suggestion TEXT')
    initMemory(store)
    initArchive(store)
    initRestore(store)
    if (!store.sql.prepare("SELECT 1 FROM pragma_table_info('chat_sessions') WHERE name='title_is_default'").get())
      store.sql.exec('ALTER TABLE chat_sessions ADD COLUMN title_is_default INTEGER NOT NULL DEFAULT 0')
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
    this.endTurns()
    // Cards left pending waited on a Claude process that ended with the service.
    initGrants(store)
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
    if (sessionId) this.titleCandidates.delete(sessionId)
    else this.titleCandidates.clear()
    if(sessionId)this.cancelledNaming.delete(sessionId)
    else this.cancelledNaming.clear()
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
      conversationId: session.conversation }
  }

  session(target: Target, includeEnded=false): ChatSession {
    const row = this.store.sql.prepare('SELECT * FROM chat_sessions WHERE id=?').get(target.sessionId ?? '') as unknown as ChatSession | undefined
    if (!row || target.environmentId !== this.store.environmentId || row.workspace !== target.workspaceId ||
      row.conversation !== target.conversationId) throw appError('invalidConversationTarget')
    if (!includeEnded && row.ended_at!==null) throw appError('sessionEnded')
    return row
  }

  canReceiveMessage(session: ChatSession) {
    return session.ended_at === null && !!this.providers[session.provider ?? 'claude']
  }

  createSession(request:Command) {
    return this.store.once(request,()=>{
      const workspace=textField(request.target.workspaceId,'Atividade')
      if(request.payload.worktreeId!==undefined || request.payload.projectId!==undefined || request.target.worktreeId || request.target.projectId)
        throw appError('newIndependentSessionsStartAtTheActivityRoot')
      return this.insertSession(request,workspace,this.activityRoot(workspace),
        request.payload.title === undefined ? undefined : textField(request.payload.title,'Título').trim())
    })
  }

  /** Called inside the transaction that creates the session or its activity. */
  insertSession(request:Command,workspace:string,cwd:string,title?:string) {
    const count=this.store.sql.prepare("SELECT COUNT(*) AS n FROM chat_sessions WHERE workspace=?").get(workspace)!
    const defaultTitleNumber = title === undefined ? Number(count.n)+1 : undefined
    return this.create(request,cwd,title??'Sessão '+defaultTitleNumber,workspace,defaultTitleNumber)
  }

  private activityRoot(workspace:string) {
    const row=this.store.sql.prepare('SELECT path FROM workspaces WHERE id=? AND ready=1').get(workspace)
    if(typeof row?.path!=='string' || archived(this.store,workspace))throw appError('activityUnavailable')
    return row.path
  }

  private createFromSession(origin:ChatSession,args:Data) {
    checkDirectoryScope(args,['title','operationId'])
    const title=args.title===undefined ? undefined : textField(args.title,'Título').trim()
    const operationId=textField(args.operationId,'Operação')
    if(operationId.length>256)throw appError('invalidOperation')
    const originTarget=this.target(origin)
    const key=createHash('sha256').update(JSON.stringify([originTarget,operationId])).digest('hex')
    const request=command('session.createFromSession',originTarget,title===undefined ? {} : {title},'session-create-'+key)
    return this.store.once(request,()=>this.insertSession({...request,payload:{accessMode:this.liveAccess(originTarget).mode,
      provider:origin.provider,displayLocale:origin.display_locale}},origin.workspace,this.activityRoot(origin.workspace),title))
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

  private create(request: Command, cwd: string, title: string, workspace: string, defaultTitleNumber?:number) {
    const accessMode = sessionAccessMode(request.payload.accessMode, 'full-access')
    const {provider,model,effort}=initialSessionConfiguration(request.payload)
    const session: ChatSession = {accessMode,provider,id:randomUUID(),workspace,conversation:randomUUID(),
      title,cwd,thread_id:null,ended_at:null,model,effort}
    const titleIsDefault = defaultTitleNumber !== undefined
    this.store.sql.prepare('INSERT INTO chat_sessions(id,workspace,conversation,cwd,title,accessMode,provider,display_locale,model,effort,title_is_default,title_suggestion) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)')
      .run(session.id,workspace,session.conversation,cwd,title,accessMode,provider,resolveLocale(request.payload.displayLocale),model??null,effort??null,Number(titleIsDefault),titleIsDefault?null:'')
    const target=this.target(session)
    this.store.append({...request,target},'session.opened',{title,titleIsDefault,...titleIsDefault&&{defaultTitleNumber},cwd,accessMode,provider,...model&&{model},...effort&&{effort}})
    return {target}
  }

  handoff(req:Command){
    return this.serial(req.target,async()=>{
      if(req.action==='handoff.cancel')return cancelHandoff(this,req)
      if(req.action==='handoff.check')return reconcileHandoff(this,req)
      const session=await this.settleHandoffAccess(req.target)
      this.preparing.add(session.id)
      try{return await confirmHandoff(this,req)}finally{this.preparing.delete(session.id)}
    })
  }
  private async settleHandoffAccess(target:Target){
    const session=this.session(target)
    if (!(await this.connections.get(session.id))?.running) await this.applyPendingMode(session)
    return session
  }

  prepareHandoff(req:Command){
    return this.serial(req.target,async()=>{
      await this.settleHandoffAccess(req.target)
      return prepareHandoff(this,req)
    })
  }

  async preview(req:Command){
    await this.serial(req.target,()=>this.settleHandoffAccess(req.target))
    return previewHandoff(this,req)
  }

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
    },{mode:'ask-for-approval',mediated:true,ask:async()=>({decision:'deny'})})
    let timer:ReturnType<typeof setTimeout>|undefined
    try{
      const run=async()=>{
        const thread=await app.open(undefined,[],'Resuma somente os registros fornecidos. Indique objetivo, decisões, arquivos, resultados e pendências. Preserve incertezas.',{summary:true,model:session.model??undefined})
        await app.send(thread,{text:JSON.stringify(entries.map(({role,text})=>({role,text})))})
      }
      const deadline=new Promise<never>((_,reject)=>{timer=setTimeout(()=>reject(appError('summaryTimedOut')),45000)})
      const [,text]=await Promise.race([Promise.all([run(),result]),deadline])
      return text
    }finally{clearTimeout(timer);await app.close()}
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

  async requireInstalled(session:Pick<ChatSession,'provider'|'cwd'>){
    const provider=session.provider??'claude'
    const factory=this.providers[provider]
    if(!factory)throw appError('providerUnavailable',provider)
    if(this.providers.checkInstallation)await this.providers.checkInstallation(provider,session.cwd)
    return factory
  }

  async stageDestination(session:ChatSession, receive:Staging['receive']){
    const startsThread = !session.thread_id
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
        void source?.then(agent=>agent.close()).catch(()=>{})
        if(startsThread&&session.provider==='codex'&&session.thread_id)
          this.store.sql.prepare('INSERT OR IGNORE INTO native_session_tool_catalogs(conversation,provider,thread,version) VALUES(?,?,?,?)')
            .run(session.conversation,session.provider,session.thread_id,catalogVersion)
      },
      discard:()=>{
        if(this.staging.delete(connection))app.close()
      },
    }
  }

  /** The session's agent process, opened on first use. Options can reopen it at an earlier point. */
  async connect(session: ChatSession, options: OpenOptions = {}, persist=true, stage?:Staging): Promise<ChatProvider> {
    await this.closing.get(session.id)
    this.session(this.target(session))
    if (archived(this.store,session.workspace)) return Promise.reject(appError('activityArchived'))
    if(persist && this.preparing.has(session.id))throw appError('agentSwitchInProgress')
    const factory=await this.requireInstalled(session)
    const latest = this.session(this.target(session))
    if (persist && this.preparing.has(session.id)) throw appError('agentSwitchInProgress')
    if (persist && latest.provider !== session.provider) {
      return this.connect(latest,options)
    }
    if (persist) Object.assign(session,latest)
    const current = this.connections.get(session.id)
    if (current&&!stage) return current
    const fileInstructions = draftsInstructions(this, session)
    const target = this.target(session)
    const active=()=>stage?stage.promoted:
      (persist || this.store.sql.prepare('SELECT provider FROM chat_sessions WHERE id=?').get(session.id)?.provider===session.provider)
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
    const app=factory(session.cwd,receive,{mode:session.accessMode,mediated:false,
      current:()=>this.liveAccess(target),
      ask:(turnId,ask)=>!active()?Promise.resolve({decision:'deny'}):this.requests.authorize({...this.target(session),...(turnId ? {turnId} : {})},ask)})
    this.commandConnections.set(app,randomUUID())
    const hasPrevious = this.store.sql.prepare('SELECT 1 FROM previous_conversations WHERE session_id=? LIMIT 1').get(session.id)
    const historyInstructions=hasPrevious ? 'Only use mirai_history to consult earlier conversations after explicit permission.' : ''
    const priorThread = session.thread_id
    const legacyCatalog = provider === 'codex' && !!priorThread && !this.store.sql.prepare(`SELECT 1 FROM native_session_tool_catalogs
      WHERE conversation=? AND provider=? AND thread=? AND version>=?`).get(session.conversation, provider, priorThread, catalogVersion)
    const namingInstructions = session.title_is_default === 1 && session.title_suggestion === null ? sessionNamingInstructions : ''
    const connection = app.open(priorThread??undefined, sessionTools(!!hasPrevious),
      `${modeInstructions[session.accessMode]} ${historyInstructions} ${fileInstructions} ${sessionToolInstructions} ${namingInstructions}`.trim(),
      { model:session.model==='default'?undefined:session.model??undefined,effort:session.effort??undefined, legacyCatalog, ...provider==='claude'&&priorThread?{
        strictResume:!!this.store.sql.prepare('SELECT 1 FROM native_conversations WHERE conversation=? AND provider=? AND last_sequence>0')
          .get(session.conversation,provider),
      }:{}, ...options })
      .then(async thread => {
        if (this.closed || (stage ? !this.staging.has(connection) : this.connections.get(session.id)!==connection)) throw appError('connectionClosed')
        if (options.strictResume && priorThread && thread!==priorThread)
          throw appError('nativeConversationUnverified')
        opened = true
        session.thread_id = thread
        if(persist)this.store.sql.prepare('UPDATE chat_sessions SET thread_id=? WHERE id=?').run(thread, session.id)
        if (persist && provider === 'codex' && !priorThread)
          this.store.sql.prepare('INSERT OR IGNORE INTO native_session_tool_catalogs(conversation,provider,thread,version) VALUES(?,?,?,?)')
            .run(session.conversation, provider, thread, catalogVersion)
        return app
      }).catch(async error => {
        this.staging.delete(connection)
        if (this.connections.get(session.id) === connection) this.connections.delete(session.id)
        await app.close()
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
    if(event.kind==='commandsChanged')this.store.append(req,'chat.commands.changed',{context:this.commandContext(session,app)})
    if(event.kind==='codexComposerChanged')this.store.append(req,'chat.codexComposer.changed',{
      context:this.commandContext(session,app),panel:event.panel,login:event.login,
    })
    if (event.kind === 'item') {
      this.recordItem(session, req, event.item, event.output)
      if (turnId && event.item.kind === 'tool' && ['Agent', 'Task'].includes(event.item.name)) this.launches.set(session.id + ':' + event.item.itemId, turnId)
    }
    if (event.kind === 'task') {
      this.store.append(req, 'chat.task', { ...event.task, provider: session.provider ?? 'claude', nativeThreadId: event.threadId })
      if (event.task.state !== 'running') this.requests.expire({ sessionId: session.id }, p => p.agentId === event.task.taskId)
    }
    if (event.kind === 'started') {
      this.cancelledNaming.delete(session.id)
      if(this.update)this.update.started=true
      this.store.append(req, 'turn.started', { at: event.at, ...(event.initiator ? { initiator: event.initiator } : {}) })
    }
    if (event.kind === 'completed') {
      if (turnId && this.store.sql.prepare(`SELECT 1 FROM events WHERE kind='turn.completed' AND json_extract(target,'$.sessionId')=?
        AND json_extract(target,'$.turnId')=? LIMIT 1`).get(session.id, turnId)) return
      // The main agent's cards end with the turn; a subagent still running keeps its own until it ends.
      const running = new Set(this.runningTasks(session.id).map(row => String(JSON.parse(String(row.payload)).taskId)))
      this.requests.expire({ sessionId: session.id }, p => !p.queuedMessage && (typeof p.agentId !== 'string' || !running.has(p.agentId)))
      const { status, at, durationMs, usage, contextWindow, resetsAt, lastAssistantUuid, text } = event
      const candidate = this.titleCandidates.get(session.id)
      const completed=this.store.transaction(()=>{
        const completion=this.store.append(req,'turn.completed',{status,at,durationMs,usage,contextWindow,resetsAt,lastAssistantUuid,text})
        if (status==='completed' && !this.cancelledNaming.has(session.id) && candidate && candidate.turnId===turnId &&
          candidate.conversationId===session.conversation && !archived(this.store,session.workspace))
          publishTitleOffer(this.store,session,req,candidate,queued(this.store,target).some(item=>!item.sender))
        return completion
      })
      if(candidate?.turnId===turnId)this.titleCandidates.delete(session.id)
      this.cancelledNaming.delete(session.id)
      advanceNativeCursor(this.store,session,completed.sequence)
      // A completed turn sends the next queued message; an interrupted or failed one holds the queue.
      if (status === 'completed') void this.drain(this.target(session)).catch(() => {})
      else pause(this.store, command('queue.pause', this.target(session)))
    }
    if (event.kind === 'compacted') this.store.append(req, 'thread.compacted', {})
    if (event.kind === 'tool') {
      const id = event.requestId
      // Claude streams native tool items. The other protocols deliver the file invocation and wait for our result.
      const mediatedWrite = (session.provider ?? 'claude')!=='claude' && event.tool==='mirai_file' && event.args.operation==='write'
      const item = mediatedWrite ? {kind:'tool' as const,itemId:JSON.stringify([session.id,turnId,event.callId]),
        name:event.tool,input:event.args,at:Date.now()} : undefined
      if(item)this.recordItem(session,req,{...item,state:'running'})
      const call=item ? {...event,callId:item.itemId} : event
      const result=this.tool(session,call)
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
    if (event.tool==='mirai_suggest_session_names') return this.proposeTitle(origin,event)
    if (event.tool==='mirai_create_session') return JSON.stringify(this.createFromSession(origin,args))
    if (event.tool==='mirai_list_sessions') return JSON.stringify(listSessions(this, this.target(origin), args))
    if (event.tool==='mirai_list_terminals') return JSON.stringify(listTerminals(this,origin,args))
    if (event.tool==='mirai_terminal')
      return JSON.stringify(await mentionedTerminal(this,origin,event.turnId,args))
    if (event.tool==='mirai_session_history') return JSON.stringify(sessionHistory(this,origin,event.turnId,args))
    if (event.tool==='mirai_session_status') return JSON.stringify(mentionedSessionStatus(this,origin,event.turnId,args))
    if (event.tool==='mirai_send_message') return JSON.stringify(await sendSessionMessage(this, this.target(origin), args, event.callId))
    if (event.tool==='mirai_file') return sessionFile(this,origin,args,event.callId,event.turnId)
    if (event.tool==='mirai_exec') return sessionExecute(this,origin,event.turnId,args)
    if (event.tool==='mirai_worktrees') return JSON.stringify(readyTrees(this,origin.workspace))
    if (event.tool==='mirai_history') return previousMessages(this,origin)
    throw appError('unknownCommand',event.tool)
  }

  private proposeTitle(session:ChatSession,event:Extract<ProviderEvent,{kind:'tool'}>) {
    const turnId = event.turnId
    if (session.title_is_default !== 1 || session.title_suggestion !== null || archived(this.store,session.workspace))
      throw appError('theTitleSuggestionIsAlreadyClosed')
    if (!turnId || this.cancelledNaming.has(session.id) || event.threadId !== session.thread_id || !this.connections.has(session.id) ||
      !this.store.sql.prepare(`SELECT 1 FROM events WHERE kind='turn.started' AND json_extract(target,'$.sessionId')=?
        AND json_extract(target,'$.conversationId')=? AND json_extract(target,'$.turnId')=?
        AND NOT EXISTS (SELECT 1 FROM events finish WHERE finish.kind='turn.completed'
          AND json_extract(finish.target,'$.sessionId')=? AND json_extract(finish.target,'$.conversationId')=?
          AND json_extract(finish.target,'$.turnId')=?)`).get(session.id,session.conversation,turnId,session.id,session.conversation,turnId))
      throw appError('titleProposalOutsideTurn')
    const names = sessionNameOptions(event.args.names)
    if (!names || Object.keys(event.args).some(key=>key!=='names')) throw appError('invalidTitleProposal')
    const candidate = this.titleCandidates.get(session.id)
    if (candidate?.turnId === turnId && candidate.conversationId === session.conversation) {
      if (JSON.stringify(candidate.names) !== JSON.stringify(names)) throw appError('invalidTitleProposal')
    } else this.titleCandidates.set(session.id,{id:randomUUID(),turnId,conversationId:session.conversation,names})
    return JSON.stringify({accepted:true})
  }

  send(request: Command): Promise<Data> {
    if (request.target.workspaceId && archived(this.store,request.target.workspaceId)) return Promise.reject(appError('activityArchived'))
    return this.serial(request.target, () => this.sendNow(request))
  }

  private commandContext(session:ChatSession,app?:ChatProvider):SessionCommandContext {
    return {provider:session.provider??'claude',threadId:session.thread_id,
      connectionId:app?this.commandConnections.get(app)??null:null}
  }

  private async commandRoute(app:ChatProvider,text:string) {
    const name=providerCommandName(text.trimStart())
    if(!name)return 'text'
    const commands = app.runCommand ? await app.commands().catch(() => []) : []
    if(commands.some(command=>command.name===name))return 'native'
    return 'text'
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
    // Images go to disk and to Claude; the operation log and the events keep only their names.
    const images = readImages(sent.payload.images), request = withoutImages(sent, images)
    const text = images.length ? String(request.payload.text ?? '') : textField(request.payload.text, 'Mensagem'), composed = request.payload.composed === true
    const previous=this.store.receipt(request)
    if(previous)return previous
    await validateInitialAvailability(this,session)
    let app = await this.connect(session)
    session.thread_id=this.session(sent.target).thread_id
    const waiting = app.running || queued(this.store, request.target).some(item => !item.paused)
    if (!waiting) app = await this.applyPendingMode(session) ?? app
    if(app.validateCodexPrompt)await app.validateCodexPrompt(text)
    const route=await this.commandRoute(app,text)
    let sequence=0
    let fresh = false
    const intent = this.store.once(request, () => {
      fresh = true
      const attachments = saveImages(this.store, session.id, images)
      expirePendingTitleOffer(this.store,session,request)
      if (waiting) return enqueue(this.store, request, text, composed, attachments)
      sequence=this.store.append(request, 'chat.message', { role: 'user', text, at: Date.now(), ...(attachments.length ? { attachments } : {}) }).sequence
      return { accepted: true }
    })
    if (!fresh) return intent
    if (waiting) {
      if (!app.running) void this.drain(request.target).catch(() => {})
      return intent
    }
    // The lock is free once the turn is written, so a message sent before Claude answers joins the queue.
    const thread=session.thread_id??this.session(request.target).thread_id!
    const content:Content={text:session.provider==='codex'?text:decodeSkillMentions(text).text,
      images:images.map(({mediaType,data})=>({mediaType,data})),turnInstructions:activityTurnInstructions(this,this.session(request.target),text)}
    const delivery=route==='native'?app.runCommand!(thread,content):app.send(thread,content,{composed})
    this.trackSend(delivery.then(() => {
      advanceNativeCursor(this.store,session,sequence)
    }, error => {this.store.append(request, 'chat.failed', eventErrorFields(error))}))
    return intent
  }

  acceptSessionMessage(request: Command, selected: ChatSession) {
    const originMode = this.session(request.target).accessMode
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
          origin: request.target, originMode, provider: opened.provider ?? 'claude', thread: opened.thread_id,
        })
      } catch (error) {
        if (error instanceof ApplicationError && ['invalidConversationTarget','sessionEnded'].includes(error.issue.code)) throw unavailable()
        throw error
      }
    })
  }

  private enqueueSessionMessage(request: Command, recipient: Target, route: MessageRoute) {
    if (this.update) throw appError('operationInProgress')
    const origin = this.session(request.target)
    if (recipient.environmentId !== request.target.environmentId || recipient.workspaceId !== origin.workspace)
      throw appError('sessionCommunicationActivityOnly')
    let fresh = false
    const result = this.store.once(request, () => {
      const destination = this.session(recipient)
      const title = activitySessionTitles(this.store, origin.workspace, resolveLocale(destination.display_locale)).get(sessionKey(request.target)) ?? origin.title
      fresh = true
      this.store.append(request,'chat.outgoing',{destination:destination.id,title:destination.title})
      return { ...enqueue(this.store, { ...request, target: recipient }, textField(request.payload.text, 'Mensagem'), true, [],
        { sessionId: origin.id, title, route }), sessionId: destination.id }
    })
    if (fresh) void this.drain(recipient).catch(() => {})
    return result
  }

  /** Records the prompt in the same transaction that removes it from the queue. */
  private recordQueued(session: ChatSession, item: Queued, steer = false) {
    const request = command('chat.send', this.target(session), {}, item.operation)
    if(!item.sender)expirePendingTitleOffer(this.store,session,request)
    return this.store.append(request, 'chat.message', { role: item.sender ? 'session' : 'user', text: item.text, at: Date.now(),
      ...(item.sender && { sender: item.sender }), ...(item.route && { route: item.route }),
      ...(item.attachments.length ? { attachments: item.attachments } : {}), ...(steer ? { steer: true } : {}) })
  }

  private deliver(session: ChatSession, app: ChatProvider, item: Queued, sequence: number, steer = false) {
    const request = command('chat.send', this.target(session), {}, item.operation)
    const content: Content = { text: session.provider==='codex'?item.text:decodeSkillMentions(item.text).text, images: loadImages(this.store, item.attachments),
      ...(item.sender && { sessionMessage: { operation: item.operation, sender: item.sender } }) }
    const thread = session.thread_id ?? this.session(request.target).thread_id!
    this.trackSend(Promise.resolve().then(async()=>{
      if(!steer)content.turnInstructions=[activityTurnInstructions(this,this.session(request.target),item.text),
        item.sender&&'This turn is an incoming message from another Mirai session. If it asks for a response or the result of work, reply using mirai_send_message to the sender identified in miraiSessionMessage, without asking for another human request. A regular chat answer here does not deliver the reply. Respect any approval required by the service. If this message is a result of work you requested for the user, report that result to the user in the chat. Do not reply to a mere acknowledgment or create message loops.'
      ].filter(Boolean).join('\n\n')
      if(item.sender&&app.sendReviewed)return app.sendReviewed(thread,providerMessageText(content),content.turnInstructions)
      const route=item.sender?'text':await this.commandRoute(app,content.text)
      if(route==='native'){
        if(steer)throw appError('turnInProgress')
        return app.runCommand!(thread,content)
      }
      return app.send(thread,content,{composed:item.composed,...steer&&{priority:'now'}})
    })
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

  private recordMessageDelivery(request: Command, state: 'delivered' | 'uncertain' | 'unavailable' | 'denied', turnId?: string) {
    if (!this.store.sql.isOpen) return
    const previous = this.store.sql.prepare(`SELECT json_extract(payload,'$.state') AS state FROM events
      WHERE operation_id=? AND kind='chat.messageDelivery' ORDER BY sequence DESC LIMIT 1`).get(request.operationId)?.state
    if (previous === state || previous === 'delivered') return
    this.store.append(request, 'chat.messageDelivery', { state, ...(turnId && { turnId }),
      ...(state !== 'delivered' && eventErrorFields(appError(state === 'uncertain' ? 'sessionMessageUncertain' : state==='denied' ? 'sessionMessageDenied' : 'sessionDestinationUnavailable'))) })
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

  /** The card lives in the sender session. Waiting on it must leave both session queues unlocked. */
  private requestMessageApproval(session: ChatSession, entry: Queued, route: MessageRoute) {
    if (this.messageApprovals.has(entry.id)) return
    const controller = new AbortController()
    const recipient = this.target(session)
    this.messageApprovals.set(entry.id, controller)
    const title = activitySessionTitles(this.store,session.workspace,resolveLocale(session.display_locale))
      .get(sessionKey(recipient)) ?? session.title
    void this.requests.authorize(route.origin,{
      kind:'approval',tool:'mirai_send_message',queuedMessage:entry.id,signal:controller.signal,
      input:{destination:title,sessionId:session.id,text:entry.text},
    },true).then(answer=>{
      if (controller.signal.aborted || !this.store.sql.isOpen) return
      recordRouteDecision(this.store,entry.id,answer.decision==='allow'||answer.decision==='allowSession')
    }).finally(()=>{
      if (this.messageApprovals.get(entry.id)!==controller) return
      this.messageApprovals.delete(entry.id)
      if (!this.closed) void this.drain(recipient).catch(()=>{})
    }).catch(()=>{})
  }

  private cancelMessageApproval(id: string) {
    this.messageApprovals.get(id)?.abort()
    this.messageApprovals.delete(id)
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
        let app = valid(waiting) ? await this.connect(session, { strictResume: !!waiting.route }).catch(error => {
          if (!waiting.route || error instanceof ApplicationError && error.issue.code==='agentUnavailableDetail') throw error
          return undefined
        }) : undefined
        if (app?.running) return
        const route = waiting.route
        if (app && route?.approved === undefined && route?.originMode === 'ask-for-approval' &&
            (session.next_access_mode ?? session.accessMode) === 'full-access') {
          this.requestMessageApproval(session,waiting,route)
          return
        }
        this.cancelMessageApproval(waiting.id)
        if (app && route?.approved !== false) app = await this.applyPendingMode(session) ?? app
        const delivery = this.store.transaction(() => {
          if (queued(this.store, target)[0]?.id !== waiting.id) return undefined
          const item = next(this.store, command('queue.next', target))
          if (!item) return undefined
          if (app && item.route?.approved !== false && valid(item)) return { item, sequence: this.recordQueued(session, item).sequence }
          this.recordMessageDelivery(command('session.message', target, {}, item.operation), item.route?.approved===false ? 'denied' : 'unavailable')
          return undefined
        })
        if (delivery && app) { this.deliver(session, app, delivery.item, delivery.sequence); return }
      }
    })
  }

  /** `chat.queue.remove`, `chat.queue.edit`, `chat.queue.resume` and `chat.queue.sendNow` ("Enviar agora": into the running turn, or as a new one). */
  queue(request: Command): Promise<Data> | Data {
    this.session(request.target)
    if (request.action === 'chat.queue.remove') {
      const result=remove(this.store,request)
      this.cancelMessageApproval(String(request.payload.id))
      void this.drain(request.target).catch(()=>{})
      return result
    }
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
      let app = await this.connect(session)
      const candidate=queued(this.store,request.target).find(item=>item.id===request.payload.id)
      if (!app.running && candidate && !candidate.sender)
        app = await this.applyPendingMode(session) ?? app
      if(candidate&&!candidate.sender){
        const route=await this.commandRoute(app,candidate.text)
        if(route==='native'&&app.running)throw appError('turnInProgress')
      }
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

  connectedProvider(sessionId:string){return this.connections.get(sessionId)}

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
      const model=await validateConfiguration(this,session,choice,request.payload.catalogRevision)
      this.session(request.target)
      const connection=this.connections.get(session.id)
      const app=await connection
      if(request.payload.useAgentDefault===true&&choice.effort===undefined&&(switching||!app)){
        await validateDelegation(this,session,choice)
        this.session(request.target)
      }
      const resetToDefault=choice.model==='default'&&session.model&&session.model!=='default'&&!this.store.sql.prepare("SELECT 1 FROM events WHERE json_extract(target,'$.conversationId')=? AND kind IN ('chat.message','turn.started') LIMIT 1").get(session.conversation)
      if(switching||resetToDefault){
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
        if(resetToDefault&&!switching)this.store.sql.prepare('UPDATE chat_sessions SET thread_id=NULL WHERE id=?').run(session.id)
        this.store.sql.prepare('UPDATE chat_sessions SET model=?,effort=? WHERE id=?').run(choice.model,choice.effort??null,session.id)
        this.store.append(request,'chat.model',{...choice,modelLabel:model?.displayName})
        return choice
      })
    })
  }

  async commands(request: Command):Promise<SessionCommandCatalog> {
    const session=this.session(request.target)
    const app = request.payload.connect===false ? await this.connections.get(session.id) : await this.connect(session)
    if(!app)return {commands:[],status:'loading',context:this.commandContext(session)}
    const connection=this.connections.get(session.id)
    const thread=this.session(request.target).thread_id
    if(request.payload.refresh===true)await app.refreshCommands?.()
    const native=app.runCommand?await app.commands():[]
    const bound=connection&&await connection===app
    const current=this.session(request.target)
    if(!bound||this.connections.get(session.id)!==connection||
      current.provider!==session.provider||current.thread_id!==thread||current.accessMode!==session.accessMode||
      (session.thread_id!==null&&session.thread_id!==thread))
      throw appError('agentNativeCommandContextChanged')
    const offered=[...new Map(native.map(({name,description,argumentHint})=>[name,{name,description,argumentHint}])).values()]
    return {commands:offered,status:offered.length?'ready':'empty',context:this.commandContext(current,app)}
  }

  async codexComposer(request: Command):Promise<Data> {
    const {action,connectionId}=request.payload
    if(typeof action!=='string'||!codexComposerActions.has(action))throw appError('codexComposerUnavailable')
    const read=codexComposerReads.has(action)
    const execute=async()=>{
      const session=this.session(request.target)
      if(session.provider!=='codex')throw appError('codexComposerUnavailable')
      const app=await this.connect(session)
      const connection=this.connections.get(session.id)
      const current=this.session(request.target)
      const context=this.commandContext(current,app)
      const valid=()=>{
        const latest=this.session(request.target)
        return this.connections.get(session.id)===connection&&latest.provider==='codex'&&latest.accessMode===current.accessMode&&latest.thread_id===context.threadId
      }
      if(!app.codexComposer||!context.threadId||!connection||await connection!==app||!valid()||!read&&connectionId!==context.connectionId)
        throw appError('agentNativeCommandContextChanged')
      const result=await app.codexComposer(action,request.payload)
      if(!valid())throw appError('agentNativeCommandContextChanged')
      return {...result,context}
    }
    return read?execute():this.serial(request.target,execute)
  }

  /** The next turn uses the chosen model, and so does the session after reopening. */
  async setModel(request: Command) {
    return this.serial(request.target,async ()=>{
      const session = this.session(request.target), model = textField(request.payload.model, 'Modelo')
      const app = await this.connect(session)
      await app.setModel(model)
      return this.store.once(request, () => {
        this.store.sql.prepare('UPDATE chat_sessions SET model=?,effort=NULL WHERE id=?').run(model, session.id)
        this.store.append(request, 'chat.model', { model })
        return { model }
      })
    })
  }

  setAccessMode(request: Command) {
    return this.serial(request.target, async () => {
      const session = this.session(request.target)
      const accessMode = accessModes.find(mode => mode === request.payload.accessMode)
      if (!accessMode) throw appError('invalidAccessMode')
      if (archived(this.store,session.workspace)) throw appError('activityArchived')
      const running = (await this.connections.get(session.id))?.running
      let changed = false
      const result = this.store.once(request, () => {
        if (running) {
          const pending = accessMode === session.accessMode ? null : accessMode
          if (pending !== (session.next_access_mode ?? null)) {
            this.store.sql.prepare('UPDATE chat_sessions SET next_access_mode=? WHERE id=?').run(pending, session.id)
            this.store.append(request, 'session.accessModePending', { accessMode: pending })
          }
          return { accessMode: session.accessMode, nextAccessMode: pending }
        }
        changed = this.changeAccessMode(session, accessMode, request)
        return { accessMode }
      })
      if (changed) await this.refreshAccess(session)
      if (!running) void this.drain(request.target).catch(()=>{})
      return result
    })
  }

  private changeAccessMode(session: ChatSession, accessMode: AccessMode, request: Command) {
    const changed = accessMode !== session.accessMode
    if (changed) clearGrants(this.store, session.id)
    if (changed || session.next_access_mode) {
      this.store.sql.prepare('UPDATE chat_sessions SET accessMode=?,next_access_mode=NULL WHERE id=?').run(accessMode,session.id)
      this.store.append(request, 'session.accessMode', { accessMode })
      session.accessMode = accessMode
      session.next_access_mode = null
    }
    return changed
  }

  private async applyPendingMode(session: ChatSession) {
    const pending = session.next_access_mode
    if (!pending) return
    const request = command('session.applyAccessMode', this.target(session))
    const changed = this.store.transaction(() => this.changeAccessMode(session, pending, request))
    if (changed) return this.refreshAccess(session)
  }

  async authorizeTool(session: ChatSession, turnId: string | undefined, ask: Ask) {
    const target = this.target(session)
    const before = this.liveAccess(target)
    const answer = await this.requests.authorize({ ...target, ...(turnId && { turnId }) }, ask)
    if (answer.decision !== 'allow' && answer.decision !== 'allowSession')
      throw appError('sessionToolDenied',ask.tool)
    if (!accessUnchanged(before,this.liveAccess(target))) throw appError('accessChangedDuringApproval')
  }

  private liveAccess(target: Target): ProviderAccess {
    const revision=this.accessRevisions.get(target.sessionId!) ?? 0
    try {
      const current=this.session(target)
      return { mode:current.accessMode, mediated:false, revision }
    } catch {
      return { mode:'ask-for-approval', mediated:true, revision }
    }
  }

  async refreshAccess(session: ChatSession) {
    this.accessRevisions.set(session.id,(this.accessRevisions.get(session.id) ?? 0)+1)
    this.requests.expire({sessionId:session.id},p=>p.kind==='approval')
    const app=await this.connections.get(session.id)?.catch(()=>undefined)
    if(!app)return
    if (app.reopenOnAccessChange) {
      await this.disconnectSession(session.id)
      return this.connect(this.session(this.target(session)),{strictResume:true})
    }
    const {mode,mediated}=this.liveAccess(this.target(session))
    try { await app.setAccess(mode, mediated, modeInstructions[mode]) }
    catch(error) { await this.disconnectSession(session.id); throw error }
  }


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
    if(fresh){this.titleCandidates.delete(session.id);this.cancelledNaming.add(session.id)}
    const app = fresh ? await this.connections.get(session.id)?.catch(() => undefined) : undefined
    if (fresh) { this.requests.expire({ sessionId: session.id }); this.endTasks(session.id) }
    if (app?.running) await app.interrupt()
    return result
  }

  private trackAgentExit(id:string,closing:Promise<void>) {
    const clear=()=>{if (this.closing.get(id)===closing) this.closing.delete(id)}
    this.closing.set(id,closing)
    void closing.then(clear,clear)
    return closing
  }

  /** Closes the chat transport and reports when its process has exited. */
  disconnectSession(id:string) {
    const connection=this.connections.get(id)
    this.connections.delete(id)
    this.requests.expire({ sessionId: id })
    this.endTurns(id,'interrupted')
    if (!connection) return this.closing.get(id)
    return this.trackAgentExit(id,connection.then(app=>app.close(),()=>{}))
  }

  disconnectWorkspace(workspace: string) {
    for (const row of this.store.sql.prepare('SELECT id FROM chat_sessions WHERE workspace=?').all(workspace)) {
      this.disconnectSession(String(row.id))
    }
  }

  close() {
    this.closed = true
    for (const id of this.messageApprovals.keys()) this.cancelMessageApproval(id)
    for (const connection of [...this.connections.values(), ...this.staging]) void connection.then(app => app.close(), () => {})
    return closeSessionCatalog(this)
  }
}

import { deliverPrepared, messageText, prepareMessage, type PreparedMessage } from './commandRoute'
import { sessionFile, readyTrees, activityTurnInstructions } from './files'
import { ApplicationError, appError, eventErrorFields, isRecord, isTarget, resolveLocale, type Locale } from "@mirai/contracts"
import {initHandoffs,handoffStatus,cancelHandoff,confirmHandoff,reconcileHandoff,prepareHandoff,type ContextMessage} from './handoff'
import {providerNames} from '@mirai/contracts'
import { createHash, randomUUID } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'
import { accessModes, command, sessionAccessMode, sessionKey, sessionNameOptions, type TitleOffer, type AccessMode, type Command, type Data,
  type EffortLevel, type Target } from '@mirai/contracts'
import { accessUnchanged, providerMessageText, ProviderRejected,
  type ChatProvider, type Content, type OpenOptions, type ProviderAccess, type ProviderEvent, type ProviderFactory, type ProviderId, type ProviderRegistry } from '../providers/provider'
import { providerRegistry } from '../providers/registry'
import { SessionComposer } from './composer'
import type { ChatItem } from '../providers/translate'
import { checkQueueVersion, queueStatus, edit, enqueue, initQueue, next, pause, queued, recordRouteDecision, remove, resume, type MessageRoute, type Queued } from './queue'
import { Requests, type Ask } from './requests'
import { sessionExecute } from './execute'
import { clearGrants, initGrants } from './permissions'
import { initAttachments, loadImages, readImages, saveImageMessage, withoutImages } from './attachments'
import { changeSession, conversationBlockers, sessionName } from './lifecycle'
import { checkDirectoryScope, listSessions } from './directory'
import { mentionedSessionStatus, mentionedTerminal, listTerminals, sessionHistory } from './mentionedResources'
import { confirmInHistory, sendSessionMessage } from './message'
import { activitySessionTitles, expirePendingTitleOffer, publishTitleOffer } from './titles'
import { SessionConnections, modeInstructions } from './connections'
import type { Store } from '../storage/database'

import { hasConversationUse } from './sessionStatus'
import { advanceNativeCursor } from './nativeConversations'
import { allowHistory, historyStatus, initRestore, previousMessages } from './restore'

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
export class Chats {
  readonly requests: Requests
  private locks = new Map<string, Promise<unknown>>()
  private sending=0
  private update?:{started:boolean;drains:Map<string,Target>}
  private preparing=new Set<string>()
  private readonly connections: SessionConnections
  readonly composer: SessionComposer
  private messageApprovals = new Map<string, AbortController>()
  private accessRevisions = new Map<string, number>()
  /** What a mirai_file write replaced, by call, until its settled item is recorded with it (up to 1 MB). */
  readonly replaced = new Map<string, string>()
  /** The turn each subagent call ran in, by session and call. */
  private launches = new Map<string, string>()
  private titleCandidates = new Map<string, TitleOffer>()
  private cancelledNaming = new Set<string>()
  constructor(readonly store: Store, private providers:ProviderRegistry=providerRegistry()) {
    this.connections = new SessionConnections(this, {
      preparing: id => this.preparing.has(id),
      access: target => this.liveAccess(target),
      receive: (session,app,event) => this.onEvent(session,app,event),
      interrupt: id => this.endTurns(id,'interrupted'),
    })
    this.composer = new SessionComposer(this, providers)
    store.sql.exec(`CREATE TABLE IF NOT EXISTS chat_sessions (
      id TEXT PRIMARY KEY, workspace TEXT NOT NULL, conversation TEXT NOT NULL UNIQUE, cwd TEXT NOT NULL,
      title TEXT NOT NULL, thread_id TEXT,
      accessMode TEXT NOT NULL, next_access_mode TEXT
    , model TEXT, effort TEXT, display_locale TEXT NOT NULL DEFAULT 'en', title_suggestion TEXT, ended_at INTEGER, provider TEXT NOT NULL DEFAULT 'claude', title_is_default INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE IF NOT EXISTS chat_outputs (session_id TEXT NOT NULL REFERENCES chat_sessions(id), item_id TEXT NOT NULL, output TEXT NOT NULL,
      cut INTEGER NOT NULL, PRIMARY KEY(session_id,item_id))`)
    store.sql.exec('CREATE INDEX IF NOT EXISTS chat_sessions_workspace ON chat_sessions(workspace)')
    initMemory(store)
    initArchive(store)
    initRestore(store)
    store.sql.exec(`CREATE TABLE IF NOT EXISTS native_session_tool_catalogs (
      conversation TEXT NOT NULL, provider TEXT NOT NULL, thread TEXT NOT NULL, version INTEGER NOT NULL DEFAULT 1,
      PRIMARY KEY(conversation,provider,thread),
      FOREIGN KEY(conversation,provider) REFERENCES native_conversations(conversation,provider) ON DELETE CASCADE)`)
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
      WHERE kind='chat.item' AND (? IS NULL OR json_extract(target,'$.sessionId')=?) GROUP BY json_extract(target,'$.sessionId'),
        json_extract(target,'$.conversationId'),json_extract(payload,'$.itemId'))
      AND json_extract(payload,'$.state')='running'`).all(scope, scope)
    for (const row of running) this.store.append(command('chat.recover', JSON.parse(String(row.target))), 'chat.item',
      { ...JSON.parse(String(row.payload)), state: toolState })
    const open = sql.prepare(`SELECT target,payload FROM events s WHERE kind='turn.started' AND (? IS NULL OR json_extract(target,'$.sessionId')=?)
      AND NOT EXISTS (SELECT 1 FROM events c WHERE c.kind='turn.completed' AND json_extract(c.target,'$.sessionId')=json_extract(s.target,'$.sessionId')
      AND json_extract(c.target,'$.conversationId') IS json_extract(s.target,'$.conversationId')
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
      WHERE kind='chat.task' AND (? IS NULL OR json_extract(target,'$.sessionId')=?) GROUP BY json_extract(target,'$.sessionId'),
        json_extract(target,'$.conversationId'),json_extract(payload,'$.taskId'))
      AND json_extract(payload,'$.state')='running'`).all(scope, scope)
  }

  /** Subagents still running when their Claude process ended or the person stopped the turn end without a conclusion. */
  private endTasks(sessionId?: string) {
    const now = Date.now()
    for (const row of this.runningTasks(sessionId)) this.store.append(command('chat.recover', JSON.parse(String(row.target))), 'chat.task',
      { ...JSON.parse(String(row.payload)), state: 'unfinished', endedAt: now, at: now })
  }

  output(request: Command) {
    const {environmentId,workspaceId,sessionId,conversationId}=request.target
    const itemId=textField(request.payload.itemId,'Item')
    if(environmentId!==this.store.environmentId||request.payload.inspectOutput===true&&!conversationId)
      throw appError('invalidConversationTarget')
    const row=this.store.sql.prepare(`SELECT o.output,o.cut FROM chat_outputs o JOIN chat_sessions s ON s.id=o.session_id
      WHERE o.item_id=? AND s.id=? AND s.workspace=?`).get(itemId,sessionId??'',workspaceId??'')
    if(!row||typeof row.output!=='string'||(row.cut!==0&&row.cut!==1))throw appError('outputNotFound')
    if(conversationId){
      // A tool ID can be reused after a reset. Never attach a later result to an earlier conversation.
      const event=this.store.sql.prepare(`SELECT json_extract(target,'$.conversationId') AS conversation,
        json_extract(payload,'$.output') AS preview FROM events WHERE json_extract(target,'$.sessionId')=?
        AND kind='chat.item' AND json_extract(payload,'$.itemId')=? ORDER BY sequence DESC LIMIT 1`).get(sessionId??'',itemId)
      if(event?.conversation!==conversationId||typeof event.preview!=='string'||!row.output.startsWith(event.preview))
        throw appError('outputNotFound')
    }
    return {output:row.output,cut:row.cut===1,...request.payload.inspectOutput===true&&{itemId,conversationId}}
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
    if(!held || this.connections.closed)return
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

  // Read after any queued change for the same session, including one whose reply timed out.
  sessionStatus(request:Command) {
    return this.serial(request.target,()=>{
      if(request.action==='session.name')return sessionName(this,request)
      if(request.payload.snippet===true){
        const destination=this.session(request.target,true)
        return {target:this.target(destination),ended:destination.ended_at!==null,archived:archived(this.store,destination.workspace)}
      }
      const {action,operationId}=request.payload
      if((action!=='session.end'&&action!=='session.resume')||typeof operationId!=='string'||!operationId)
        throw appError('invalidOperation')
      const session=this.session(request.target,true)
      const ended=session.ended_at!==null
      const applied=!!this.store.receipt(command(action,request.target,{},operationId))
      const blockers=ended?[]:conversationBlockers(this.store,session).map(reason=>reason.code)
      return {target:this.target(session),ended,applied,blockers,archived:archived(this.store,session.workspace)}
    })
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
    if(req.action==='handoff.status'){
      const status=handoffStatus(this,req)
      // A send may be waiting for a remote turn. A queued prepare or cancellation must settle first.
      if(status.state==='pending')return status
      return this.serial(req.target,()=>handoffStatus(this,req))
    }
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
    if (!(await this.connectedProvider(session.id))?.running) await this.applyPendingMode(session)
    return session
  }

  prepareHandoff(req:Command){
    return this.serial(req.target,async()=>{
      await this.settleHandoffAccess(req.target)
      return prepareHandoff(this,req)
    })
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

  async requireInstalled(session:Pick<ChatSession,'provider'|'cwd'>):Promise<ProviderFactory>{
    const provider=session.provider??'claude'
    const factory=this.providers[provider]
    if(!factory)throw appError('providerUnavailable',provider)
    const program=await this.providers.checkInstallation?.(provider,session.cwd)
    if(!program)return factory
    // Reuse this check for the launch, including WSL path resolution. The next send checks again.
    return (cwd,emit,permissions)=>factory(cwd,emit,permissions,cwd===program.processCwd?async()=>program:undefined)
  }

  stageDestination(session:ChatSession, receive:(event:ProviderEvent)=>void) {
    return this.connections.stageDestination(session,receive)
  }

  connect(session:ChatSession, options:OpenOptions={}, persist=true) {
    return this.connections.connect(session,options,persist)
  }

  private reconnecting=new Map<string,Promise<{connected:true}>>()
  private reconciled=new WeakSet<Promise<ChatProvider>>()

  private reconnectSession(target:Target,provider:unknown) {
    const session=this.session(target)
    if(provider!==undefined&&provider!==(session.provider??'claude'))throw appError('invalidConversationTarget')
    return session
  }

  connectionStatus(target:Target,provider:unknown) {
    const session=this.reconnectSession(target,provider)
    const connection=this.connectedProvider(session.id)
    if(this.reconnecting.has(session.conversation))return {status:'pending'}
    return {status:connection&&this.reconciled.has(connection)?'connected':'disconnected'}
  }

  async reconnect(target:Target,provider?:unknown) {
    const session=this.reconnectSession(target,provider)
    const key=session.conversation
    const active=this.reconnecting.get(key)
    if(active)return active
    const initialProvider=session.provider??'claude'
    const after=this.store.sql.prepare('SELECT max(sequence) AS seq FROM events').get()?.seq??0
    const attempt=this.resumeConnection(target,session,initialProvider)
    this.reconnecting.set(key,attempt)
    try{return await attempt}
    catch(error){
      // Installation and reconciliation can fail outside openThread's intervention handler.
      if(!this.connections.closed&&!archived(this.store,session.workspace)){
        const current=this.store.sql.prepare('SELECT conversation,provider,ended_at FROM chat_sessions WHERE id=?').get(session.id)
        if(current?.conversation===key&&(current.provider??'claude')===initialProvider&&current.ended_at===null&&
          !this.store.sql.prepare(`SELECT 1 FROM events WHERE sequence>? AND kind='provider.intervention'
            AND json_extract(target,'$.conversationId')=?`).get(after,key))
          this.store.append(command('provider.reconnect',target),'provider.intervention',eventErrorFields(error))
      }
      throw error
    }finally{this.reconnecting.delete(key)}
  }

  private async resumeConnection(target:Target,session:ChatSession,provider:string) {
    const app=await this.connect(session)
    const connection=this.connectedProvider(session.id)
    if(!connection||await connection!==app)throw appError('connectionClosed')
    this.reconciled.delete(connection)
    await this.reconcileSessionMessages(this.reconnectSession(target,provider),app)
    this.reconnectSession(target,provider)
    if(this.connectedProvider(session.id)!==connection)throw appError('connectionClosed')
    this.store.append(command('provider.reconnect',target),'provider.reconnected',{})
    this.reconciled.add(connection)
    return {connected:true as const}
  }

  historyStatus(request:Command) {return historyStatus(this,request)}
  allowHistory(request:Command) {return allowHistory(this,request)}

  /** Appends a timeline item; a tool output longer than the event's head is kept whole (up to 1 MB) in chat_outputs. */
  recordItem(session: ChatSession, request: Pick<Command, 'operationId' | 'target'>, item: ChatItem, output?: string) {
    const before = item.kind === 'tool' && item.state !== 'running' ? this.replaced.get(item.itemId) : undefined
    if (item.kind === 'tool' && before !== undefined) { this.replaced.delete(item.itemId); item = { ...item, before } }
    if (output !== undefined) {
      const bytes = Buffer.from(output), cut = bytes.length > maxOutput
      // Streaming decode retains a partial code point instead of displaying a replacement character.
      const saved=cut?new TextDecoder('utf-8',{ignoreBOM:true}).decode(bytes.subarray(0,maxOutput),{stream:true}):output
      this.store.sql.prepare('INSERT INTO chat_outputs(item_id,session_id,output,cut) VALUES(?,?,?,?) ON CONFLICT(session_id,item_id) DO UPDATE SET output=excluded.output,cut=excluded.cut')
        .run(item.itemId, session.id, saved, Number(cut))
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
    if(event.kind==='commandsChanged')this.store.append(req,'chat.commands.changed',{context:this.composer.context(session,app)})
    if(event.kind==='codexComposerChanged')this.store.append(req,'chat.codexComposer.changed',{
      context:this.composer.context(session,app),panel:event.panel,login:event.login,serverName:event.serverName,environmentId:event.environmentId,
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
      const issue=status!=='failed'?undefined:event.rejection==='quota'?appError('turnQuotaExhausted').issue:
        event.rejection==='context'?appError('turnContextExceeded').issue:event.issue
      const candidate = this.titleCandidates.get(session.id)
      const completed=this.store.transaction(()=>{
        const completion=this.store.append(req,'turn.completed',{status,at,durationMs,usage,contextWindow,resetsAt,lastAssistantUuid,text,issue})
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
    if (!turnId || this.cancelledNaming.has(session.id) || event.threadId !== session.thread_id || !this.connectedProvider(session.id) ||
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
    const prepared=await prepareMessage(session.provider,app,text,images.length)
    let sequence=0
    let fresh = false
    const intent = saveImageMessage(this.store,request,session.id,images,attachments=>{
      fresh = true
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
    const content:Content={text:prepared.text,
      images:images.map(({mediaType,data})=>({mediaType,data})),turnInstructions:activityTurnInstructions(this,this.session(request.target),text)}
    const delivery=deliverPrepared(app,thread,prepared,content,{composed})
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

  private deliver(session: ChatSession, app: ChatProvider, item: Queued, sequence: number, prepared:PreparedMessage, images:ReturnType<typeof loadImages>, steer = false) {
    const request = command('chat.send', this.target(session), {}, item.operation)
    const content: Content = { text: prepared.text, images,
      ...(item.sender && { sessionMessage: { operation: item.operation, sender: item.sender } }) }
    const thread = session.thread_id ?? this.session(request.target).thread_id!
    this.trackSend(Promise.resolve().then(async()=>{
      if(!steer)content.turnInstructions=[activityTurnInstructions(this,this.session(request.target),item.text),
        item.sender&&'This turn is an incoming message from another Mirai session. If it asks for a response or the result of work, reply using mirai_send_message to the sender identified in miraiSessionMessage, without asking for another human request. A regular chat answer here does not deliver the reply. Respect any approval required by the service. If this message is a result of work you requested for the user, report that result to the user in the chat. Do not reply to a mere acknowledgment or create message loops.'
      ].filter(Boolean).join('\n\n')
      if(item.sender&&app.sendReviewed)return app.sendReviewed(thread,providerMessageText(content),content.turnInstructions)
      return deliverPrepared(app,thread,prepared,content,{composed:item.composed,...steer&&{priority:'now'}})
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
      if (!this.connections.closed) void this.drain(recipient).catch(()=>{})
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
      try{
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
          // Editing and removing remain available while the agent resolves a command.
          const stillFirst=()=>{
            const first=queued(this.store,target)[0]
            return first?.id===waiting.id && first.text===waiting.text
          }
          let prepared:PreparedMessage={text:waiting.sender?messageText(session.provider,waiting.text):waiting.text,kind:'text'}
          if(app&&!waiting.sender){
            try { prepared=await prepareMessage(session.provider,app,waiting.text,waiting.attachments.length) }
            catch(error){
              if(!stillFirst())continue
              throw error
            }
          }
          if(!stillFirst())continue
          const images=loadImages(this.store,waiting.attachments)
          const delivery = this.store.transaction(() => {
            if (!stillFirst()) return undefined
            const item = next(this.store, command('queue.next', target))
            if (!item) return undefined
            if (app && item.route?.approved !== false && valid(item)) return { item, sequence: this.recordQueued(session, item).sequence }
            this.recordMessageDelivery(command('session.message', target, {}, item.operation), item.route?.approved===false ? 'denied' : 'unavailable')
            return undefined
          })
          if (delivery && app) { this.deliver(session, app, delivery.item, delivery.sequence,prepared,images); return }
        }
      }catch(error){
        const code=error instanceof ApplicationError?error.issue.code:''
        const cause=['imageNotFound','invalidImages','agentNativeCommandUnavailable'].includes(code)?code:'queueDrainFailed'
        pause(this.store,command('queue.pause',target),cause)
        throw error
      }
    })
  }

  /** `chat.queue.remove`, `chat.queue.edit`, `chat.queue.resume` and `chat.queue.sendNow` ("Enviar agora": into the running turn, or as a new one). */
  queue(request: Command): Promise<Data> | Data {
    const current=this.session(request.target)
    if(request.action==='chat.queue.status'){
      const inspect=()=>{this.session(request.target);return queueStatus(this.store,request)}
      return request.payload.action==='chat.queue.sendNow'?this.serial(request.target,inspect):inspect()
    }
    if (request.action === 'chat.queue.remove') {
      const result=remove(this.store,request)
      this.cancelMessageApproval(String(request.payload.id))
      void this.drain(request.target).catch(()=>{})
      return result
    }
    if (request.action === 'chat.queue.edit') return edit(this.store,request,current.provider)
    if (request.action === 'chat.queue.resume') {
      const result = resume(this.store, request)
      void this.drain(request.target).catch(() => {})
      return result
    }
    return this.serial(request.target, async () => {
      const session = this.session(request.target)
      const previous=this.store.receipt(request)
      if(previous)return previous
      checkQueueVersion(this.store,request)
      let app = await this.connect(session)
      checkQueueVersion(this.store,request)
      const candidate=queued(this.store,request.target).find(item=>item.id===request.payload.id)
      if (!app.running && candidate && !candidate.sender)
        app = await this.applyPendingMode(session) ?? app
      if(!candidate)throw appError('thisMessageIsNoLongerQueued')
      if(candidate.sender)throw appError('sessionMessagesFollowQueueOrder')
      const prepared=await prepareMessage(session.provider,app,candidate.text,candidate.attachments.length)
      if(prepared.kind==='native'&&app.running)throw appError('turnInProgress')
      const images=loadImages(this.store,candidate.attachments)
      let item: Queued | undefined, steer = false, sequence = 0
      const result = this.store.once(request, () => {
        checkQueueVersion(this.store,request)
        steer = app.running
        if(steer&&app.supportsSteering===false)throw appError('immediateSendUnavailableWhileRunning',providerNames[session.provider??'claude'])
        item = next(this.store, request, String(request.payload.id))
        if (!item||item.text!==candidate.text) throw appError('thisMessageIsNoLongerQueued')
        sequence = this.recordQueued(session, item, steer).sequence
        return { sent: true }
      })
      if (item) this.deliver(session, app, item, sequence, prepared, images, steer)
      return result
    })
  }

  connectedProvider(sessionId:string){return this.connections.connectedProvider(sessionId)}

  models(request:Command){return sessionCatalog(this,request)}

  private matchesConfiguration(session:ChatSession,expected:unknown){
    return isRecord(expected)&&expected.provider===(session.provider??'claude')&&
      expected.model===(session.model??'default')&&expected.effort===(session.effort??null)
  }

  configurationStatus(request:Command){
    return this.serial(request.target,()=>{
      const session=this.session(request.target)
      const {operationId,...payload}=request.payload
      if(typeof operationId!=='string')return {status:'unknown'}
      try{
        const receipt=this.store.receipt(command('chat.configure',request.target,payload,operationId))
        if(receipt)return {status:this.matchesConfiguration(session,{...payload,effort:payload.effort??null})?'applied':'changed'}
        return {status:this.matchesConfiguration(session,payload.expected)?'unchanged':'changed'}
      }catch{return {status:'unknown'}}
    })
  }

  configure(request:Command){
    return this.serial(request.target,async()=>{
      const session=this.session(request.target)
      const existing=this.store.receipt(request)
      if(existing)return existing
      const guard=()=>{
        const current=this.session(request.target)
        if(archived(this.store,current.workspace))throw appError('activityArchived')
        if('expected' in request.payload&&!this.matchesConfiguration(current,request.payload.expected))
          throw appError('deliveryStateChanged')
      }
      guard()
      const provider=session.provider??'claude'
      const choice=configuration(request.payload)
      const switching=provider!==choice.provider
      if(switching&&hasConversationUse(this.store,session))throw appError('useAHandoffAfterTheFirstSend')
      const model=await validateConfiguration(this,session,choice,request.payload.catalogRevision)
      guard()
      const connection=this.connectedProvider(session.id)
      const app=await connection
      if(request.payload.useAgentDefault===true&&choice.effort===undefined&&(switching||!app)){
        await validateDelegation(this,session,choice)
        guard()
      }
      const resetToDefault=choice.model==='default'&&session.model&&session.model!=='default'&&!hasConversationUse(this.store,session)
      if(switching||resetToDefault){
        await this.disconnectSession(session.id)
      }else if(app){
        while(app.running&&!this.connections.closed&&this.connectedProvider(session.id)===connection)await delay(25)
        guard()
        if(this.connections.closed||this.connectedProvider(session.id)!==connection)throw appError('agentDisconnected',providerNames[provider])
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
      try{
        return this.store.once(request,()=>{
          guard()
          if(switching){
            this.store.sql.prepare('UPDATE chat_sessions SET provider=?,thread_id=NULL WHERE id=?').run(choice.provider,session.id)
            this.store.append(request,'session.provider',{provider:choice.provider})
          }
          if(resetToDefault&&!switching)this.store.sql.prepare('UPDATE chat_sessions SET thread_id=NULL WHERE id=?').run(session.id)
          this.store.sql.prepare('UPDATE chat_sessions SET model=?,effort=? WHERE id=?').run(choice.model,choice.effort??null,session.id)
          this.store.append(request,'chat.model',{...choice,modelLabel:model?.displayName})
          return choice
        })
      }catch(error){
        // The provider may already have accepted a model that failed to persist.
        if(app&&this.connectedProvider(session.id)===connection)await this.disconnectSession(session.id)
        throw error
      }
    })
  }

  codexComposer(request: Command) {
    return this.composer.codex(request, run => this.serial(request.target, run))
  }

  private sameAccess(session:ChatSession,payload:Data){
    return payload.expectedMode===session.accessMode&&payload.expectedNextMode===(session.next_access_mode??null)
  }

  /** Wait for the write and any provider refresh. A matching mode alone is not a receipt. */
  accessStatus(request:Command){
    return this.serial(request.target,async()=>{
      const id=this.session(request.target).id
      const {operationId,...payload}=request.payload
      const connection=this.connectedProvider(id)
      const app=await connection?.catch(()=>undefined)
      const session=this.session(request.target)
      const nextAccessMode=session.next_access_mode??null
      const current={accessMode:session.accessMode,nextAccessMode,connected:!!app&&this.connectedProvider(id)===connection,
        hasProviderSession:!!session.thread_id}
      if(typeof operationId!=='string'||!accessModes.some(mode=>mode===payload.accessMode))return {...current,status:'unknown'}
      try{
        const receipt=this.store.receipt(command('session.setAccessMode',request.target,payload,operationId))
        const status=receipt?((nextAccessMode??session.accessMode)===payload.accessMode?'applied':'changed'):
          this.sameAccess(session,payload)?'unchanged':'changed'
        return {...current,status}
      }catch{return {...current,status:'unknown'}}
    })
  }

  setAccessMode(request: Command) {
    return this.serial(request.target, async () => {
      const initial = this.session(request.target)
      const accessMode = accessModes.find(mode => mode === request.payload.accessMode)
      if (!accessMode) throw appError('invalidAccessMode')
      if (archived(this.store,initial.workspace)) throw appError('activityArchived')
      const previous=this.store.receipt(request)
      if(previous)return previous
      const connection=this.connectedProvider(initial.id)
      const running=(await connection)?.running
      if(connection!==this.connectedProvider(initial.id))throw appError('connectionClosed')
      const session=this.session(request.target)
      if(archived(this.store,session.workspace))throw appError('activityArchived')
      if(('expectedMode' in request.payload||'expectedNextMode' in request.payload)&&!this.sameAccess(session,request.payload))
        throw appError('deliveryStateChanged')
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
    const app=await this.connectedProvider(session.id)?.catch(()=>undefined)
    if(!app)return
    if (app.reopenOnAccessChange) {
      await this.disconnectSession(session.id)
      return this.connect(this.session(this.target(session)),{strictResume:true})
    }
    const {mode,mediated}=this.liveAccess(this.target(session))
    try { await app.setAccess(mode, mediated, modeInstructions[mode]) }
    catch(error) { await this.disconnectSession(session.id); throw error }
  }


  responseStatus(request:Command){
    this.session(request.target)
    return this.requests.responseStatus(request)
  }

  /** `chat.respond`: the person's answer to an approval or question card. */
  respond(request: Command) {
    this.session(request.target)
    return this.requests.respond(request)
  }

  /** Read receipts without exposing prompts, attachments or provider output. */
  sendStatus(request:Command){
    const session=this.session(request.target,true)
    const id=request.payload.operationId
    if(typeof id!=='string'||!id)throw appError('invalidOperation')
    const row=this.store.sql.prepare(`SELECT json_extract(request,'$.action') AS action,
      json_extract(request,'$.target.sessionId') AS session,json_extract(request,'$.target.conversationId') AS conversation,
      json_extract(result,'$.accepted') AS accepted,json_extract(result,'$.queued') AS queued FROM operations WHERE id=?`).get(id)
    if(!row)return {status:this.locks.has(JSON.stringify(['chat',session.id]))?'pending':'missing'}
    if(row.action!=='chat.send'||row.session!==session.id||row.conversation!==session.conversation||row.accepted!==1)
      return {status:'unknown'}
    if(row.queued===1&&this.store.sql.prepare('SELECT 1 FROM chat_queue WHERE operation=? AND session=? AND conversation=?')
      .get(id,session.id,session.conversation))return {status:'queued'}
    const recorded=this.store.sql.prepare(`SELECT 1 FROM events WHERE kind='chat.message' AND operation_id=?
      AND json_extract(target,'$.sessionId')=? AND json_extract(target,'$.conversationId')=?`).get(id,session.id,session.conversation)
    return {status:recorded?'accepted':row.queued===1?'changed':'unknown'}
  }

  private stopping=new Set<string>()
  private activeTurn(session:ChatSession){
    const last=this.store.sql.prepare(`SELECT kind,json_extract(target,'$.turnId') AS id FROM events
      WHERE json_extract(target,'$.sessionId')=? AND json_extract(target,'$.conversationId')=?
      AND kind IN ('turn.started','turn.completed') ORDER BY sequence DESC LIMIT 1`).get(session.id,session.conversation)
    return last?.kind==='turn.started'?last.id:last?.kind==='turn.completed'?null:undefined
  }

  stopStatus(request:Command){
    const session=this.session(request.target,true)
    const {expectedTurnId,operationId}=request.payload
    if(typeof operationId!=='string'||!operationId||typeof expectedTurnId!=='string'||!expectedTurnId)throw appError('invalidTurn')
    const turn=this.activeTurn(session)
    if(turn===undefined)return {status:'unknown'}
    if(turn===null)return {status:'stopped'}
    if(turn!==expectedTurnId)return {status:'changed'}
    return {status:this.stopping.has(session.id)?'pending':'running'}
  }

  /** Interrupts only the turn that was visible when the user requested a stop. */
  async stop(request: Command) {
    const session = this.session(request.target)
    const {expectedTurnId}=request.payload
    const previous=this.store.receipt(request)
    if(previous)return previous
    if(this.stopping.has(session.id))throw appError('operationInProgress')
    this.stopping.add(session.id)
    try{
      const app=await this.connectedProvider(session.id)?.catch(()=>undefined)
      this.session(request.target)
      if(expectedTurnId!==undefined&&(typeof expectedTurnId!=='string'||!expectedTurnId||this.activeTurn(session)!==expectedTurnId))
        throw appError('invalidTurn')
      this.titleCandidates.delete(session.id)
      this.cancelledNaming.add(session.id)
      this.requests.expire({sessionId:session.id})
      this.endTasks(session.id)
      if(app?.running)await app.interrupt()
      return this.store.once(request,()=>({stopped:true}))
    }finally{this.stopping.delete(session.id)}
  }

  disconnectSession(id:string) {
    return this.connections.disconnectSession(id)
  }

  disconnectWorkspace(workspace: string) {
    for (const row of this.store.sql.prepare('SELECT id FROM chat_sessions WHERE workspace=?').all(workspace)) {
      this.disconnectSession(String(row.id))
    }
  }

  close() {
    this.connections.close()
    for (const id of this.messageApprovals.keys()) this.cancelMessageApproval(id)
    return closeSessionCatalog(this)
  }
}

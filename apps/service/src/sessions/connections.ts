import { appError, command, eventErrorFields, type AccessMode, type Target } from '@mirai/contracts'
import { archived } from '../lifecycle/archive'
import { requireActivityFolder, usableWorkingDirectory } from '../workspaces/folder'
import type { ChatProvider, OpenOptions, ProviderAccess, ProviderEvent } from '../providers/provider'
import type { Chats, ChatSession } from './chats'
import { draftsInstructions } from './files'
import { pause } from './queue'
import { hasCurrentCatalog, registerCatalog, recoverCodexThread } from './codexRecovery'
import { sessionTools, sessionToolInstructions, sessionNamingInstructions } from './toolCatalog'

export const modeInstructions: Record<AccessMode,string> = {
  'ask-for-approval': 'This turn uses Ask for approval. Reading and searching local files is allowed. Mirai asks before edits, commands, network access or external tool calls that still require approval.',
  'full-access': 'This turn uses Full access. Use native tools to edit files and run commands beyond the activity when the task calls for it. Mirai does not require tool approval in this mode.',
}

interface Staging { receive:(event:ProviderEvent)=>void; promoted:boolean; connection?:Promise<ChatProvider> }

type Sessions = Pick<Chats, 'store' | 'session' | 'target' | 'requireInstalled' | 'requests' | 'reconnect'>
interface SessionHooks {
  preparing(id:string):boolean
  access(target:Target):ProviderAccess
  receive(session:ChatSession,app:ChatProvider,event:ProviderEvent):void
  interrupt(id:string):void
}

export class SessionConnections {
  private stopped = false
  private connections = new Map<string, {promise:Promise<ChatProvider>; strictResume:boolean}>()
  private closing = new Map<string,Promise<void>>()
  private staging = new Set<Promise<ChatProvider>>()

  constructor(private sessions:Sessions, private hooks:SessionHooks) {}

  private get store(){return this.sessions.store}
  get closed(){return this.stopped}

  connectedProvider(id:string){return this.connections.get(id)?.promise}

  async stageDestination(session:ChatSession, receive:Staging['receive']){
    const startsThread = !session.thread_id
    const stage:Staging={receive,promoted:false}
    const app=await this.connect(session,{strictResume:true},false,stage)
    const connection=stage.connection!
    return {
      app,
      promote:()=>{
        const source=this.connectedProvider(session.id)
        stage.promoted=true
        this.staging.delete(connection)
        this.connections.set(session.id,{promise:connection,strictResume:true})
        void source?.then(agent=>agent.close()).catch(()=>{})
        if(startsThread&&session.provider==='codex'&&session.thread_id)
          registerCatalog(this.store,session,session.thread_id)
      },
      discard:()=>{
        if(this.staging.delete(connection))app.close()
      },
    }
  }

  /** The session's agent process, opened on first use. Options can reopen it at an earlier point. */
  async connect(session: ChatSession, options: OpenOptions = {}, persist=true, stage?:Staging): Promise<ChatProvider> {
    await this.closing.get(session.id)
    if(this.closed)throw appError('connectionClosed')
    this.sessions.session(this.sessions.target(session))
    if (archived(this.store,session.workspace)) return Promise.reject(appError('activityArchived'))
    if(persist && this.hooks.preparing(session.id))throw appError('agentSwitchInProgress')
    const root=await requireActivityFolder(this.store,session.workspace)
    if(session.cwd!==root&&!await usableWorkingDirectory(session.cwd))throw appError('activityFolderUnavailable')
    const factory=await this.sessions.requireInstalled(session)
    if(this.closed)throw appError('connectionClosed')
    const latest = this.sessions.session(this.sessions.target(session))
    if (persist && this.hooks.preparing(session.id)) throw appError('agentSwitchInProgress')
    if (persist && latest.provider !== session.provider) {
      return this.connect(latest,options)
    }
    if (persist) Object.assign(session,latest)
    const current = this.connections.get(session.id)
    if (current&&!stage) {
      if(options.strictResume)current.strictResume=true
      return current.promise
    }
    const target = this.sessions.target(session)
    const active=()=>stage?stage.promoted:
      (persist || this.store.sql.prepare('SELECT provider FROM chat_sessions WHERE id=?').get(session.id)?.provider===session.provider)
    let opened = false
    const receive = (event:ProviderEvent) => {
      if (this.closed || !app) return
      if(stage&&!stage.promoted){
        if(!this.staging.has(connection))return
        if(event.kind==='tool')app.toolResult(event.requestId,'A passagem aguarda confirmação',false)
        else stage.receive(event)
        return
      }
      if (this.connectedProvider(session.id) !== connection) return
      if(!active()){
        if(event.kind==='tool')app.toolResult(event.requestId,'A passagem aguarda confirmação',false)
        return
      }
      if (event.kind === 'disconnected') {
        this.connections.delete(session.id)
        this.sessions.requests.expire({ sessionId: session.id })
        this.hooks.interrupt(session.id)
        pause(this.store, command('queue.pause', target))
        this.store.append(command('provider.disconnect', target), 'provider.disconnected', { text: event.text,...(event.issue && {issue:event.issue}) })
        if (opened) {
          this.store.append(command('provider.reconnect',target),'provider.reconnecting',{})
          void this.sessions.reconnect(target).catch(()=>{})
        }
      } else if (session.thread_id === event.threadId) this.hooks.receive(session, app, event)
    }
    const provider=session.provider ?? 'claude'
    let app:ChatProvider | undefined
    const createProvider=()=>{
      const instance=factory(session.cwd,event=>{if(instance===app)receive(event)},{mode:session.accessMode,mediated:false,
        current:()=>this.hooks.access(target),
        ask:(turnId,ask)=>!active()?Promise.resolve({decision:'deny'}):this.sessions.requests.authorize({...this.sessions.target(session),...(turnId ? {turnId} : {})},ask)})
      app=instance
      return app
    }
    const activeAttempt=()=>!this.closed&&(stage?this.staging.has(connection):this.connectedProvider(session.id)===connection)
    const connection:Promise<ChatProvider>=this.openThread(session,options,persist,{
      create:createProvider,
      current:activeAttempt,
    }).then(thread=>{
      if(!app || !activeAttempt())throw appError('connectionClosed')
      opened=true
      session.thread_id=thread
      return app
    }).catch(async error => {
      this.staging.delete(connection)
      if(this.connectedProvider(session.id)===connection){
        this.connections.delete(session.id)
        if(persist&&!this.closed){
          const latest=this.store.sql.prepare('SELECT conversation,provider,ended_at FROM chat_sessions WHERE id=?').get(session.id)
          if(latest?.conversation===session.conversation&&latest.provider===provider&&latest.ended_at===null){
            this.store.append(command('provider.reconnect',target),'provider.intervention',eventErrorFields(error))
          }
        }
      }
      await app?.close()
      throw error
    })
    if(stage){stage.connection=connection;this.staging.add(connection)}
    else this.connections.set(session.id,{promise:connection,strictResume:!!options.strictResume})
    return connection
  }

  private async openThread(session:ChatSession, options:OpenOptions, persist:boolean, attempt: {
    create:()=>ChatProvider
    current:()=>boolean
  }) {
    const provider=session.provider ?? 'claude'
    const target=this.sessions.target(session)
    const fileInstructions=draftsInstructions(this.sessions,session)
    let app=attempt.create()
    const hasPrevious = this.store.sql.prepare('SELECT 1 FROM previous_conversations WHERE session_id=? LIMIT 1').get(session.id)
    const historyInstructions=hasPrevious ? 'Only use mirai_history to consult earlier conversations after explicit permission.' : ''
    const priorThread = session.thread_id
    const legacyCatalog = provider==='codex' && !!priorThread && !hasCurrentCatalog(this.store,session,priorThread)
    const namingInstructions = session.title_is_default === 1 && session.title_suggestion === null ? sessionNamingInstructions : ''
    const open=(id?:string)=>app.open(id, sessionTools(!!hasPrevious),
      `${modeInstructions[session.accessMode]} ${historyInstructions} ${fileInstructions} ${sessionToolInstructions} ${namingInstructions}`.trim(),
      { model:session.model==='default'?undefined:session.model??undefined,effort:session.effort??undefined, legacyCatalog:!!id&&legacyCatalog, ...provider==='claude'&&priorThread?{
        strictResume:!!this.store.sql.prepare('SELECT 1 FROM native_conversations WHERE conversation=? AND provider=? AND last_sequence>0')
          .get(session.conversation,provider),
      }:{}, ...options })
    let thread:string
    try {
      thread=await open(priorThread??undefined)
    } catch(error) {
      if(!persist || provider!=='codex' || !priorThread || legacyCatalog || !app.historyRecovery)throw error
      const failed=app
      return recoverCodexThread({
        store:this.store,session,target,priorThread,options,error,
        current:()=>attempt.current() && !this.connections.get(session.id)?.strictResume && !this.hooks.preparing(session.id),
        latest:()=>this.sessions.session(target,true),
        close:()=>failed.close(),
        recovery:app.historyRecovery,
        replace:()=>{app=attempt.create();return open()},
      })
    }
    if(!attempt.current())throw appError('connectionClosed')
    if(options.strictResume && priorThread && thread!==priorThread)throw appError('nativeConversationUnverified')
    if(persist)this.store.transaction(()=>{
      this.store.sql.prepare('UPDATE chat_sessions SET thread_id=? WHERE id=?').run(thread,session.id)
      if(provider==='codex' && !priorThread)registerCatalog(this.store,session,thread)
    })
    return thread
  }

  private trackAgentExit(id:string,closing:Promise<void>) {
    const clear=()=>{if (this.closing.get(id)===closing) this.closing.delete(id)}
    this.closing.set(id,closing)
    void closing.then(clear,clear)
    return closing
  }

  /** Closes the chat transport and reports when its process has exited. */
  disconnectSession(id:string) {
    const connection=this.connectedProvider(id)
    this.connections.delete(id)
    this.sessions.requests.expire({ sessionId: id })
    this.hooks.interrupt(id)
    if (!connection) return this.closing.get(id)
    return this.trackAgentExit(id,connection.then(app=>app.close(),()=>{}))
  }

  close(){
    this.stopped=true
    const connections=Array.from(this.connections.values(),entry=>entry.promise)
    for (const connection of [...connections, ...this.staging]) void connection.then(app => app.close(), () => {})
  }
}

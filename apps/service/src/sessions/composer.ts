import { randomUUID } from 'node:crypto'
import { appError, composerCommand, providerNames, isMcpCatalog, type Command, type Data, type McpCatalog, type SessionCommandCatalog,
  type SessionCommandContext, type Target } from '@mirai/contracts'
import { archived } from '../lifecycle/archive'
import { codexComposerActions, codexComposerReads } from '../providers/codexComposer'
import { isNativeCommandName,type ChatProvider,type NativeCommand,type ProviderRegistry } from '../providers/provider'
import type { Chats, ChatSession } from './chats'

type Sessions = Pick<Chats, 'store' | 'session' | 'connect' | 'connectedProvider'>

export class SessionComposer {
  private connections = new WeakMap<ChatProvider,string>()

  constructor(private sessions: Sessions, private providers: ProviderRegistry) {}

  context(session: ChatSession, app?: ChatProvider): SessionCommandContext {
    let connectionId = null
    if (app) {
      connectionId = this.connections.get(app) ?? randomUUID()
      this.connections.set(app, connectionId)
    }
    return {provider:session.provider ?? 'claude', threadId:session.thread_id, connectionId}
  }

  private current(target: Target, session: ChatSession) {
    const latest = this.sessions.session(target)
    if (latest.provider !== session.provider || latest.accessMode !== session.accessMode ||
        archived(this.sessions.store, session.workspace)) throw appError('agentNativeCommandContextChanged')
    return latest
  }

  // Pin the connection before a native read or mutation and check it again after the last await.
  private async bind(target: Target, session: ChatSession, app: ChatProvider) {
    const connection = this.sessions.connectedProvider(session.id)
    if (!connection || await connection !== app) throw appError('agentNativeCommandContextChanged')
    const context = this.context(this.current(target, session), app)
    const check = () => {
      if (this.sessions.connectedProvider(session.id) !== connection ||
          this.current(target, session).thread_id !== context.threadId)
        throw appError('agentNativeCommandContextChanged')
    }
    if (this.sessions.connectedProvider(session.id) !== connection) throw appError('agentNativeCommandContextChanged')
    return {context, check}
  }

  async commands({target,payload}: Command): Promise<SessionCommandCatalog> {
    const session = this.sessions.session(target)
    if(payload.provider!==undefined&&payload.provider!==(session.provider??'claude'))throw appError('agentNativeCommandContextChanged')
    const app = payload.connect === false ? await this.sessions.connectedProvider(session.id) : await this.sessions.connect(session)
    if (!app) return {commands:[],status:'loading',context:this.context(session)}
    const {context,check} = await this.bind(target,session,app)
    if (session.thread_id !== null && session.thread_id !== context.threadId) throw appError('agentNativeCommandContextChanged')
    const catalog = app.nativeCommands
    if (payload.refresh === true) await catalog?.refresh?.()
    const native = catalog ? await catalog.list(payload.includeSkills === true) : []
    check()
    if(!Array.isArray(native)||native.some(entry=>!entry||!isNativeCommandName(entry.name)||
      typeof entry.description!=='string'||typeof entry.argumentHint!=='string'))
      throw appError('agentInvalidReply',providerNames[context.provider])
    const offered = new Map<string,NativeCommand>()
    for (const {name,description,argumentHint,skill} of native) {
      if (!composerCommand(context.provider,`/${name}`)) offered.set(name,{name,description,argumentHint,...skill && {skill}})
    }
    return {commands:[...offered.values()],status:offered.size ? 'ready' : 'empty',context}
  }

  async agentMcp({target,payload}: Command): Promise<McpCatalog> {
    const session = this.sessions.session(target)
    const provider = session.provider ?? 'claude'
    if (payload.provider !== provider || provider === 'codex') throw appError('agentNativeCommandContextChanged')
    const offline = this.providers.offline?.[provider]
    if (offline?.mcp) {
      if (archived(this.sessions.store,session.workspace)) throw appError('activityArchived')
      const {servers,profileOnly} = await offline.mcp(session.cwd,session.accessMode)
      // Configuration is readable offline. Native actions require a live catalog.
      const connection = this.sessions.connectedProvider(session.id)
      const app = offline.offersMcpCommand ? await connection?.catch(()=>undefined) : undefined
      let partial = false
      const commands = await app?.nativeCommands?.list().catch(()=>{partial=true;return []}) ?? []
      this.current(target,session)
      const mcpCommand = this.sessions.connectedProvider(session.id) === connection && commands.some(command=>command.name==='mcp')
      return {mode:'configured', servers, mcpCommand, profileOnly, ...(partial ? {partial:true} : {})}
    }
    const app = await this.sessions.connect(session)
    const {context,check} = await this.bind(target,session,app)
    if (!app.mcpServers || !context.threadId) throw appError('agentNativeCommandUnavailable')
    const servers = await app.mcpServers()
    check()
    return {mode:'inspect', servers}
  }

  async codex({target,payload}: Command, serialize: (run:()=>Promise<Data>)=>Promise<Data>) {
    const {action,connectionId} = payload
    if (typeof action !== 'string' || !codexComposerActions.has(action)) throw appError('codexComposerUnavailable')
    const read = codexComposerReads.has(action)
    const execute = async () => {
      const session = this.sessions.session(target)
      if (session.provider !== 'codex') throw appError('codexComposerUnavailable')
      const skills = this.providers.offline?.codex?.skills
      if (action === 'skills.list' && !this.sessions.connectedProvider(session.id) && skills) {
        if (archived(this.sessions.store,session.workspace)) throw appError('activityArchived')
        const result = await skills(session.cwd,payload.refresh===true)
        return {...result,context:this.context(this.current(target,session))}
      }
      const app = await this.sessions.connect(session)
      const {context,check} = await this.bind(target,session,app)
      if (!app.codexComposer || !context.threadId || !read && connectionId !== context.connectionId)
        throw appError('agentNativeCommandContextChanged')
      const result = await app.codexComposer(action,payload)
      check()
      if(action==='status.read'&&result.threadId!==context.threadId)throw appError('agentNativeCommandContextChanged')
      if (action === 'mcp.reload') return {context,reloaded:true}
      if (action !== 'mcp.list') return {...result,context}
      const catalog = {...result,context,mode:'manage'}
      if (!isMcpCatalog(catalog)) throw appError('codexComposerUnavailable')
      return catalog
    }
    return read ? execute() : serialize(execute)
  }
}

import {translate} from './settings/text'
import {locale} from './settings/locale'
import {type Message,eventErrorText, isEffortLevel,isProviderName,type EffortLevel,type ProviderName} from '@mirai/contracts'
import { useEffect, useState } from 'react'
import { accessModes, projectSessionTitles, sessionKey, sessionAccessMode, sessionMessageSender, type SessionMessageSender, type AccessMode, command, type DesktopApi, type Event, isRecord, type Target } from '@mirai/contracts'
import { latestTasks, type SubagentTask } from './chat/subagents'

declare global { interface Window { mirai?: DesktopApi } }
export interface QueueItem { id: string; text: string; attachments: unknown[]; sender?: SessionMessageSender }
export interface Session { provider?:ProviderName; titleSuggestion?:string; ended?:boolean; accessMode:AccessMode; assignment?:{goal:string;intent:string;state:string;names:string[];parentId:string;initial:Event;effectiveAccessMode?:AccessMode};conflict?:Event;authorization?:Event; key: string; target: Target; title: string; role: string; question?: Event;
  /** Conversation events the timeline projects: chat.*, turn.* and queue.updated. */
  events: Event[]; queue: { items: QueueItem[]; paused: boolean }; pendingRequests: Event[]; running: boolean
  /** The conversation's Claude subagents, last state of each. */
  tasks: SubagentTask[]
  assignmentSession?:string; model?: string; modelLabel?: string; effort?:EffortLevel; context?: { used: number; window?: number }; status?: string; cwd?: string; showPreviousConversations?: boolean; historyAllowed?: boolean; failure?: string }
export { sessionKey } from '@mirai/contracts'

export function sessionEffectiveAccess(session: Session): AccessMode {
  if (!session.target.delegationId) return session.accessMode
  return session.assignment?.effectiveAccessMode ??
    (session.assignment?.state === 'active' && session.assignment.intent === 'edit' ? session.accessMode : 'read-only')
}

export function projectSessions(events: Event[], language=locale()): Session[] {
  const sessions = new Map<string, Session>()
  const titles = projectSessionTitles(events, language)
  for (const event of events) {
    if (!event.target.sessionId) continue
    const key = sessionKey(event.target)
    if (event.kind === 'session.opened') {
      const previous = sessions.get(key)
      sessions.set(key, { key,provider:isProviderName(event.payload.provider)?event.payload.provider:previous?.provider??'claude', target: event.target, title: titles.get(key) ?? event.target.sessionId, titleSuggestion:previous?.titleSuggestion,
        accessMode:sessionAccessMode(event.payload.accessMode,event.payload.role==='additional'?'workspace-write':'read-only'),
        cwd: String(event.payload.cwd ?? ''), role: event.payload.role==='principal'?'independent':String(event.payload.role ?? 'additional'), events: previous?.events ?? [],
        queue: previous?.queue ?? { items: [], paused: false }, pendingRequests: previous?.pendingRequests ?? [], running: previous?.running ?? false, tasks: [],
        model: typeof event.payload.model === 'string' ? event.payload.model : previous?.model,
        modelLabel:typeof event.payload.modelLabel==='string'?event.payload.modelLabel:previous?.modelLabel,
        effort:isEffortLevel(event.payload.effort)?event.payload.effort:previous?.effort,context: previous?.context })
    }
    const session = sessions.get(key)
    if (!session) continue
    if(event.kind==='session.provider' && isProviderName(event.payload.provider) && event.target.conversationId===session.target.conversationId){
      session.provider=event.payload.provider;session.failure=undefined;session.model=undefined;session.modelLabel=undefined;session.effort=undefined
    }
    if (event.kind === 'session.reset') {
      session.target = event.target
      session.events = []
      session.queue = { items: [], paused: false }
      session.pendingRequests = []
      session.running = false
      session.context = undefined
      session.question = undefined
      session.status = undefined
      session.showPreviousConversations = event.payload.command !== '/clear'
      session.historyAllowed = false
      session.failure = undefined
    }
    // The mode belongs to the session, whatever conversation it is in.
    if (event.kind==='session.accessMode' || event.kind==='session.scope') {
      session.accessMode=sessionAccessMode(event.payload.accessMode,session.accessMode)
      if (session.assignment) session.assignment.effectiveAccessMode=undefined
    }
    if (event.target.conversationId !== session.target.conversationId) continue
    if (event.kind==='session.titleSuggested') session.titleSuggestion=String(event.payload.title)
    if (event.kind==='session.titleDecided' || event.kind==='session.renamed') session.titleSuggestion=undefined
    if (event.kind==='session.ended' || event.kind==='session.resumed') session.ended=event.kind==='session.ended'
    if ((event.kind==='session.opened' || event.kind==='session.scope') && typeof event.payload.assignmentSession==='string') session.assignmentSession=event.payload.assignmentSession
    if (event.kind==='assignment.conflict') session.conflict=event
    if (event.kind==='assignment.authorized') session.authorization=event
    if (event.kind==='assignment.updated') {
      const p=event.payload
      session.assignment={goal:String(p.goal),intent:String(p.intent),state:String(p.state),parentId:String(p.parentId),
        initial:session.assignment?.initial ?? event,
        effectiveAccessMode:accessModes.find(mode=>mode===p.effectiveAccessMode),
        names:Array.isArray(p.trees) ? p.trees.filter(isRecord).map(t=>String(t.name)) : []}
      if(p.state!=='blocked') session.conflict=undefined
    }
    if (event.kind === 'history.allowed') session.historyAllowed = true
    if (event.kind === 'provider.reconnecting') session.status = translate(language, 'agentReconnecting')
    if (event.kind === 'provider.intervention') {
      session.status = undefined
      session.failure = eventErrorText(event.payload,language).replace(/^Error: /,'')
    }
    if (event.kind === 'provider.restored' || event.kind === 'provider.reconnected') {
      session.status = undefined
      session.failure = undefined
    }
    const p = event.payload
    if (event.kind.startsWith('handoff.') || event.kind.startsWith('chat.') || event.kind.startsWith('turn.') || event.kind === 'queue.updated') session.events.push(event)
    if (event.kind === 'queue.updated') session.queue = { paused: p.paused === true, items: Array.isArray(p.items) ? p.items.filter(isRecord)
      .map(i => ({ id: String(i.id), text: String(i.text ?? ''), attachments: Array.isArray(i.attachments) ? i.attachments : [], sender: sessionMessageSender(i.sender) })) : [] }
    if (event.kind === 'chat.request') session.pendingRequests = [...session.pendingRequests.filter(r => r.payload.requestId !== p.requestId),
      ...p.state === 'pending' ? [event] : []]
    if (event.kind === 'chat.model' && typeof p.model === 'string' && (p.provider===undefined||p.provider===session.provider)) {
      session.model=p.model
      session.modelLabel=typeof p.modelLabel==='string'?p.modelLabel:undefined
      session.effort=isEffortLevel(p.effort)?p.effort:undefined
    }
    if (event.kind === 'turn.started') session.running = true
    if (event.kind === 'turn.completed') {
      session.running = false
      const usage = isRecord(p.usage) ? p.usage : undefined
      if (typeof usage?.contextTokens === 'number')
        session.context = { used: usage.contextTokens, ...typeof p.contextWindow === 'number' ? { window: p.contextWindow } : {} }
    }
    if (event.kind === 'chat.question') session.question = event
    if (event.kind === 'chat.answered' && event.payload.requestId === session.question?.payload.requestId) session.question = undefined
    // The timeline shows the running turn and how it ended.
    if (event.kind === 'turn.started' || event.kind === 'turn.completed') session.status = undefined
    if (!session.failure && (event.kind === 'chat.failed' || event.kind === 'provider.disconnected')) session.status = eventErrorText(event.payload,language)
    if (event.kind === 'chat.messageDelivery' && p.state === 'unavailable') session.status = eventErrorText(p,language)
  }
  for (const session of sessions.values()) {
    const job = session.assignment
    if (job && job.initial.target.conversationId === session.target.conversationId) {
      const operationId = 'instruction-' + session.target.delegationId
      // A blocked assignment has its instruction before the provider can receive it.
      if (!session.events.some(e => e.kind === 'chat.message' && e.operationId === operationId))
        session.events.unshift({ ...job.initial, operationId, kind:'chat.message', payload:{ role:'user', text:job.goal } })
    }
    session.tasks = latestTasks(session.events)
  }
  return [...sessions.values()]
}
interface EnvironmentView { id: string; connected?: boolean; error?:string; issue?:Message; events: Event[] }
export function useEnvironments() {
  const [environments, setEnvironments] = useState<EnvironmentView[]>([])
  const [loading, setLoading] = useState(true)
  useEffect(() => {
    let active = true
    const stops: (() => void)[] = []
    const api = window.mirai
    async function attach() {
      try {
        if (!api) return
        const { environments: raw } = await api.command(command('desktop.environments', { environmentId: 'desktop' }))
        if (!active || !Array.isArray(raw)) return
        const entries = raw.flatMap(env => isRecord(env) && typeof env.id === 'string'
          ? [{ id: env.id, events: [] }] : [])
        setEnvironments(entries)
        for (const env of entries) stops.push(api.subscribe(env.id, 0, update => {
          if (!active || update.environmentId !== env.id) return
          setEnvironments(current => current.map(item => {
            if (item.id !== env.id) return item
            const last = item.events.at(-1)?.sequence ?? 0
            const events = update.events.filter(event => event.target.environmentId === env.id && event.sequence > last)
            const removed=new Set(events.filter(e=>e.kind==='workspace.deleted').map(e=>e.target.workspaceId))
            const history=[...item.events,...events]
            return { ...item, connected: update.connected, error:update.connected ? undefined : update.error, issue:update.connected ? undefined : update.issue, events: removed.size ? history.filter(e=>e.kind==='workspace.deleted' ||
              (!removed.has(e.target.workspaceId) && !(isRecord(e.payload.destination) && removed.has(String(e.payload.destination.workspaceId))))):history }
          }))
        }))
      } catch { if (active) setEnvironments([]) }
      finally { if (active) setLoading(false) }
    }
    void attach()
    return () => { active = false; for (const stop of stops) stop() }
  }, [])
  return { environments, loading }
}

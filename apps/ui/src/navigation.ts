import { useEffect, useState } from 'react'
import { sessionAccessMode, type AccessMode, command, type DesktopApi, type Event, isRecord, type Target } from '@mirai/contracts'

declare global { interface Window { mirai?: DesktopApi } }
export interface Session { accessMode:AccessMode; provider:string; assignment?:{goal:string;intent:string;state:string;names:string[]};conflict?:Event;authorization?:Event; key: string; target: Target; title: string; role: string; messages: Event[]; question?: Event; status?: string; cwd?: string; previous?: boolean; historyAllowed?: boolean; intervention?: boolean }
export function sessionKey(target: Target) {
  return JSON.stringify([target.environmentId, target.workspaceId ?? '', target.sessionId ?? ''])
}
export function projectSessions(events: Event[]): Session[] {
  const sessions = new Map<string, Session>()
  for (const event of events) {
    if (!event.target.sessionId) continue
    const key = sessionKey(event.target)
    if (event.kind === 'session.opened') {
      const previous = sessions.get(key)
      sessions.set(key, { key, target: event.target, title: String(event.payload.title ?? event.target.sessionId),
        accessMode:sessionAccessMode(event.payload.accessMode,event.payload.role==='additional'?'workspace-write':'read-only'),
        provider:event.payload.provider==='claude'?'claude':'codex',cwd: String(event.payload.cwd ?? ''), role: String(event.payload.role ?? 'additional'), messages: previous?.messages ?? [] })
    }
    const session = sessions.get(key)
    if (!session) continue
    if (event.kind === 'session.reset') {
      session.target = event.target
      session.messages = []
      session.question = undefined
      session.status = undefined
      session.previous = true
      session.historyAllowed = false
      session.intervention = false
    }
    if (event.target.conversationId !== session.target.conversationId) continue
    if (event.kind==='assignment.conflict') session.conflict=event
    if (event.kind==='assignment.authorized') session.authorization=event
    if (event.kind==='assignment.updated') {
      const p=event.payload
      session.assignment={goal:String(p.goal),intent:String(p.intent),state:String(p.state),
        names:Array.isArray(p.trees) ? p.trees.filter(isRecord).map(t=>String(t.name)) : []}
      if(p.state!=='blocked') session.conflict=undefined
    }
    if (event.kind === 'history.allowed') session.historyAllowed = true
    if (event.kind === 'provider.reconnecting') session.status = 'Reconectando ao agente…'
    if (event.kind === 'provider.intervention') {
      session.status = 'Falha ao reconectar. ' + String(event.payload.text)
      session.intervention = true
    }
    if (event.kind === 'provider.restored' || event.kind === 'provider.reconnected') {
      session.status = undefined
      session.intervention = false
    }
    if (event.kind === 'chat.message') session.messages.push(event)
    if (event.kind === 'chat.question') session.question = event
    if (event.kind === 'chat.answered' && event.payload.requestId === session.question?.payload.requestId) session.question = undefined
    if (event.kind === 'turn.started') session.status = 'Em andamento'
    if (event.kind === 'turn.completed') session.status = event.payload.status === 'completed' ? undefined : String(event.payload.text ?? event.payload.status)
    if (!session.intervention && (event.kind === 'chat.failed' || event.kind === 'provider.disconnected')) session.status = String(event.payload.text)
  }
  return [...sessions.values()]
}
interface EnvironmentView { id: string; label: string; connected?: boolean; error?:string; events: Event[] }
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
        const entries = raw.flatMap(env => isRecord(env) && typeof env.id === 'string' && typeof env.label === 'string'
          ? [{ id: env.id, label: env.label, events: [] }] : [])
        setEnvironments(entries)
        for (const env of entries) stops.push(api.subscribe(env.id, 0, update => {
          if (!active || update.environmentId !== env.id) return
          setEnvironments(current => current.map(item => {
            if (item.id !== env.id) return item
            const last = item.events.at(-1)?.sequence ?? 0
            const events = update.events.filter(event => event.target.environmentId === env.id && event.sequence > last)
            const removed=new Set(events.filter(e=>e.kind==='workspace.deleted').map(e=>e.target.workspaceId))
            const history=[...item.events,...events]
            return { ...item, connected: update.connected, error:update.connected ? undefined : update.error, events: removed.size ? history.filter(e=>e.kind==='workspace.deleted' ||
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

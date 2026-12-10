import { useEffect, useState } from 'react'
import { command, type DesktopApi, type Event, isRecord, type Target } from '@mirai/contracts'

declare global { interface Window { mirai?: DesktopApi } }
export interface Session { key: string; target: Target; title: string; role: string; messages: Event[] }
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
        role: String(event.payload.role ?? 'additional'), messages: previous?.messages ?? [] })
    }
    if (event.kind === 'chat.message') sessions.get(key)?.messages.push(event)
  }
  return [...sessions.values()]
}
interface EnvironmentView { id: string; label: string; connected?: boolean; events: Event[] }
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
            return { ...item, connected: update.connected, events: [...item.events, ...events] }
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

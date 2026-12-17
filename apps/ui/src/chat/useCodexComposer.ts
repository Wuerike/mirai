import { useCallback, useEffect, useRef, useState } from 'react'
import { command, type CodexPanel, type CodexSkill, type Data, type Target } from '@mirai/contracts'
import type { Session } from '../navigation'
import { errorText } from '../ui/useAction'

export function requestCodex(target: Target, action: string, payload: Data = {}) {
  return window.mirai!.command(command('chat.codexComposer', target, {...payload, action}))
}

export function codexPanelCommand(text: string): {panel: CodexPanel; reconnect?: boolean} | undefined {
  switch (text.trim().toLowerCase().replace(/^\/\s*/, '/').replace(/\s+/g, ' ')) {
    case '/mcp': case '/mcp verbose': return {panel: 'mcp'}
    case '/mcp reconnect': return {panel: 'mcp', reconnect: true}
    case '/skills': return {panel: 'skills'}
    case '/status': return {panel: 'status'}
  }
}

export function startsWithCodexPanel(text: string) {
  return /^\s*\/\s*(mcp|skills|status)(?:\s|$)/i.test(text)
}

const emptySkills: CodexSkill[] = []
type Catalog = {scope: string; skills: CodexSkill[]; updated?: number; errors?: number; error?: string; loading: boolean}
const refreshInterval = 300_000

export function useCodexSkills(session: Session, enabled: boolean) {
  const scope = JSON.stringify([session.key, session.target.conversationId, session.cwd, session.accessMode, session.provider])
  const target = useRef(session.target)
  target.current = session.target
  const request = useRef(0)
  const [catalog, setCatalog] = useState<Catalog>()
  const refresh = useCallback(async (force = true) => {
    if (!enabled) return
    const id = ++request.current
    setCatalog(previous => previous?.scope === scope ? {...previous, loading: true, error: undefined} :
      {scope, skills: emptySkills, loading: true})
    try {
      const result = await requestCodex(target.current, 'skills.list', {refresh: force})
      if (id === request.current) setCatalog({scope, skills: Array.isArray(result.skills) ? result.skills as CodexSkill[] : emptySkills,
        errors: typeof result.errors === 'number' ? result.errors : undefined, updated: Date.now(), loading: false})
    } catch (cause) {
      if (id === request.current) setCatalog(previous => ({...previous, scope, skills: previous?.skills ?? emptySkills,
        loading: false, error: errorText(cause)}))
    }
  }, [enabled, scope])
  const revision = session.events.findLast(event => event.kind === 'chat.codexComposer.changed' && event.payload.panel === 'skills')?.sequence
  useEffect(() => {
    if (!enabled) return
    void refresh(revision !== undefined)
    const timer = setInterval(() => { void refresh() }, refreshInterval)
    return () => { request.current++; clearInterval(timer) }
  }, [enabled, refresh, revision])
  const current = enabled && catalog?.scope === scope ? catalog : undefined
  return {skills: current?.skills ?? emptySkills, loading: enabled && (current?.loading ?? true),
    updated: current?.updated, errors: current?.errors, error: current?.error, refresh}
}

export type SkillCatalog = ReturnType<typeof useCodexSkills>

import { translate, type Locale } from './i18n/index.ts'
import { isRecord, type Event, type Target } from './protocol.ts'

export function sessionKey(target: Target) {
  return JSON.stringify([target.environmentId, target.workspaceId ?? '', target.sessionId ?? ''])
}

export function projectSessionTitles(events: Event[], language: Locale): Map<string,string> {
  const titles = new Map<string,string>()
  const conversations = new Map<string,string | undefined>()
  for (const { kind, target, payload } of events) {
    if (!target.sessionId) continue
    if (kind !== 'session.opened' && kind !== 'session.reset' && kind !== 'session.renamed') continue
    const key = sessionKey(target)
    if (kind === 'session.opened') {
      conversations.set(key, target.conversationId)
      const title = String(payload.title ?? target.sessionId)
      const source = payload.titleSource
      const counter = payload.role === 'independent' && /^Sessão (\d+)$/.exec(title)
      if (isRecord(source) && source.kind === 'terminal') titles.set(key, translate(language, 'terminalConversation'))
      else if (isRecord(source) && source.kind === 'branch') {
        const parent = typeof source.sessionId === 'string' ? titles.get(sessionKey({ ...target, sessionId: source.sessionId })) : undefined
        titles.set(key, translate(language, 'branchTitle', parent ?? source.base))
      } else titles.set(key, counter ? translate(language, 'defaultSessionTitle', counter[1]) : title)
    } else if (conversations.has(key)) {
      if (kind === 'session.reset') conversations.set(key, target.conversationId)
      else if (conversations.get(key) === target.conversationId) titles.set(key, String(payload.title))
    }
  }
  return titles
}

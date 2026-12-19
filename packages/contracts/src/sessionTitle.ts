import { interpolate, type Locale } from './i18n/messages.ts'
import { titleMessages } from './i18n/sessionTitles.ts'
import { type Event, type Target } from './protocol.ts'

export function sessionKey(target: Target) {
  return JSON.stringify([target.environmentId, target.workspaceId ?? '', target.sessionId ?? ''])
}

export function projectSessionTitles(events: Event[], language: Locale): Map<string,string> {
  const labels = titleMessages[language]
  const titles = new Map<string,string>()
  const raw = new Map<string,string>()
  const conversations = new Map<string,string | undefined>()
  for (const { kind, target, payload } of events) {
    if (!target.sessionId) continue
    if (kind !== 'session.opened' && kind !== 'session.reset' && kind !== 'session.renamed' && kind !== 'session.titleDecided') continue
    const key = sessionKey(target)
    if (kind === 'session.opened') {
      conversations.set(key, target.conversationId)
      const title = String(payload.title ?? target.sessionId)
      raw.set(key,title)
      const counter = payload.titleIsDefault === true ? payload.defaultTitleNumber :
        payload.titleIsDefault === undefined ? /^Sessão (\d+)$/.exec(title)?.[1] : undefined
      titles.set(key,counter !== undefined ? interpolate(labels.defaultSessionTitle,[String(counter)]) : title)
    } else if (conversations.has(key)) {
      if (kind === 'session.reset') conversations.set(key, target.conversationId)
      else if (conversations.get(key) === target.conversationId) {
        if (kind === 'session.renamed') raw.set(key,String(payload.title))
        else if (payload.decision !== 'accept' && payload.decision !== 'edit') continue
        titles.set(key,raw.get(key)!)
      }
    }
  }
  return titles
}

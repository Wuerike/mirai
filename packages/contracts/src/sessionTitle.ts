import { interpolate, type Locale } from './i18n/messages.ts'
import { titleMessages } from './i18n/sessionTitles.ts'
import { isRecord, type Event, type Target } from './protocol.ts'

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

export interface TitleOffer {
  id: string
  turnId: string
  conversationId: string
  names: string[]
}

export type TitleDecision = 'accept' | 'edit' | 'dismiss'

/** Names are validated by Unicode code point and normalized only at their outer whitespace. */
export function sessionNameOptions(value: unknown): string[] | undefined {
  if (!Array.isArray(value) || value.length < 1 || value.length > 3) return
  if (value.some(name => typeof name !== 'string' || /[\r\n\v\f\u0085\u2028\u2029]/u.test(name) ||
    !name.trim() || Array.from(name.trim()).length > 50)) return
  const names = value.map(name => name.trim())
  if (new Set(names).size !== names.length) return
  return names
}

export function readTitleOffer(value: unknown): TitleOffer | undefined {
  if (!isRecord(value) || typeof value.id !== 'string' || !value.id ||
    typeof value.turnId !== 'string' || !value.turnId ||
    typeof value.conversationId !== 'string' || !value.conversationId) return
  const names = sessionNameOptions(value.names)
  if (names) return {id:value.id,turnId:value.turnId,conversationId:value.conversationId,names}
}

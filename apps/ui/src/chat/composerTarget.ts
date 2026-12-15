import { sessionKey, type Target } from '@mirai/contracts'

export const composerKey = (target: Target) => JSON.stringify([sessionKey(target), target.conversationId ?? ''])
export const composerFieldId = (key: string) => 'chat-message-' + encodeURIComponent(key)
const draftKey = (key: string) => `mirai.draft.${key}`

export const composerFills = new EventTarget()

export function readComposerDraft(target: Target) {
  const key = draftKey(composerKey(target))
  const current = localStorage.getItem(key)
  if (current !== null) return current

  const previousKey = draftKey(target.conversationId ?? sessionKey(target))
  const previous = localStorage.getItem(previousKey)
  if (previous === null) return ''
  localStorage.setItem(key, previous)
  localStorage.removeItem(previousKey)
  return previous
}

export function writeComposerDraft(key: string, text: string) {
  if (text) localStorage.setItem(draftKey(key), text)
  else localStorage.removeItem(draftKey(key))
}

/** Returns the text of a rewound message to its own composer. */
export function fillComposer(target: Target, text: string, focus = true) {
  const key = composerKey(target)
  writeComposerDraft(key, text)
  composerFills.dispatchEvent(new CustomEvent(key, { detail: { text, focus } }))
}

/** Adds a mention to the end of the targeted session's draft. */
export function appendToComposer(target: Target, text: string) {
  const draft = readComposerDraft(target)
  fillComposer(target, draft && !/\s$/.test(draft) ? `${draft} ${text} ` : `${draft}${text} `)
}

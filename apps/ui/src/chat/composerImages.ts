import { useSyncExternalStore } from 'react'
import type { Target } from '@mirai/contracts'
import { composerKey } from './composerTarget'
import type { DraftImage } from './Attachments'

type Draft = {target:Target; images:DraftImage[]; sending:DraftImage[][]}
const drafts = new Map<string,Draft>()
const changes = new EventTarget()
const empty:DraftImage[] = []

export function composerImages(target:Target) {
  return drafts.get(composerKey(target))?.images ?? empty
}

export function useComposerImages(target:Target) {
  const key = composerKey(target)
  return useSyncExternalStore(listener => {
    changes.addEventListener(key,listener)
    return () => changes.removeEventListener(key,listener)
  }, () => composerImages(target))
}

function publish(key:string,draft:Draft) {
  if (draft.images.length || draft.sending.length) drafts.set(key,draft)
  else drafts.delete(key)
  changes.dispatchEvent(new Event(key))
}

export function setComposerImages(target:Target, images:DraftImage[]) {
  const key = composerKey(target)
  publish(key,{target,images,sending:drafts.get(key)?.sending ?? []})
}

export function takeComposerImages(target:Target) {
  const key = composerKey(target)
  const draft = drafts.get(key)
  // Each send owns its images until the command returns. Even empty batches have distinct identities.
  const sent = draft?.images.slice() ?? []
  publish(key,{target,images:empty,sending:[...(draft?.sending ?? []),sent]})
  return sent
}

export function finishComposerImages(target:Target,sent:DraftImage[],success:boolean) {
  const key = composerKey(target)
  const draft = drafts.get(key)
  if (!draft?.sending.includes(sent)) return false
  if (success) for (const image of sent) URL.revokeObjectURL(image.url)
  publish(key,{target,images:success ? draft.images : [...sent,...draft.images],sending:draft.sending.filter(batch=>batch!==sent)})
  return true
}

export function discardComposerImages(matches:(target:Target)=>boolean) {
  for (const [key,draft] of drafts) {
    if (!matches(draft.target)) continue
    for (const image of [...draft.images,...draft.sending.flat()]) URL.revokeObjectURL(image.url)
    drafts.delete(key)
    changes.dispatchEvent(new Event(key))
  }
}

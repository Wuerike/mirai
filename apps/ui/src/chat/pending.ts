import { useEffect, useSyncExternalStore } from 'react'
import { errorFields, type Command, type Event } from '@mirai/contracts'

const empty: Event[] = []
const conversations = new Map<string, Event[]>()
const listeners = new Set<() => void>()
const subscribe = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn) } }
let sequence = 0

function update(key: string, events: Event[]) {
  if (events.length) conversations.set(key, events)
  else conversations.delete(key)
  for (const notify of listeners) notify()
}

/** The operation ID survives IPC and identifies both the accepted message and a queue receipt. */
export function sending(key: string, request: Command) {
  const previous = conversations.get(key) ?? empty
  const text = request.payload.text
  update(key, [...previous.filter(e => !(e.payload.failed && e.payload.text === text)), {
    sequence: --sequence, operationId: request.operationId, target: request.target, kind: 'chat.message',
    payload: { role: 'user', text, at: Date.now(), pending: true },
  }])
}

export function sendFailed(key: string, id: string, reason: unknown) {
  const previous = conversations.get(key)
  const {error,issue}=errorFields(reason)
  if (previous) update(key, previous.map(e => e.operationId === id ? { ...e, payload: { ...e.payload, pending: false, failed:error,issue } } : e))
}

export function sendRedirected(key:string,id:string) {
  const pending=conversations.get(key)
  if(pending)update(key,pending.filter(event=>event.operationId!==id))
}

export function usePendingMessages(key: string, events: Event[]) {
  const pending = useSyncExternalStore(subscribe, () => conversations.get(key) ?? empty)
  const receipts = new Set(events.filter(e => e.kind === 'queue.updated' || e.kind === 'chat.message').map(e => e.operationId))
  const visible = pending.filter(e => !receipts.has(e.operationId))
  useEffect(() => {
    if (pending.length !== visible.length && conversations.get(key) === pending) update(key, visible)
  }, [key, pending, visible])
  return visible.length ? [...events, ...visible] : events
}

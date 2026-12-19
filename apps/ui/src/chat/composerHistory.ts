import { isRecord, type Event } from '@mirai/contracts'

/** Reconstruct submissions in chronological order, including accepted queued prompts.
 * A queue receipt and its eventual user message share an operation ID. */
export function promptHistory(events: readonly Event[]) {
  const prompts = new Map<string, string>()
  const queued = new Set<string>()
  for (const event of events) {
    const p = event.payload
    if (event.kind === 'chat.message' && p.role === 'user' && !p.handoffId &&
        p.source !== 'terminal' && !p.pending && !p.failed && typeof p.text === 'string') {
      prompts.set(event.operationId, p.text)
    }
    if (event.kind === 'queue.updated' && Array.isArray(p.items)) {
      for (const item of p.items.filter(isRecord)) {
        if (typeof item.id !== 'string' || queued.has(item.id)) continue
        queued.add(item.id)
        if (!item.sender && typeof item.text === 'string') prompts.set(event.operationId, item.text)
      }
    }
  }
  return [...prompts.values()].filter(text => text.trim())
}

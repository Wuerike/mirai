// Streamed text goes to the log only up to the last closed Markdown block (T3 assistantStreaming.ts).
const gap = 400, idle = 800
const fence = /^\s*(`{3,}|~{3,})(.*)$/
const heading = /^ {0,3}#{1,6}(\s|$)/
const listItem = /^\s*(?:[-*+]|\d{1,9}[.)])\s/

/** End of the last closed block: blank line outside a fence, ATX heading, list item, closed fence. 0 when none. */
export function readyBoundary(text: string): number {
  const lines = text.split('\n')
  let ready = 0, start = 0, open: string | undefined
  lines.forEach((line, i) => {
    const complete = i < lines.length - 1, end = start + line.length + 1
    if (open) {
      const close = complete && fence.exec(line)
      if (close && close[1][0] === open[0] && close[1].length >= open.length && !close[2].trim()) { open = undefined; ready = end }
    } else if (!line.trim()) { if (complete) ready = end }
    else if (heading.test(line)) ready = complete ? end : /^ {0,3}#{1,6}\s/.test(line) ? start : ready
    else {
      if (listItem.test(line)) ready = start
      // A backtick in the info string makes it inline code ("```npm test``` runs"). Fences may open inside a list item.
      const opening = complete && fence.exec(line.replace(listItem, ''))
      if (opening && !(opening[1][0] === '`' && opening[2].includes('`'))) { open = opening[1]; ready = start }
    }
    start = end
  })
  return ready
}

export interface Release { released: number; at: number; seen: number; changed: number }

/** Releases up to the ready boundary at most every 400 ms; after 800 ms without growth, releases everything. */
export function planRelease(state: Release | undefined, text: string, now: number): { release?: string; state: Release } {
  const previous = state ?? { released: 0, at: -Infinity, seen: 0, changed: now }
  const next = { ...previous, seen: text.length, changed: text.length !== previous.seen ? now : previous.changed }
  if (next.released >= text.length) return { state: next }
  const quiet = now - next.changed >= idle
  if (!quiet && now - next.at < gap) return { state: next }
  const end = quiet ? text.length : readyBoundary(text)
  if (end <= next.released) return { state: next }
  return { release: text.slice(0, end), state: { ...next, released: end, at: now } }
}

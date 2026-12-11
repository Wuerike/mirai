import type { CSSProperties } from 'react'

export interface AnsiSpan { text: string; style?: CSSProperties }

/** Styled spans kept before the rest of the output turns into plain text. */
const maxSpans = 2000
const palette = ['#2e3238', '#e06c75', '#81b88b', '#d7ba7d', '#6cb6ff', '#c678dd', '#56b6c2', '#c8ccd2',
  '#6b717a', '#f28b82', '#a9d9bf', '#e5c07b', '#8cc8ff', '#d7a3e8', '#7fd3dc', '#ecedef']
// CSI with its final byte, OSC up to BEL or ST, other two-byte escapes, carriage return, newline, plain text.
const ESC = '\x1b', BEL = '\x07'
const tokens = new RegExp(`${ESC}\\[([0-?]*)[ -/]*([@-~])|${ESC}\\][^${BEL}${ESC}]*(?:${BEL}|${ESC}\\\\)?|${ESC}[ -/]*[0-~]?|(\\r)|(\\n)|([^${ESC}\\r\\n]+)`, 'g')
/** A CSI sequence with no final byte at the very end. */
const cutCsi = new RegExp(`${ESC}\\[[0-?]*[ -/]*$`)

interface Pen { bold?: boolean; dim?: boolean; italic?: boolean; underline?: boolean; inverse?: boolean; fg?: string; bg?: string }

function color256(n: number) {
  if (n < 16) return palette[n]
  if (n >= 232) { const v = 8 + (n - 232) * 10; return `rgb(${v},${v},${v})` }
  const c = n - 16, level = (v: number) => (v ? 55 + v * 40 : 0)
  return `rgb(${level(Math.floor(c / 36))},${level(Math.floor(c / 6) % 6)},${level(c % 6)})`
}

/** Applies SGR parameters: reset, bold, dim, italic, underline, inverse, 16/256/truecolor. */
function sgr(pen: Pen, params: number[]): Pen {
  const next = { ...pen }
  for (let i = 0; i < params.length; i++) {
    const code = params[i]
    if (code === 0) for (const key of Object.keys(next)) delete next[key as keyof Pen]
    else if (code === 1) next.bold = true
    else if (code === 2) next.dim = true
    else if (code === 3) next.italic = true
    else if (code === 4) next.underline = true
    else if (code === 7) next.inverse = true
    else if (code === 22) next.bold = next.dim = false
    else if (code === 23) next.italic = false
    else if (code === 24) next.underline = false
    else if (code === 27) next.inverse = false
    else if (code >= 30 && code <= 37) next.fg = palette[code - 30]
    else if (code >= 90 && code <= 97) next.fg = palette[code - 82]
    else if (code >= 40 && code <= 47) next.bg = palette[code - 40]
    else if (code >= 100 && code <= 107) next.bg = palette[code - 92]
    else if (code === 39) next.fg = undefined
    else if (code === 49) next.bg = undefined
    else if (code === 38 || code === 48 || code === 58) {
      let value: string | undefined
      if (params[i + 1] === 5) { value = params[i + 2] <= 255 ? color256(params[i + 2]) : undefined; i += 2 }
      else if (params[i + 1] === 2) { value = `rgb(${params[i + 2] & 255},${params[i + 3] & 255},${params[i + 4] & 255})`; i += 4 }
      if (code === 38) next.fg = value
      if (code === 48) next.bg = value
    }
  }
  return next
}

function style(pen: Pen): CSSProperties | undefined {
  const [fg, bg] = pen.inverse ? [pen.bg ?? 'var(--code)', pen.fg ?? palette[7]] : [pen.fg, pen.bg]
  const css: CSSProperties = { ...(fg ? { color: fg } : {}), ...(bg ? { backgroundColor: bg } : {}), ...(pen.bold ? { fontWeight: 600 } : {}),
    ...(pen.dim ? { opacity: .65 } : {}), ...(pen.italic ? { fontStyle: 'italic' } : {}), ...(pen.underline ? { textDecoration: 'underline' } : {}) }
  return Object.keys(css).length ? css : undefined
}

/**
 * Terminal output as styled spans, on a minimal screen: SGR colors, `\r` moves back to the start of
 * the line so the next write overwrites it, `\x1b[K` erases, other sequences are dropped.
 * A sequence cut at the end is dropped. After 2.000 spans the rest is plain text.
 */
export function ansiSpans(text: string): AnsiSpan[] {
  if (!text.includes(ESC) && !text.includes('\r')) return [{ text }]
  const pens: (CSSProperties | undefined)[] = [undefined], keys = new Map<string, number>([['{}', 0]])
  let pen: Pen = {}, penId = 0
  const lines: { chars: string[]; pens: number[] }[] = []
  let line = { chars: [] as string[], pens: [] as number[] }, col = 0
  // Output cut at a size limit can end inside a CSI sequence: that part is dropped, not shown.
  const whole = text.replaceAll('\r\n', '\n').replace(cutCsi, '')
  for (const [, params, final, cr, nl, plain] of whole.matchAll(tokens)) {
    if (plain !== undefined) {
      for (const ch of plain) { line.chars[col] = ch; line.pens[col] = penId; col++ }
    } else if (cr) col = 0
    else if (nl) { lines.push(line); line = { chars: [], pens: [] }; col = 0 }
    else if (final === 'm') {
      pen = sgr(pen, params ? params.split(/[;:]/).map(p => Number(p) || 0) : [0])
      const key = JSON.stringify(pen)
      const known = keys.get(key)
      penId = known ?? pens.push(style(pen)) - 1
      if (known === undefined) keys.set(key, penId)
    } else if (final === 'K') {
      const mode = Number(params) || 0
      if (mode === 0) { line.chars.length = Math.min(line.chars.length, col); line.pens.length = line.chars.length }
      else if (mode === 1) for (let i = 0; i <= col && i < line.chars.length; i++) { line.chars[i] = ' '; line.pens[i] = 0 }
      else { line.chars = []; line.pens = [] }
    }
  }
  lines.push(line)
  const spans: AnsiSpan[] = []
  let run = '', runPen = 0, capped = false
  const flush = () => { if (run) spans.push(pens[runPen] ? { text: run, style: pens[runPen] } : { text: run }); run = '' }
  for (const [index, { chars, pens: cells }] of lines.entries()) {
    for (let i = 0; i < chars.length; i++) {
      const id = cells[i] ?? 0
      if (id !== runPen && !capped) {
        flush()
        // Past the cap the rest goes as one plain span.
        capped = spans.length >= maxSpans
        runPen = capped ? 0 : id
      }
      run += chars[i] ?? ' '
    }
    if (index < lines.length - 1) run += '\n'
  }
  flush()
  return spans
}

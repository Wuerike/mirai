import { toolPath, type ToolItem } from './labels'

/** `words`: on a removed line paired with an added one, its pieces and whether each changed. */
export interface DiffLine { kind: '+' | '-' | ' '; text: string; noNewline?: boolean; words?: { text: string; changed: boolean }[] }
/** `replaced`: a whole file written over one whose content is not known, so nothing can be shown as removed. */
export interface ToolDiff { blocks: PatchBlock[]; path: string; added: number; removed: number; lines: DiffLine[]; replaced?: boolean }

const editTools = ['Edit', 'MultiEdit', 'Write', 'mcp__mirai__mirai_file']
export type DiffMode = 'unified' | 'split'
interface Hunk { kind: 'hunk'; oldStart?: number; newStart?: number; lines: DiffLine[] }
type Note = { kind: 'meta'; text: string } | { kind: 'gap'; text: string }
export type PatchBlock = Hunk | Note
export interface DiffCell extends DiffLine { oldNumber?: number; newNumber?: number }
export type PatchRow = Note | { kind: 'line'; cells: (DiffCell | null)[] }

const record = (value: unknown) => (typeof value === 'object' && value !== null ? value as Record<string, unknown> : {})
const text = (value: unknown) => (typeof value === 'string' ? value : '')
const split = (value: string) => (value ? value.replace(/\n$/, '').split('\n') : [])
const position = (v: unknown) => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0 ? v : undefined
const patchLine = (line: string): DiffLine => ({ kind: line[0] as DiffLine['kind'], text: line.slice(1) })

/** Git uses the previous line number as the anchor of an empty range. */
function rangeStart(start: number | undefined, empty: boolean) {
  return start === undefined ? undefined : start + Number(empty)
}

function fromPatch(patch: unknown): Hunk[] | undefined {
  if (!Array.isArray(patch) || !patch.length) return undefined
  return patch.map(raw => {
    const h = record(raw)
    const lines = (Array.isArray(h.lines) ? h.lines : []).map(text).filter(line => /^[-+ ]/.test(line)).map(patchLine)
    return {kind:'hunk', oldStart:rangeStart(position(h.oldStart), lines.every(l=>l.kind==='+')),
      newStart:rangeStart(position(h.newStart), lines.every(l=>l.kind==='-')), lines:pairWords(lines)}
  })
}

/** Keep Git's metadata (including rename-only and binary patches) separate from source lines. */
export function parseGitPatch(patch: string): PatchBlock[] {
  const blocks: PatchBlock[] = []
  let hunk: Hunk | undefined
  let remainingOld = 0, remainingNew = 0
  for (const raw of split(patch)) {
    const header = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/.exec(raw)
    if (header) {
      remainingOld = Number(header[2] ?? 1)
      remainingNew = Number(header[4] ?? 1)
      hunk = {kind:'hunk', oldStart:rangeStart(Number(header[1]),remainingOld===0),
        newStart:rangeStart(Number(header[3]),remainingNew===0), lines:[]}
      blocks.push(hunk)
    } else if (hunk && (remainingOld || remainingNew) && /^[-+ ]/.test(raw)) {
      const line = patchLine(raw)
      hunk.lines.push(line)
      if (line.kind !== '+') remainingOld--
      if (line.kind !== '-') remainingNew--
    } else if (raw.startsWith('\\ ') && hunk) {
      // A newline marker belongs to the previous side, even between removed and added lines.
      const last = hunk.lines.at(-1)
      if (last) last.noNewline = true
    } else {
      hunk = undefined
      blocks.push({kind:'meta',text:raw})
    }
  }
  return blocks
}

export function projectPatch(blocks: PatchBlock[], mode: DiffMode): PatchRow[] {
  const rows: PatchRow[] = []
  let oldEnd: number | undefined = 1, newEnd: number | undefined = 1
  let previous = false
  for (const block of blocks) {
    if (block.kind !== 'hunk') {
      rows.push(block)
      if (/^diff /.test(block.text)) { oldEnd = newEnd = 1; previous = false }
      continue
    }
    let old = block.oldStart, next = block.newStart
    const omitted = old !== undefined && oldEnd !== undefined ? old - oldEnd :
      next !== undefined && newEnd !== undefined ? next - newEnd : undefined
    if (omitted !== undefined && omitted > 0) rows.push({kind:'gap',text:omitted === 1 ? '1 linha omitida' : `${omitted} linhas omitidas`})
    else if (previous && omitted === undefined) rows.push({kind:'gap',text:'Intervalo omitido'})
    const removed: DiffCell[] = [], added: DiffCell[] = []
    const flush = () => {
      for (let i=0;i<Math.max(removed.length,added.length);i++) rows.push({kind:'line',cells:[removed[i] ?? null, added[i] ?? null]})
      removed.length = added.length = 0
    }
    for (const line of block.lines) {
      const cell: DiffCell = {...line}
      if (line.kind !== '+' && old !== undefined) cell.oldNumber = old++
      if (line.kind !== '-' && next !== undefined) cell.newNumber = next++
      if (mode === 'unified') rows.push({kind:'line',cells:[cell]})
      else if (line.kind === '-') { if (added.length) flush(); removed.push(cell) }
      else if (line.kind === '+') added.push(cell)
      else {
        flush()
        rows.push({kind:'line',cells:[{...cell,newNumber:undefined},{...cell,oldNumber:undefined}]})
      }
    }
    flush()
    oldEnd = old; newEnd = next; previous = true
  }
  return rows
}

/** Whether mirai_file answered that the write replaced an existing file. */
function replacedFile(output: unknown) {
  try { return record(JSON.parse(text(output))).replaced === true } catch { return false }
}

/** Line diff by longest common subsequence. */
function lineDiff(before: string, after: string): DiffLine[] {
  const a = split(before), b = split(after)
  // ponytail: quadratic table; past 4 million cells it shows the old text removed and the new added.
  if (a.length * b.length > 4_000_000) return [...a.map(t => ({ kind: '-' as const, text: t })), ...b.map(t => ({ kind: '+' as const, text: t }))]
  const table = Array.from({ length: a.length + 1 }, () => new Uint32Array(b.length + 1))
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--)
    table[i][j] = a[i] === b[j] ? table[i + 1][j + 1] + 1 : Math.max(table[i + 1][j], table[i][j + 1])
  const lines: DiffLine[] = []
  let i = 0, j = 0
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) { lines.push({ kind: ' ', text: a[i] }); i++; j++ }
    else if (i < a.length && (j === b.length || table[i + 1][j] >= table[i][j + 1])) lines.push({ kind: '-', text: a[i++] })
    else lines.push({ kind: '+', text: b[j++] })
  }
  return lines
}

const tokens = (line: string) => line.match(/\s+|[\p{L}\p{N}_]+|[^\s\p{L}\p{N}_]/gu) ?? []
/** Longest common subsequence of tokens; pieces next to each other with the same flag are joined. */
function wordDiff(before: string, after: string) {
  const a = tokens(before), b = tokens(after)
  // ponytail: O(n·m) per line pair, capped by the 500-character limit of the caller.
  const table = Array.from({ length: a.length + 1 }, () => new Uint16Array(b.length + 1))
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--)
    table[i][j] = a[i] === b[j] ? table[i + 1][j + 1] + 1 : Math.max(table[i + 1][j], table[i][j + 1])
  const old: NonNullable<DiffLine['words']> = [], now: NonNullable<DiffLine['words']> = []
  const push = (into: typeof old, text: string, changed: boolean) => {
    const last = into.at(-1)
    if (last?.changed === changed) last.text += text
    else into.push({ text, changed })
  }
  let i = 0, j = 0
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) { push(old, a[i++], false); push(now, b[j++], false) }
    else if (i < a.length && (j === b.length || table[i + 1][j] >= table[i][j + 1])) push(old, a[i++], true)
    else push(now, b[j++], true)
  }
  return [old, now]
}

/**
 * Inside a stretch of removed lines followed by added ones, the first removed pairs with the first added and so on;
 * pairs of up to 500 characters get the words that changed. Lines left over stay marked whole.
 */
function pairWords(lines: DiffLine[]): DiffLine[] {
  const out = lines.slice()
  for (let i = 0; i < out.length;) {
    if (out[i].kind !== '-') { i++; continue }
    let removed = i
    while (removed < out.length && out[removed].kind === '-') removed++
    let added = removed
    while (added < out.length && out[added].kind === '+') added++
    for (let k = 0; k < Math.min(removed - i, added - removed); k++) {
      const before = out[i + k], after = out[removed + k]
      if (before.text.length > 500 || after.text.length > 500) continue
      const [old, now] = wordDiff(before.text, after.text)
      out[i + k] = { ...before, words: old }
      out[removed + k] = { ...after, words: now }
    }
    i = added
  }
  return out
}

/** What an edit tool changed: Claude's patch when it sent one, otherwise derived from the call's arguments. */
export function toolDiff(item: Pick<ToolItem, 'name' | 'input' | 'patch' | 'before' | 'output'>): ToolDiff | undefined {
  if (!editTools.includes(item.name)) return undefined
  const input = record(item.input)
  if (item.name === 'mcp__mirai__mirai_file' && input.operation !== 'write') return undefined
  const edit = (value: unknown): Hunk => ({kind:'hunk', lines:pairWords(lineDiff(text(record(value).old_string), text(record(value).new_string)))})
  const blocks = fromPatch(item.patch) ?? (item.name === 'Edit' ? [edit(input)] :
    item.name === 'MultiEdit' ? (Array.isArray(input.edits) ? input.edits.map(edit) : []) :
    [{kind:'hunk' as const, oldStart:1, newStart:1, lines:item.before !== undefined
      ? pairWords(lineDiff(item.before,text(input.content))) : split(text(input.content)).map(t=>({kind:'+' as const,text:t}))}])
  const lines = blocks.flatMap(h=>h.lines)
  const replaced = !item.patch && item.before === undefined && item.name === 'mcp__mirai__mirai_file' && replacedFile(item.output)
  return { path: toolPath(item) ?? '', blocks, lines, added: lines.filter(l => l.kind === '+').length, removed: lines.filter(l => l.kind === '-').length,
    ...(replaced ? { replaced } : {}) }
}

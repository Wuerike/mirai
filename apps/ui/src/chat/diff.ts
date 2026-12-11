import { toolPath, type ToolItem } from './labels'

/** `words`: on a removed line paired with an added one, its pieces and whether each changed. */
export interface DiffLine { kind: '+' | '-' | ' '; text: string; words?: { text: string; changed: boolean }[] }
/** `replaced`: a whole file written over one whose content is not known, so nothing can be shown as removed. */
export interface ToolDiff { path: string; added: number; removed: number; lines: DiffLine[]; replaced?: boolean }

const editTools = ['Edit', 'MultiEdit', 'Write', 'mcp__mirai__mirai_file']
/** Between hunks or edits that are not next to each other. */
const gap: DiffLine = { kind: ' ', text: '⋯' }

const record = (value: unknown) => (typeof value === 'object' && value !== null ? value as Record<string, unknown> : {})
const text = (value: unknown) => (typeof value === 'string' ? value : '')
const split = (value: string) => (value ? value.replace(/\n$/, '').split('\n') : [])

/** Lines of Claude's structuredPatch: hunks whose lines start with "+", "-" or " ". */
function fromPatch(patch: unknown): DiffLine[] | undefined {
  if (!Array.isArray(patch) || !patch.length) return undefined
  return patch.flatMap((hunk, index) => {
    const lines = (Array.isArray(record(hunk).lines) ? record(hunk).lines as unknown[] : []).map(text)
      .filter(line => /^[-+ ]/.test(line)).map(line => ({ kind: line[0] as DiffLine['kind'], text: line.slice(1) }))
    return index ? [gap, ...lines] : lines
  })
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
  const lines = pairWords(fromPatch(item.patch)
    ?? (item.name === 'Edit' ? lineDiff(text(input.old_string), text(input.new_string))
      : item.name === 'MultiEdit' ? (Array.isArray(input.edits) ? input.edits : []).flatMap((edit, index) => {
        const lines = lineDiff(text(record(edit).old_string), text(record(edit).new_string))
        return index ? [gap, ...lines] : lines
      })
      // A whole file written (Write, mirai_file): against what it replaced when Mirai kept it, otherwise every line added.
      : item.before !== undefined ? lineDiff(item.before, text(input.content))
      : split(text(input.content)).map(t => ({ kind: '+' as const, text: t }))))
  const replaced = !item.patch && item.before === undefined && item.name === 'mcp__mirai__mirai_file' && replacedFile(item.output)
  return { path: toolPath(item) ?? '', lines, added: lines.filter(l => l.kind === '+').length, removed: lines.filter(l => l.kind === '-').length,
    ...(replaced ? { replaced } : {}) }
}

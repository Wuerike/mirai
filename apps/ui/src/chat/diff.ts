import { toolPath, type ToolItem } from './labels'

export interface DiffLine { kind: '+' | '-' | ' '; text: string }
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

/** What an edit tool changed: Claude's patch when it sent one, otherwise derived from the call's arguments. */
export function toolDiff(item: Pick<ToolItem, 'name' | 'input' | 'patch' | 'before' | 'output'>): ToolDiff | undefined {
  if (!editTools.includes(item.name)) return undefined
  const input = record(item.input)
  if (item.name === 'mcp__mirai__mirai_file' && input.operation !== 'write') return undefined
  const lines = fromPatch(item.patch)
    ?? (item.name === 'Edit' ? lineDiff(text(input.old_string), text(input.new_string))
      : item.name === 'MultiEdit' ? (Array.isArray(input.edits) ? input.edits : []).flatMap((edit, index) => {
        const lines = lineDiff(text(record(edit).old_string), text(record(edit).new_string))
        return index ? [gap, ...lines] : lines
      })
      // A whole file written (Write, mirai_file): against what it replaced when Mirai kept it, otherwise every line added.
      : item.before !== undefined ? lineDiff(item.before, text(input.content))
      : split(text(input.content)).map(t => ({ kind: '+' as const, text: t })))
  const replaced = !item.patch && item.before === undefined && item.name === 'mcp__mirai__mirai_file' && replacedFile(item.output)
  return { path: toolPath(item) ?? '', lines, added: lines.filter(l => l.kind === '+').length, removed: lines.filter(l => l.kind === '-').length,
    ...(replaced ? { replaced } : {}) }
}

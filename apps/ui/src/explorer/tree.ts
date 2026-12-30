import { formats } from '../ui/format'
/** The explorer's rules: order, projection to rows, reveal, selection, keyboard and search. Pure, so tests reach them. */

export interface Entry { name: string; directory: boolean; identity?:string }
/** What a folder's read left: its entries, or the error to show in their place. */
export interface Folder { entries?: Entry[]; error?: string }
export type Cache = Record<string, Folder>

export type Row =
  | { kind: 'entry'; path: string; name: string; directory: boolean; depth: number; expanded: boolean; loading: boolean }
  | { kind: 'error'; path: string; message: string; depth: number }
  | { kind: 'input'; path: string; parent: string; mode: 'file' | 'folder' | 'rename'; name: string; depth: number }

/** Inline name field: a new item inside `parent`, or the rename of `path`. */
export type Input = { mode: 'file' | 'folder'; parent: string } | { mode: 'rename'; path: string }

/** Folders first; inside each group by name, without telling capitals apart. */
export function sortEntries(entries: readonly Entry[]) {
  const { collator } = formats()
  return [...entries].sort((a, b) => Number(b.directory) - Number(a.directory) || collator.compare(a.name, b.name) || (a.name < b.name ? -1 : 1))
}

export const joinPath = (folder: string, name: string) => folder ? `${folder}/${name}` : name
export const parentPath = (path: string) => path.split('/').slice(0, -1).join('/')
export const baseName = (path: string) => path.split('/').at(-1) ?? ''

/** Recreate missing directory entries from Git without adding them to the disk cache. */
export function withDeletedPaths(cache: Cache, paths: Iterable<string>): Cache {
  const merged = { ...cache }
  for (const path of paths) {
    let folder = ''
    const parts = path.split('/')
    for (const [index, name] of parts.entries()) {
      const entries = merged[folder]?.entries ?? []
      if (!entries.some(entry => entry.name === name))
        merged[folder] = { entries: [...entries, { name, directory: index < parts.length - 1 }] }
      folder = joinPath(folder, name)
    }
  }
  return merged
}

/** The rows a person sees: each folder's children only while it is expanded, depth by depth, with the name field where it goes. */
export function projectRows(cache: Cache, expanded: ReadonlySet<string>, input?: Input, root = ''): Row[] {
  const rows: Row[] = []
  const field = (parent: string, depth: number) => {
    if (input && input.mode !== 'rename' && input.parent === parent)
      rows.push({ kind: 'input', path: joinPath(parent, '\0new'), parent, mode: input.mode, name: '', depth })
  }
  const walk = (folder: string, depth: number) => {
    const read = cache[folder]
    if (read?.error) { rows.push({ kind: 'error', path: `${folder}\0error`, message: read.error, depth }); return }
    field(folder, depth)
    if(input?.mode==='rename'&&parentPath(input.path)===folder&&!read?.entries?.some(entry=>entry.name===baseName(input.path))){
      rows.push({kind:'input',path:input.path,parent:folder,mode:'rename',name:baseName(input.path),depth})
    }
    for (const entry of sortEntries(read?.entries ?? [])) {
      const path = joinPath(folder, entry.name)
      if (input?.mode === 'rename' && input.path === path) {
        rows.push({ kind: 'input', path, parent: folder, mode: 'rename', name: entry.name, depth })
        continue
      }
      const open = entry.directory && expanded.has(path)
      rows.push({ kind: 'entry', path, name: entry.name, directory: entry.directory, depth, expanded: open, loading: open && !cache[path] })
      if (open) walk(path, depth + 1)
    }
  }
  walk(root, 0)
  return rows
}

/** The folders to expand so `file` shows: "a/b/c.ts" -> ["a", "a/b"]. */
export function ancestors(file: string) {
  const parts = file.split('/')
  return parts.slice(1).map((_, i) => parts.slice(0, i + 1).join('/'))
}

/** What a key does in the tree, given the selected row. */
export type KeyAction = { kind: 'move'; index: number } | { kind: 'expand'; path: string } | { kind: 'collapse'; path: string } | { kind: 'open'; path: string }

export function treeKey(key: string, index: number, rows: readonly Row[]): KeyAction | undefined {
  if (!rows.length) return undefined
  const last = rows.length - 1, at = Math.min(Math.max(index, 0), last), row = rows[at]
  if (key === 'ArrowDown') return { kind: 'move', index: index < 0 ? 0 : Math.min(at + 1, last) }
  if (key === 'ArrowUp') return { kind: 'move', index: index < 0 ? 0 : Math.max(at - 1, 0) }
  if (key === 'Home') return { kind: 'move', index: 0 }
  if (key === 'End') return { kind: 'move', index: last }
  if (index < 0 || row.kind !== 'entry') return undefined
  if (key === 'ArrowRight') {
    if (!row.directory) return undefined
    return row.expanded ? (rows[at + 1]?.depth === row.depth + 1 ? { kind: 'move', index: at + 1 } : undefined) : { kind: 'expand', path: row.path }
  }
  if (key === 'ArrowLeft') {
    if (row.directory && row.expanded) return { kind: 'collapse', path: row.path }
    for (let i = at - 1; i >= 0; i--) if (rows[i].depth < row.depth) return { kind: 'move', index: i }
    return undefined
  }
  if (key === 'Enter') return row.directory ? (row.expanded ? { kind: 'collapse', path: row.path } : { kind: 'expand', path: row.path }) : { kind: 'open', path: row.path }
  return undefined
}

/** Selected paths after a click: alone, toggled with Ctrl, or the range from the anchor with Shift. */
export function selectRows(current: { paths: string[]; anchor?: string }, path: string, mode: 'replace' | 'toggle' | 'range', rows: readonly Row[]) {
  if (mode === 'toggle') {
    const paths = current.paths.includes(path) ? current.paths.filter(p => p !== path) : [...current.paths, path]
    return { paths, anchor: path }
  }
  if (mode === 'range' && current.anchor) {
    const order = rows.filter(r => r.kind === 'entry').map(r => r.path)
    const from = order.indexOf(current.anchor), to = order.indexOf(path)
    if (from >= 0 && to >= 0) return { paths: order.slice(Math.min(from, to), Math.max(from, to) + 1), anchor: current.anchor }
  }
  return { paths: [path], anchor: path }
}

/** Files whose path contains the text, without telling capitals apart, shortest path first, at most `limit`. */
export function searchFiles(files: readonly string[], query: string, limit = 200) {
  const term = query.trim().toLowerCase()
  if (!term) return []
  const rank = (f: string) => baseName(f).toLowerCase().includes(term) ? 0 : 1
  return files.filter(f => f.toLowerCase().includes(term))
    .sort((a, b) => rank(a) - rank(b) || a.length - b.length || a.localeCompare(b))
    .slice(0, limit)
}

/** Paths as the clipboard takes them: one line each, absolute or relative to the scope's root. */
export function clipboardPaths(paths: readonly string[], root: string, mode: 'absolute' | 'relative') {
  return paths.map(p => mode === 'relative' ? p : (p ? `${root.replace(/\/+$/, '')}/${p}` : root)).join('\n')
}

/** The row a typed prefix goes to: the next entry after `from` whose name starts with it, wrapping around; -1 when none. */
export function typeahead(rows: readonly Row[], from: number, prefix: string) {
  const term = prefix.toLowerCase()
  if (!term || !rows.length) return -1
  // A repeated single letter steps to the next match; a longer prefix may stay on the current row.
  const start = term.length > 1 && from >= 0 ? from : from + 1
  for (let i = 0; i < rows.length; i++) {
    const at = (start + i + rows.length) % rows.length, row = rows[at]
    if (row.kind === 'entry' && row.name.toLowerCase().startsWith(term)) return at
  }
  return -1
}

export type FileKind = 'code' | 'text' | 'data' | 'image' | 'file'
const kinds: Record<Exclude<FileKind, 'file'>, string[]> = {
  code: ['ts', 'tsx', 'js', 'jsx', 'mjs', 'cjs', 'py', 'go', 'rs', 'java', 'kt', 'cs', 'rb', 'php', 'c', 'h', 'cpp', 'hpp', 'swift', 'sh', 'bash', 'zsh', 'sql', 'css', 'scss', 'html', 'vue', 'svelte', 'lua'],
  text: ['md', 'mdx', 'txt', 'rst', 'adoc', 'log'],
  data: ['json', 'jsonc', 'yaml', 'yml', 'toml', 'xml', 'csv', 'ini', 'env', 'lock', 'conf'],
  image: ['png', 'jpg', 'jpeg', 'gif', 'svg', 'webp', 'ico', 'avif', 'bmp'],
}
/** The icon family of a file by its extension; dotfiles like `.env` count by their name. */
export function fileKind(name: string): FileKind {
  const lower = name.toLowerCase(), dot = lower.lastIndexOf('.')
  const ext = dot >= 0 ? lower.slice(dot + 1) : ''
  if (lower === 'dockerfile' || lower === 'makefile') return 'code'
  for (const [kind, list] of Object.entries(kinds) as [Exclude<FileKind, 'file'>, string[]][]) if (list.includes(ext)) return kind
  return 'file'
}

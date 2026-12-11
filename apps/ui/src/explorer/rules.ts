import type { Status, Target, WorkspaceTab } from '@mirai/contracts'
import { isInside } from '@mirai/contracts'

/* ---------- Scope and layout ---------- */

/** What the explorer shows: the activity's own folder, or one project's checkout. */
export type Scope = { kind: 'activity' } | { kind: 'project'; projectId: string }
export interface SavedView { scope: Scope; expanded: Record<string, string[]>; tab: 'files' | 'changes' | 'checks' }
type Storage = Pick<globalThis.Storage, 'getItem' | 'setItem'>
const viewKey = (activityId: string) => `mirai.explorer.${activityId}`
const fresh = (): SavedView => ({ scope: { kind: 'activity' }, expanded: {}, tab: 'files' })

/** The view saved for an activity; a project that left the activity falls back to the activity's own folder. */
export function readView(storage: Storage, activityId: string, projectIds: readonly string[] | undefined): SavedView {
  let saved: SavedView
  try { saved = { ...fresh(), ...JSON.parse(storage.getItem(viewKey(activityId)) ?? 'null') } } catch { saved = fresh() }
  if (!['files', 'changes', 'checks'].includes(saved.tab)) saved.tab = 'files'
  if (saved.scope?.kind === 'project' && projectIds && !projectIds.includes(saved.scope.projectId)) saved.scope = { kind: 'activity' }
  if (saved.scope?.kind !== 'project') saved.scope = { kind: 'activity' }
  return saved
}
export function writeView(storage: Storage, activityId: string, view: SavedView) {
  storage.setItem(viewKey(activityId), JSON.stringify(view))
}
export const scopeKey = (scope: Scope) => scope.kind === 'project' ? scope.projectId : ''

export const explorerWidth = { min: 240, max: 560, initial: 300 }
export const clampExplorerWidth = (value: number) => Math.round(Math.min(explorerWidth.max, Math.max(explorerWidth.min, value)))
const widthKey = 'mirai.explorer.width'
/** The saved width of the right panel, or the default one. */
export const readExplorerWidth = (storage: Pick<Storage, 'getItem'>) => clampExplorerWidth(Number(storage.getItem(widthKey)) || explorerWidth.initial)
export function saveExplorerWidth(storage: Pick<Storage, 'setItem'>, value: number) {
  const width = clampExplorerWidth(value)
  storage.setItem(widthKey, String(width))
  return width
}
/** The number on the Alterações icon: none at zero, "99+" above 99. */
export const badgeText = (count: number) => count <= 0 ? undefined : count > 99 ? '99+' : String(count)

/* ---------- Context menu ---------- */

export type MenuItem = 'newFile' | 'newFolder' | 'rename' | 'duplicate' | 'copyPath' | 'copyRelativePath' | 'mention' | 'reveal' | 'vscode' | 'trash'
export const menuLabels: Record<MenuItem, string> = {
  newFile: 'Novo arquivo', newFolder: 'Nova pasta', rename: 'Renomear', duplicate: 'Duplicar', copyPath: 'Copiar caminho',
  copyRelativePath: 'Copiar caminho relativo', mention: 'Mencionar no chat', reveal: 'Revelar no gerenciador de arquivos',
  vscode: 'Abrir no VS Code', trash: 'Excluir',
}
/** The context menu of a row (or of the empty area, `row` undefined); an archived activity keeps only what reads. */
export function menuItems(row: { directory: boolean } | undefined, archived: boolean): MenuItem[] {
  const writes = new Set<MenuItem>(['newFile', 'newFolder', 'rename', 'duplicate', 'trash'])
  const items: MenuItem[] = !row ? ['newFile', 'newFolder']
    : ['newFile', 'newFolder', 'rename', ...(row.directory ? [] : ['duplicate'] as MenuItem[]), 'copyPath', 'copyRelativePath', 'mention', 'reveal', 'vscode', 'trash']
  return archived ? items.filter(item => !writes.has(item)) : items
}

/** "@path" for the composer: relative to the session's folder, quoted when it has a space. */
export function mentionText(absolute: string, sessionCwd: string) {
  const root = sessionCwd.replace(/\/+$/, '')
  const path = root && absolute.startsWith(`${root}/`) ? absolute.slice(root.length + 1) : absolute
  return `@${path.includes(' ') ? `"${path}"` : path}`
}

/* ---------- Undo ---------- */

export interface Operation { label: string; undo: () => Promise<void>; redo: () => Promise<void> }
/** Undo and redo of the explorer's create, rename, duplicate and move, at most `limit` deep. Deleting never enters it. */
export class UndoStack {
  private past: Operation[] = []
  private future: Operation[] = []
  constructor(private limit = 50) {}
  push(op: Operation) {
    this.past.push(op)
    if (this.past.length > this.limit) this.past.shift()
    this.future = []
  }
  get size() { return this.past.length }
  async undo() {
    const op = this.past.pop()
    if (!op) return undefined
    try { await op.undo() } catch (error) { this.past.push(op); throw error }
    this.future.push(op)
    return op
  }
  async redo() {
    const op = this.future.pop()
    if (!op) return undefined
    try { await op.redo() } catch (error) { this.future.push(op); throw error }
    this.past.push(op)
    return op
  }
}
/** Undoing a created file removes it only while it is still as created (empty). */
export async function undoCreatedFile(read: () => Promise<string>, remove: () => Promise<void>) {
  if ((await read()).length) throw Error('O arquivo mudou depois de criado; desfazer foi cancelado')
  await remove()
}

/* ---------- Tabs that follow a rename or a move ---------- */

/** A file tab under `from` points under `to` after a rename or move in the same checkout; any other tab stays. */
export function retarget(tab: WorkspaceTab, target: Target, from: string, to: string): WorkspaceTab {
  if (tab.kind !== 'file' || tab.target.projectId !== target.projectId || tab.target.worktreeId !== target.worktreeId ||
    tab.target.workspaceId !== target.workspaceId || !isInside(tab.path, from) || !from) return tab
  return { ...tab, path: to + tab.path.slice(from.length) }
}

/* ---------- Git decorations and counts ---------- */

/** The letter each changed file shows in the tree, and the folders holding one. */
export function decorations(status: Pick<Status, 'staged' | 'changes' | 'conflicts'> | undefined) {
  const files = new Map<string, string>(), folders = new Set<string>()
  if (!status) return { files, folders }
  for (const change of [...status.staged, ...status.changes, ...status.conflicts]) {
    if (!files.has(change.path) || change.letter === 'C') files.set(change.path, change.letter)
    const parts = change.path.split('/')
    for (let i = 1; i < parts.length; i++) folders.add(parts.slice(0, i).join('/'))
  }
  return { files, folders }
}

/* ---------- Checks ---------- */

export type CheckState = 'failed' | 'pending' | 'success' | 'skipped'
export interface Check { name: string; status: string | null; conclusion: string | null; url: string | null; startedAt?: number; completedAt?: number }
const failed = ['FAILURE', 'TIMED_OUT', 'CANCELLED', 'ACTION_REQUIRED', 'STARTUP_FAILURE', 'ERROR']
const pendingStatus = ['QUEUED', 'IN_PROGRESS', 'PENDING', 'WAITING', 'REQUESTED', 'EXPECTED']

/** A check run's status and conclusion, or a status context's state, as one of four states. */
export function checkState({ status, conclusion }: Pick<Check, 'status' | 'conclusion'>): CheckState {
  const c = conclusion?.toUpperCase() ?? '', s = status?.toUpperCase() ?? ''
  if (failed.includes(c)) return 'failed'
  if (pendingStatus.includes(c) || pendingStatus.includes(s) || (!c && s !== 'COMPLETED')) return 'pending'
  if (c === 'SUCCESS') return 'success'
  return 'skipped'
}
const order: Record<CheckState, number> = { failed: 0, pending: 1, success: 2, skipped: 3 }
export function sortChecks<T extends Check>(checks: readonly T[]) {
  return [...checks].sort((a, b) => order[checkState(a)] - order[checkState(b)] || a.name.localeCompare(b.name))
}
export function checkSummary(checks: readonly Check[]) {
  const count = { failed: 0, pending: 0, success: 0, skipped: 0 }
  for (const check of checks) count[checkState(check)]++
  return count
}
/** The dot on the Verificações icon: red with a failure, yellow while one runs, none otherwise. */
export function checksDot(all: readonly Check[]): 'failed' | 'pending' | undefined {
  const count = checkSummary(all)
  return count.failed ? 'failed' : count.pending ? 'pending' : undefined
}
/** How long until the tab refreshes itself: 30 s while a check runs, never otherwise. */
export const checksRefresh = (checks: readonly Check[]) => checkSummary(checks).pending ? 30_000 : undefined
export const prStateLabel = (pr: { state: string; draft: boolean }) =>
  pr.state === 'MERGED' ? 'Mergeado' : pr.state === 'CLOSED' ? 'Fechado' : pr.draft ? 'Rascunho' : 'Aberto'

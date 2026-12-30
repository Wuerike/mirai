import { shortcut } from '../settings/keyboard'
import { t } from '../settings/text'
import { appError } from "@mirai/contracts"
import type { Status, Target, WorkspaceTab } from '@mirai/contracts'
import { isInside } from '@mirai/contracts'

/* ---------- Roots and layout ---------- */

/**
 * The explorer shows every folder of the activity at once, as roots of one tree: the activity's own folder (key "")
 * and each project's checkout (key: the project's id). `collapsed` holds the closed roots and groups, `expanded` each root's open folders.
 */
export interface SavedView { tab: 'files' | 'changes' | 'checks'; expanded: Record<string, string[]>; collapsed: string[]; openedProjects?: string[] }
type Storage = Pick<globalThis.Storage, 'getItem' | 'setItem'>
const viewKey = (activityId: string) => `mirai.explorer.${activityId}`
const fresh = (): SavedView => ({ tab: 'files', expanded: {}, collapsed: [] })
export const draftsKey = ''

/** The view saved for an activity; anything unreadable falls back to only the activity folder open on Arquivos. */
export function readView(storage: Pick<Storage, 'getItem'>, activityId: string,onError?:(error:unknown)=>void): SavedView {
  let saved: Partial<SavedView>
  try { saved = JSON.parse(storage.getItem(viewKey(activityId)) ?? 'null') ?? {} }
  catch(error) { onError?.(error);return fresh() }
  const view = fresh()
  if (saved.tab && ['files', 'changes', 'checks'].includes(saved.tab)) view.tab = saved.tab
  if (saved.expanded && typeof saved.expanded === 'object'&&!Array.isArray(saved.expanded)){
    const entries=Object.entries(saved.expanded)
    const valid=entries.filter(([,paths])=>Array.isArray(paths)&&paths.every(path=>typeof path==='string'))
    if(valid.length!==entries.length)onError?.(new Error())
    view.expanded=Object.fromEntries(valid)
  }
  if (Array.isArray(saved.collapsed)) view.collapsed = saved.collapsed.filter(k => typeof k === 'string')
  if (Array.isArray(saved.openedProjects)) view.openedProjects = saved.openedProjects.filter(k => typeof k === 'string')
  return view
}
export function writeView(storage: Pick<Storage, 'setItem'>, activityId: string, view: SavedView) {
  storage.setItem(viewKey(activityId), JSON.stringify(view))
}
const projectRoot = (key:string) => key !== draftsKey && !key.startsWith('changes:') && !key.startsWith('checks:')
export const rootOpen = (view:SavedView,key:string) => projectRoot(key)
  ? !!view.openedProjects?.includes(key)
  : !view.collapsed.includes(key)

/** Opens or closes one root (or group, with a prefix like "changes:"). */
export const toggleCollapsed = (view: SavedView, key: string, open?: boolean): SavedView => {
  const closed = !rootOpen(view,key), opening = open ?? closed
  if (opening === !closed) return view
  if (projectRoot(key)) {
    const projects = view.openedProjects ?? []
    return { ...view, openedProjects: opening ? [...projects,key] : projects.filter(id=>id!==key) }
  }
  return { ...view, collapsed: opening ? view.collapsed.filter(k => k !== key) : [...view.collapsed, key] }
}

export function treeExpansionForKey(key:string,expanded:boolean) {
  if(key==='ArrowLeft'&&expanded)return false
  if(key==='ArrowRight'&&!expanded)return true
}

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

export type MenuItem = 'newFile' | 'newFolder' | 'cut' | 'copy' | 'paste' | 'rename' | 'duplicate' | 'copyPath' | 'copyRelativePath' | 'mention' | 'reveal' | 'vscode' | 'trash'
export const menuLabels: Record<MenuItem, string> = {
  get newFile(){return t('newFile')}, get newFolder(){return t('newFolder')}, get cut(){return t('cutSelection')}, get copy(){return t('copy')}, get paste(){return t('paste')}, get rename(){return t('rename')}, get duplicate(){return t('duplicate')},
  get copyPath(){return t('copyPath')}, get copyRelativePath(){return t('copyRelativePath')}, get mention(){return t('mentionInChat')}, get reveal(){return t('revealInFileManager')},
  get vscode(){return t('openInVsCode')}, get trash(){return t('deleteItem')},
}
/** The shortcut each item shows at its right. */
export const menuKeys: Partial<Record<MenuItem, string>> = {get cut(){return shortcut('tree.cut','Mod+X')},get copy(){return shortcut('tree.copy','Mod+C')},get paste(){return shortcut('tree.paste','Mod+V')},get rename(){return shortcut('tree.rename','F2')},get trash(){return shortcut('tree.delete','Delete')}}
/**
 * The context menu of a row (or of the root, its heading and empty area, `row` undefined), in groups split by a line;
 * an archived activity keeps only what reads.
 */
export function menuItems(row: { directory: boolean } | undefined, archived: boolean): MenuItem[][] {
  const writes = new Set<MenuItem>(['newFile', 'newFolder', 'cut', 'paste', 'rename', 'duplicate', 'trash'])
  const groups: MenuItem[][] = !row ? [['newFile', 'newFolder'], ['paste'], ['copyPath', 'reveal']] : [
    ['newFile', 'newFolder'], ['cut', 'copy', 'paste'], ['rename', ...(row.directory ? [] : ['duplicate'] as MenuItem[])],
    ['copyPath', 'copyRelativePath', 'mention'], ['reveal', 'vscode'], ['trash'],
  ]
  return groups.map(group => archived ? group.filter(item => !writes.has(item)) : group).filter(group => group.length)
}

/** What Colar does: the files copied in the system's file manager after the tree's own Copiar or Recortar win over it. */
export type Clip = { scope: string; root: string; paths: string[]; cut: boolean; system: string[] }
export type Paste = { kind: 'copy'; sources: string[]; from: 'system' | 'tree' } | { kind: 'move'; paths: string[] } | { kind: 'otherScope' } | { kind: 'none' }
export function pasteSource(clip: Clip | undefined, system: readonly string[], scope: string): Paste {
  const same = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((p, i) => p === b[i])
  if (system.length && (!clip || !same(system, clip.system))) return { kind: 'copy', sources: [...system], from: 'system' }
  if (!clip?.paths.length) return { kind: 'none' }
  if (clip.cut) return clip.scope === scope ? { kind: 'move', paths: clip.paths } : { kind: 'otherScope' }
  const root = clip.root.replace(/\/+$/, '')
  return { kind: 'copy', sources: clip.paths.map(p => `${root}/${p}`), from: 'tree' }
}

/** "@path" for the composer: relative to the session's folder, quoted when it has a space. */
/** The drag data of explorer rows: the root's absolute folder and the rows' paths inside it. */
export const pathsType = 'application/x-mirai-paths'
export function draggedPaths(data: DataTransfer) {
  try {
    const parsed = JSON.parse(data.getData(pathsType)) as { root: string; paths: string[] }
    return parsed.paths.map(path => `${parsed.root.replace(/\/+$/, '')}/${path}`)
  } catch { return [] }
}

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
  if ((await read()).length) throw appError('theFileChangedAfterCreationUndoWasCancelled')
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

export const gitClass = (letter?: string) => letter ? ` git-${letter}` : ''
export const gitLetterNames: Record<string, string> = { get M(){return t('modified')}, get A(){return t('newInIndex')}, get D(){return t('deletedFileStatus')}, get R(){return t('renamed')}, get U(){return t('untracked')}, get C(){return t('conflict')} }

/** The letter each changed file shows in the tree, and the folders holding one. */
export function decorations(status: Pick<Status, 'staged' | 'changes' | 'conflicts'> | undefined) {
  const files = new Map<string, string>(), folders = new Set<string>()
  const deleted = new Map<string, boolean>()
  if (!status) return { files, folders, deleted }
  for (const [list, staged] of [[status.staged,true], [status.changes,false]] as const) {
    for (const change of list) if (change.letter==='D') deleted.set(change.path,staged)
  }
  for (const change of [...status.staged, ...status.changes, ...status.conflicts]) {
    if (!files.has(change.path) || change.letter === 'C' || change.letter === 'D') files.set(change.path, change.letter)
    const parts = change.path.split('/')
    for (let i = 1; i < parts.length; i++) folders.add(parts.slice(0, i).join('/'))
  }
  return { files, folders, deleted }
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
  pr.state === 'MERGED' ? t('merged') : pr.state === 'CLOSED' ? t('closedStatus') : pr.draft ? t('draft') : t('openStatus')

import {FileIcon} from "./FileIcon"
import {useThemes} from "../settings/themeResolution"
import {useAppearance} from "../settings/appearance"
import { shortcut } from '../settings/keyboard'
import { t } from '../settings/text'
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type DragEvent, type KeyboardEvent, type MouseEvent, type ReactNode, type RefObject } from 'react'
import { useVirtualizer } from '@tanstack/react-virtual'
import { command, fileNameIssue, isInside, type Data, type Status, type Target, type WorkspaceTab } from '@mirai/contracts'
import { Icon } from '../Icon'
import { loadEditor } from '../files/editorDrafts'
import { ConfirmDialog } from '../ui/Dialog'
import { ContextMenu } from '../ui/ContextMenu'
import { errorText } from '../ui/useAction'
import { clipboard, systemFiles, useClip } from './clipboard'
import { createdFile, createdFolder, duplicated, moved as movedOp, pasted, renamed } from './operations'
import { gitClass, gitLetterNames, pathsType, menuItems, menuKeys, menuLabels, pasteSource, UndoStack, decorations, treeExpansionForKey, type MenuItem } from './rules'
import { ancestors, baseName, clipboardPaths, fileKind, joinPath, parentPath, projectRows, searchFiles, selectRows, treeKey, typeahead, withDeletedPaths, type Cache, type Input, type Row } from './tree'
import { visibleFiles } from './visibleFiles'

/** What the panel asks of each root: its toolbar actions, and the focus when the arrows cross from one root to the next. */
export interface TreeControls {
  refresh: () => void; collapseAll: () => void; create: (mode: 'file' | 'folder') => void
  /** Puts the focus on the first or last row; false when the root shows no rows. */
  focus: (where: 'first' | 'last') => boolean
}
/** What the tree asks of the window: tabs, the composer and the activity's state. */
export interface TreeHost {
  archived?: boolean
  open: (tab: WorkspaceTab) => void
  mention?: (absolute: string) => void
  retarget: (target: Target, from: string, to: string) => void
  closeFiles: (target: Target, paths: string[]) => void
  openPaths: (target: Target) => string[]
}
/** The root's heading: what it is, its git state, its own tools, and whether it is open. */
export interface TreeHead {
  title: string; icon: 'files' | 'project'; detail?: ReactNode; meta?: ReactNode; tools?: ReactNode
  collapsed: boolean; toggle: (open?: boolean) => void
}

const rowHeight = 26
const indent = 14
const headHeight = 32
/** One stack per window: undo works across roots, each operation carrying its own target. */
const history = new UndoStack()

/**
 * One root of the explorer's tree (the activity's own folder or a project's checkout): its heading and its rows,
 * virtualized inside the panel's shared scroll area so every root scrolls as one tree.
 */
export function FileTree({ target, project, label, host, expanded, setExpanded, active, decor, query, register, head, observing,
  scrollRef, current, onActivate, onEdge, say }: {
  target: Target; project: boolean; label: string; host: TreeHost; expanded: string[]; setExpanded: (paths: string[]) => void; observing:boolean
  active?: string; decor?: ReturnType<typeof decorations>; query: string; register: (controls: TreeControls) => void
  head: TreeHead; scrollRef: RefObject<HTMLDivElement | null>
  /** The root the person is working in: it keeps its selection and shows its heading's tools. */
  current: boolean; onActivate: () => void
  /** The arrows left the root: up from its heading, or down from its last row. */
  onEdge: (direction: 'up' | 'down') => void
  say: (text: string, error?: boolean) => void
}) {
  useThemes();useAppearance()
  const scope = JSON.stringify(target)
  const call = useCallback((action: string, payload: Data = {}) => window.mirai!.command(command(action, JSON.parse(scope) as Target, payload)), [scope])
  const [cache, setCache] = useState<Cache>({})
  const [root, setRoot] = useState('')
  const loading = useRef(new Map<string,symbol>())
  const expandedSet = useMemo(() => new Set(expanded), [expanded])
  const latest = useRef({ expanded, setExpanded })
  latest.current = { expanded, setExpanded }
  const { collapsed } = head

  const load = useCallback(async (dir: string) => {
    const request = Symbol()
    loading.current.set(dir,request)
    try {
      const result = await call('files.list', { path: dir })
      if (loading.current.get(dir)!==request) return
      if (dir === '') setRoot(String(result.path))
      setCache(c => ({ ...c, [dir]: { entries: result.entries as { name: string; directory: boolean }[] } }))
    } catch (err) {
      if (loading.current.get(dir)!==request) return
      const message = errorText(err)
      // A folder that disappeared just closes; any other failure shows in its place.
      if (dir && /ENOENT/.test(message)) {
        if (project) {
          setCache(c => ({...c,[dir]:{entries:[]}}))
          return
        }
        setCache(c => { const next = { ...c }; delete next[dir]; return next })
        latest.current.setExpanded(latest.current.expanded.filter(p => !isInside(p, dir)))
      } else setCache(c => ({ ...c, [dir]: { error: message } }))
    } finally { if (loading.current.get(dir)===request) loading.current.delete(dir) }
  }, [call, project])

  const openRequest = useRef(0)
  // biome-ignore lint/correctness/useExhaustiveDependencies: reset on a change of the root addressed by load.
  useEffect(() => {
    setCache({}); setRoot('')
    const pending = loading.current
    return () => { ++openRequest.current; pending.clear() }
  }, [load])

  const refresh = useCallback(() => { void load(''); for (const dir of latest.current.expanded) void load(dir) }, [load])
  const deletionKey = JSON.stringify([...(decor?.deleted.keys() ?? [])])
  const deletions = useRef(deletionKey)
  useEffect(() => {
    if (deletionKey!==deletions.current && observing) refresh()
    deletions.current=deletionKey
  }, [deletionKey, observing, refresh])
  const reload = useCallback((dirs: string[]) => {
    for (const dir of new Set(dirs)) if (!dir || latest.current.expanded.includes(dir)) void load(dir)
  }, [load])

  const subscription=useRef<ReturnType<typeof visibleFiles.observe>>(undefined)
  useEffect(() => {
    if (!observing) return
    const handle=visibleFiles.observe(JSON.parse(scope) as Target,'directories',[],reload)
    subscription.current=handle
    return ()=>{ handle.close(); subscription.current=undefined }
  }, [observing,scope,reload])
  // biome-ignore lint/correctness/useExhaustiveDependencies: a replacement subscription needs the same paths even if the tree is unchanged.
  useEffect(() => {
    const reachable = (dir:string) => [...ancestors(dir),dir].every(path=>
      cache[parentPath(path)]?.entries?.some(entry=>entry.directory && entry.name===baseName(path)))
    subscription.current?.setPaths(['', ...(collapsed || query.trim() ? [] : expanded.filter(reachable))])
  }, [collapsed,expanded,cache,query,observing,scope,reload])

  const [input, setInput] = useState<Input>()
  const [inputError, setInputError] = useState('')
  const [selection, setSelection] = useState<{ paths: string[]; anchor?: string }>({ paths: [] })
  const [focus, setFocus] = useState<string>()
  const [menu, setMenu] = useState<{ x: number; y: number; row?: Extract<Row, { kind: 'entry' }> }>()
  const [trash, setTrash] = useState<{ paths: string[]; unsaved: string[]; busy?: boolean; error?: string }>()
  const [drop, setDrop] = useState<string>()
  const visible = useMemo(() => withDeletedPaths(cache, decor?.deleted.keys() ?? []), [cache, decor])
  const rows = useMemo(() => projectRows(visible, expandedSet, input), [visible, expandedSet, input])
  const index = rows.findIndex(r => r.path === focus)
  const searching = !!query.trim()
  const shown = !collapsed && !searching

  // The rows live in the panel's scroll area, below the headings and roots above them: the virtualizer starts at that offset.
  const treeRef = useRef<HTMLDivElement>(null)
  const headRef = useRef<HTMLButtonElement>(null)
  const [margin, setMargin] = useState(0)
  useLayoutEffect(() => {
    const scroll = scrollRef.current, tree = treeRef.current
    if (!scroll || !tree || !shown) return
    const measure = () => setMargin(Math.round(tree.getBoundingClientRect().top - scroll.getBoundingClientRect().top + scroll.scrollTop))
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(scroll.firstElementChild ?? scroll)
    return () => observer.disconnect()
  }, [scrollRef, shown])
  const virtualizer = useVirtualizer({
    count: shown ? rows.length : 0, getScrollElement: () => scrollRef.current, estimateSize: () => rowHeight, overscan: 12,
    getItemKey: index=>rows[index].kind==='input'?'input:'+rows[index].path:rows[index].path,
    scrollMargin: margin, scrollPaddingStart: headHeight,
  })
  const baseId = useId()
  const rowId = (path: string) => `${baseId}-${encodeURIComponent(path).replace(/%/g, '_')}`
  const headId = `${baseId}-head`

  // Another root took over: this one lets go of its selection, as a single tree would.
  useEffect(() => { if (!current) setSelection({ paths: [] }) }, [current])

  const expand = (path: string) => { if (!expandedSet.has(path)) setExpanded([...expanded, path]) }
  const collapse = (path: string) => setExpanded(expanded.filter(p => !isInside(p, path)))
  const toggle = (path: string) => expandedSet.has(path) ? collapse(path) : expand(path)
  const openFile = async (path: string) => {
    const request = ++openRequest.current
    // The status poll may still show a deletion on its previous side of the index.
    let staged: boolean | undefined
    if (decor?.deleted.has(path)) {
      try {
        const status = await call('git.status') as unknown as Status
        staged = decorations(status).deleted.get(path)
      } catch (error) {
        if (request === openRequest.current) say(errorText(error), true)
        return
      }
    }
    if (request !== openRequest.current) return
    host.open(staged === undefined ? { kind:'file', target, path } :
      { kind:'diff', target, name:head.title, path:root, file:path, staged })
  }

  // The file of the active tab: its folders open, its row is selected and scrolled into view once per change.
  const revealed = useRef<string>(undefined)
  useEffect(() => {
    if (!active || revealed.current === active || collapsed) return
    const missing = ancestors(active).filter(a => !expandedSet.has(a))
    if (missing.length) { setExpanded([...expanded, ...missing]); return }
    const at = rows.findIndex(r => r.path === active)
    if (at < 0) return
    revealed.current = active
    // A selection that already holds the file (several rows picked with Ctrl) stays as it is.
    setFocus(active); setSelection(current => current.paths.includes(active) ? current : { paths: [active], anchor: active })
    virtualizer.scrollToIndex(at, { align: 'auto' })
  }, [active, rows, expanded, expandedSet, setExpanded, virtualizer, collapsed])

  function startCreate(mode: 'file' | 'folder', parent = '') {
    if (host.archived) return
    head.toggle(true)
    onActivate()
    if (parent) expand(parent)
    setInputError(''); setInput({ mode, parent })
  }
  function focusRow(at: number) {
    const row = rows[at]
    if (!row) return false
    setFocus(row.path)
    if (row.kind === 'entry') setSelection({ paths: [row.path], anchor: row.path })
    virtualizer.scrollToIndex(at, { align: 'auto' })
    treeRef.current?.focus({ preventScroll: true })
    return true
  }
  register({
    refresh, create: mode => startCreate(mode), collapseAll: () => setExpanded([]),
    focus: where => shown && focusRow(where === 'first' ? 0 : rows.length - 1),
  })

  async function submitInput(name: string) {
    if (!input) return
    const parent = input.mode === 'rename' ? parentPath(input.path) : input.parent
    const issue = fileNameIssue(name, !project && parent === '')
    const error = issue && errorText(issue)
    if (error) { setInputError(error); return }
    const path = joinPath(parent, name)
    try {
      if (input.mode === 'rename') {
        if (name !== baseName(input.path)) {
          const from = input.path
          await call('files.rename', { path: from, name })
          host.retarget(target, from, path)
          history.push(renamed(call, from, path, (a, b) => host.retarget(target, a, b)))
        }
      } else if (input.mode === 'folder') {
        await call('files.mkdir', { path })
        history.push(createdFolder(call, path))
      } else {
        await call('files.create', { path })
        history.push(createdFile(call, path, gone => host.closeFiles(target, [gone])))
        openFile(path)
      }
      setInput(undefined); setFocus(path); setSelection({ paths: [path], anchor: path })
      reload([parent])
      requestAnimationFrame(() => treeRef.current?.focus({ preventScroll: true }))
    } catch (err) {
      const message = errorText(err)
      setInputError(/EEXIST|Já existe/.test(message) ? t('anItemWithThatNameAlreadyExists') : message)
    }
  }

  async function duplicate(path: string) {
    try {
      const copy = String((await call('files.duplicate', { path })).path)
      history.push(duplicated(call, path, copy))
      reload([parentPath(path)]); setFocus(copy); setSelection({ paths: [copy], anchor: copy })
    } catch (err) { say(errorText(err), true) }
  }

  async function move(paths: string[], to: string) {
    // Already in place, or inside another moving folder: the service skips them the same way.
    const items = paths.filter(p => parentPath(p) !== to).filter((p, _, all) => !all.some(o => o !== p && isInside(p, o)))
    if (!items.length || host.archived) return !host.archived
    if (items.some(p => isInside(to, p))) { say(t('cannotMoveAFolderIntoItself'), true); return false }
    try {
      const moved = (await call('files.move', { paths: items, to })).paths as string[]
      for (const [i, from] of items.entries()) host.retarget(target, from, moved[i])
      history.push(movedOp(call, items, moved, to, (a, b) => host.retarget(target, a, b)))
      reload([to, ...items.map(parentPath)]); expand(to)
      setSelection({ paths: moved, anchor: moved[0] }); setFocus(moved[0])
      return true
    } catch (err) { say(errorText(err), true); return false }
  }

  // Copiar and Recortar keep the rows in the window's clipboard; Colar takes them, or the files copied in the system's file manager.
  const clip = useClip()
  const cutPaths = clip?.cut && clip.scope === scope ? new Set(clip.paths) : undefined
  async function copyOut(paths: string[], cut: boolean) {
    if (!paths.length || (cut && host.archived)) return
    clipboard.set({ scope, root, paths, cut, system: await systemFiles() })
    const many = paths.length > 1
    say(t('pasteSelectionShortcutHint', cut ? t(many ? 'itemsCut':'itemCut') : t(many ? 'itemsCopied':'copied'), '', many ? t('itemCount',paths.length) : baseName(paths[0]),shortcut('tree.paste','Mod+V')))
  }
  async function paste(folder: string) {
    if (host.archived) return
    const clip = clipboard.get()
    const how = pasteSource(clip, await systemFiles(), scope)
    // A copied folder pasted onto itself (or inside itself) goes next to it, as a copy.
    const own = how.kind === 'copy' && how.from === 'tree' && clip?.scope === scope ? clip.paths.find(p => isInside(folder, p)) : undefined
    const to = own === undefined ? folder : parentPath(own)
    if (how.kind === 'none') say(t('emptyClipboardHint'))
    else if (how.kind === 'otherScope') say(t('crossRootMoveHint'), true)
    else if (how.kind === 'move') { if (await move(how.paths, to)) clipboard.set(undefined) }
    else await copyIn(how.sources, to)
  }
  async function copyIn(sources: string[], to: string, from?: string) {
    if (host.archived || !sources.length) return
    try {
      const result = await call('files.copy', { sources, to })
      const copies = result.paths as string[]
      if (copies.length) {
        history.push(pasted(call, sources, to, copies, gone => host.closeFiles(target, gone)))
        setSelection({ paths: copies, anchor: copies[0] }); setFocus(copies[0])
        if (from) say(t('copiedWithOriginalLocation', head.title, from))
      }
      head.toggle(true); reload([to]); if (to) expand(to)
      if (result.error) say(String(result.error), true)
    } catch (err) { say(errorText(err), true) }
  }
  const folderOf = (row?: Row) => row?.kind === 'entry' ? (row.directory ? row.path : parentPath(row.path)) : ''

  async function askTrash(paths: string[]) {
    if (!paths.length || host.archived) return
    const open = host.openPaths(target).filter(p => paths.some(item => isInside(p, item)))
    const unsaved: string[] = []
    for (const path of open) {
      const draft = await loadEditor({ kind: 'file', target, path }).catch(() => undefined)
      if (draft?.dirty) unsaved.push(baseName(path))
    }
    setTrash({ paths, unsaved })
  }
  async function confirmTrash() {
    if (!trash) return
    setTrash({ ...trash, busy: true, error: undefined })
    try {
      const result = await call('files.trash', { paths: trash.paths })
      const gone = result.trashed as string[]
      host.closeFiles(target, gone)
      reload(trash.paths.map(parentPath))
      // The trash stops at the first item it cannot take: the dialog stays with the ones left and says why.
      if (result.error) {
        const left = trash.paths.filter(p => !gone.includes(p))
        setSelection({ paths: left, anchor: left[0] })
        setTrash({ ...trash, paths: left, busy: false, error: `${gone.length === 1 ? t('oneItemTrashed') : gone.length ? t('itemsTrashedCount', gone.length) : ''}${String(result.error)}` })
        return
      }
      setSelection({ paths: [] }); setTrash(undefined)
    } catch (err) { setTrash({ ...trash, busy: false, error: errorText(err) }) }
  }

  async function step(direction: 'undo' | 'redo') {
    try {
      const op = await history[direction]()
      if (op) { refresh(); say(`${direction === 'undo' ? t('undone') : t('redone')}: ${op.label}`) }
    } catch (err) { say(errorText(err), true) }
  }

  const selected = selection.paths.length ? selection.paths : focus ? [focus] : []
  function act(item: MenuItem, row?: Extract<Row, { kind: 'entry' }>) {
    const folder = folderOf(row)
    // Without a row the item acts on the root itself.
    const paths = row && selection.paths.includes(row.path) ? selection.paths : row ? [row.path] : ['']
    if (item === 'newFile' || item === 'newFolder') startCreate(item === 'newFile' ? 'file' : 'folder', folder)
    else if (item === 'cut' || item === 'copy') void copyOut(paths, item === 'cut')
    else if (item === 'paste') void paste(folder)
    else if (item === 'rename' && row) { setInputError(''); setInput({ mode: 'rename', path: row.path }) }
    else if (item === 'duplicate' && row) void duplicate(row.path)
    else if (item === 'copyPath' || item === 'copyRelativePath')
      void navigator.clipboard.writeText(clipboardPaths(paths, root, item === 'copyPath' ? 'absolute' : 'relative')).then(() => say(paths.length > 1 ? t('pathsCopied') : t('pathCopied')))
    else if (item === 'mention' && row) host.mention?.(joinPath(root, row.path))
    else if (item === 'reveal') void call('files.reveal', { path: row?.path ?? '' }).catch(err => say(errorText(err), true))
    else if (item === 'vscode' && row) void call('editor.open', { path: row.path }).catch(err => say(errorText(err), true))
    else if (item === 'trash') void askTrash(paths)
  }

  function activate(row: Row, event: MouseEvent) {
    if (row.kind !== 'entry') return
    onActivate()
    const mode = event.ctrlKey || event.metaKey ? 'toggle' : event.shiftKey ? 'range' : 'replace'
    setSelection(current => selectRows(current, row.path, mode, rows))
    setFocus(row.path)
    if (mode !== 'replace') return
    if (row.directory) toggle(row.path)
    else openFile(row.path)
  }

  function headKey(event: KeyboardEvent<HTMLButtonElement>) {
    const key = event.key
    const expansion=treeExpansionForKey(key,!collapsed)
    if (key === 'ArrowDown') { event.preventDefault(); if (!focusRow(0)) onEdge('down') }
    else if (key === 'ArrowUp') { event.preventDefault(); onEdge('up') }
    else if (expansion!==undefined) { event.preventDefault(); head.toggle(expansion) }
    else if ((key === 'F10' && event.shiftKey) || key === 'ContextMenu') {
      event.preventDefault()
      const box = event.currentTarget.getBoundingClientRect()
      setMenu({ x: box.left + 24, y: box.bottom })
    }
  }

  const typed = useRef({ text: '', at: 0 })
  function keyDown(event: KeyboardEvent<HTMLDivElement>) {
    if ((event.target as HTMLElement).tagName === 'INPUT') return
    const row = index >= 0 ? rows[index] : undefined
    const entry = row?.kind === 'entry' ? row : undefined
    const ctrl = event.ctrlKey || event.metaKey
    const key = event.key.toLowerCase()
    if (ctrl && key === 'z') { event.preventDefault(); void step(event.shiftKey ? 'redo' : 'undo'); return }
    if (ctrl && key === 'y') { event.preventDefault(); void step('redo'); return }
    if (ctrl && (key === 'c' || key === 'x') && selected.length) { event.preventDefault(); void copyOut(selected, key === 'x'); return }
    if (ctrl && key === 'v') { event.preventDefault(); void paste(folderOf(entry)); return }
    if (ctrl && key === 'a') {
      event.preventDefault()
      const all = rows.filter(r => r.kind === 'entry').map(r => r.path)
      setSelection({ paths: all, anchor: all[0] })
      return
    }
    if (event.key === 'F2' && entry && !host.archived) { event.preventDefault(); act('rename', entry); return }
    if (event.key === 'Delete' && selected.length && !host.archived) { event.preventDefault(); void askTrash(selected); return }
    if (event.key === 'Escape' && clip?.cut) { event.preventDefault(); clipboard.set(undefined); return }
    if ((event.key === 'F10' && event.shiftKey) || event.key === 'ContextMenu') {
      event.preventDefault()
      const box = (entry && document.getElementById(rowId(entry.path)))?.getBoundingClientRect() ?? treeRef.current!.getBoundingClientRect()
      setMenu({ x: box.left + 24, y: box.top + (entry ? box.height : 8), row: entry })
      return
    }
    // Typing a name goes to the next row that starts with it; the same letter again steps through the matches.
    if (event.key.length === 1 && event.key !== ' ' && !ctrl && !event.altKey) {
      event.preventDefault()
      const now = Date.now(), last = now - typed.current.at < 700 ? typed.current.text : ''
      const text = last && [...last].every(c => c === event.key) ? event.key : last + event.key
      typed.current = { text: last + event.key, at: now }
      const at = typeahead(rows, index, text)
      if (at >= 0) focusRow(at)
      return
    }
    // The arrows leave the root at its edges: up from the first row to the heading, down from the last row to the next root.
    if (event.key === 'ArrowUp' && index <= 0) { event.preventDefault(); headRef.current?.focus(); return }
    if (event.key === 'ArrowDown' && index === rows.length - 1) { event.preventDefault(); onEdge('down'); return }
    if (event.key === 'ArrowLeft' && row && row.depth === 0 && !(row.kind === 'entry' && row.directory && row.expanded)) { event.preventDefault(); headRef.current?.focus(); return }
    const action = treeKey(event.key, index, rows)
    if (!action) return
    event.preventDefault()
    if (action.kind === 'move') focusRow(action.index)
    else if (action.kind === 'expand') expand(action.path)
    else if (action.kind === 'collapse') collapse(action.path)
    else openFile(action.path)
  }

  // Dragging rows onto a folder moves them; rows of another root and files from the system's file manager are copied there.
  // Holding over a closed folder (or a closed root) for 600 ms opens it.
  const hover = useRef<{ path: string; timer: ReturnType<typeof setTimeout> }>(undefined)
  const dropTarget = folderOf
  function dragStart(event: DragEvent, row: Extract<Row, { kind: 'entry' }>) {
    const paths = selection.paths.includes(row.path) ? selection.paths : [row.path]
    if (!selection.paths.includes(row.path)) setSelection({ paths, anchor: row.path })
    event.dataTransfer.setData(pathsType, JSON.stringify({ scope, root, title: head.title, paths }))
    // The drag shows the file's name (or how many items), not a copy of the row with its indent guides.
    const ghost = document.createElement('div')
    ghost.className = 'tree-drag'
    ghost.textContent = paths.length === 1 ? baseName(paths[0]) : t('itemCount',paths.length)
    document.body.append(ghost)
    event.dataTransfer.setDragImage(ghost, -12, -8)
    setTimeout(() => ghost.remove())
    event.dataTransfer.effectAllowed = 'copyMove'
  }
  function dragOver(event: DragEvent, row?: Row) {
    const internal = event.dataTransfer.types.includes(pathsType)
    const external = !internal && event.dataTransfer.types.includes('Files') && !!window.mirai?.pathForFile
    if (host.archived || (!internal && !external)) return
    event.preventDefault(); event.stopPropagation()
    event.dataTransfer.dropEffect = internal ? 'move' : 'copy'
    const to = dropTarget(row)
    if (drop !== to) setDrop(to)
    const closed = row?.kind === 'entry' ? row.directory && !row.expanded : !row && collapsed
    const key = row?.path ?? '\0root'
    if (closed && hover.current?.path !== key) {
      clearTimeout(hover.current?.timer)
      hover.current = { path: key, timer: setTimeout(() => row ? expand(row.path) : head.toggle(true), 600) }
    }
  }
  function dropOn(event: DragEvent, row?: Row) {
    event.preventDefault(); event.stopPropagation()
    clearTimeout(hover.current?.timer); hover.current = undefined; setDrop(undefined)
    if (!event.dataTransfer.types.includes(pathsType)) {
      const sources = [...event.dataTransfer.files].map(file => window.mirai?.pathForFile?.(file) ?? '').filter(Boolean)
      void copyIn(sources, dropTarget(row))
      return
    }
    try {
      const data = JSON.parse(event.dataTransfer.getData(pathsType)) as { scope: string; root: string; title: string; paths: string[] }
      if (data.scope === scope) void move(data.paths, dropTarget(row))
      else void copyIn(data.paths.map(p => `${data.root.replace(/\/+$/, '')}/${p}`), dropTarget(row), data.title)
    } catch { /* Not rows of this tree. */ }
  }
  const dropArea = {
    onDragOver: (event: DragEvent) => dragOver(event), onDrop: (event: DragEvent) => dropOn(event),
    onDragLeave: (event: DragEvent) => { if (event.currentTarget === event.target) setDrop(undefined) },
  }

  // Search: the root's file list, read once per search, filtered as the person types.
  const [list, setList] = useState<{ files: string[]; truncated: boolean; error?: string }>()
  useEffect(() => {
    if (!searching) { setList(undefined); return }
    let live = true
    void call('files.list', { path: '', recursive: true }).then(r => { if (live) setList({ files: r.files as string[], truncated: r.truncated === true }) },
      err => { if (live) setList({ files: [], truncated: false, error: errorText(err) }) })
    return () => { live = false }
  }, [searching, call])
  const results = useMemo(() => list ? searchFiles(list.files, query) : [], [list, query])

  const items = virtualizer.getVirtualItems()
  const rootRead = visible['']
  const nothing = !!rootRead?.entries && !rootRead.entries.length && !input
  return <section className={`tree-root${current ? ' current' : ''}${collapsed ? ' closed' : ''}${nothing ? ' empty' : ''}`} aria-labelledby={headId}
    onFocus={() => { if (!current) onActivate() }}>
    {/* biome-ignore lint/a11y/noStaticElementInteractions: the heading's area takes drops and the right click; its button holds the keyboard. */}
    <div className={`tree-head${drop === '' ? ' drop' : ''}`} {...dropArea}
      onContextMenu={event => { event.preventDefault(); onActivate(); setMenu({ x: event.clientX, y: event.clientY }) }}>
      <h3 className="tree-head-title">
        <button ref={headRef} id={headId} type="button" className="tree-head-toggle" aria-expanded={!collapsed} onClick={() => head.toggle()} onKeyDown={headKey}>
          <span className="tree-twisty"><Icon name="chevronRight"/></span><Icon name={head.icon}/>
          <span className="tree-head-name">{head.title}</span>{head.detail}
        </button>
      </h3>
      {head.meta}
      <span className="tree-head-tools">
        {!host.archived && <>
          <button type="button" className="icon-button" aria-label={t('newFileInFolder', head.title)} title={t('newFile')} onClick={() => startCreate('file')}><Icon name="newFile"/></button>
          <button type="button" className="icon-button" aria-label={t('newFolderInFolder', head.title)} title={t('newFolder')} onClick={() => startCreate('folder')}><Icon name="newFolder"/></button>
        </>}
        {head.tools}
      </span>
    </div>
    {!collapsed && searching && <div className="tree-search">
      {!list ? <p className="tree-note">{t('searching')}</p> : list.error ? <p className="tree-note" role="alert">{list.error}</p> : <>
        {list.truncated && <p className="tree-note">{t('fileSearchResultLimit')}</p>}
        {results.length ? <ul aria-label={t('fileResultsInFolder', head.title)}>{results.map(path => <li key={path}><button type="button" className="tree-result" onClick={() => openFile(path)}>
          <FileIcon name={baseName(path)}/><span className="tree-name">{baseName(path)}</span><span className="tree-dir">{parentPath(path)}</span>
        </button></li>)}</ul> : <p className="tree-note">{t('noMatchingFilePrefix')}{query.trim()}”</p>}
      </>}
    </div>}
    {shown && <>
      {rootRead?.error && <p className="tree-note" role="alert">{rootRead.error}</p>}
      <div ref={treeRef} className={`tree-rows${drop === '' ? ' drop' : ''}`} role="tree" aria-label={label} aria-multiselectable tabIndex={nothing ? -1 : 0}
        aria-activedescendant={focus && index >= 0 ? rowId(focus) : undefined} style={{ height: virtualizer.getTotalSize() }}
        onKeyDown={keyDown} onContextMenu={event => { if (event.target === event.currentTarget) { event.preventDefault(); setMenu({ x: event.clientX, y: event.clientY }) } }}
        {...dropArea} onFocus={() => { if (index < 0 && rows[0]) setFocus(rows[0].path) }}>
        {items.map(item => {
          const row = rows[item.index]
          const depth = row.depth + 1
          const style = { transform: `translateY(${item.start - margin}px)`, paddingLeft: 6 + depth * indent, '--depth': depth } as CSSProperties
          if (row.kind === 'error') return <div key={row.path} id={rowId(row.path)} role="treeitem" tabIndex={-1} aria-level={row.depth + 1} aria-disabled className="tree-row tree-error" style={style}>
            <Icon name="alert"/><span className="tree-name">{row.message}</span></div>
          if (row.kind === 'input') return <div key={row.path} className="tree-row tree-input" data-index={item.index} ref={virtualizer.measureElement} style={style}>
            <span className="tree-twisty"/>
            <Icon name={row.mode === 'folder' ? 'folder' : row.mode === 'rename' ? 'edit' : 'file'}/>
            <NameField initial={row.name} label={row.mode === 'rename' ? t('renameEntryPrompt', row.name) : row.mode === 'folder' ? t('newFolderName') : t('newFileName')}
              error={inputError&&head.title+' · '+inputError} onChange={() => setInputError('')} onSubmit={name => void submitInput(name)}
              onCancel={() => { setInput(undefined); setInputError(''); treeRef.current?.focus({ preventScroll: true }) }}/>
          </div>
          const letter = !row.directory ? decor?.files.get(row.path) : undefined
          const changed = row.directory && decor?.folders.has(row.path)
          const isSelected = selection.paths.includes(row.path)
          const kind = row.directory ? undefined : fileKind(row.name)
          // The tree's container takes the keys (aria-activedescendant); a row only answers the pointer.
          // biome-ignore lint/a11y/useKeyWithClickEvents: the keyboard reaches rows through the tree's own onKeyDown.
          return <div key={row.path} id={rowId(row.path)} role="treeitem" tabIndex={-1} aria-level={row.depth + 1} aria-selected={isSelected}
            aria-expanded={row.directory ? row.expanded : undefined} draggable={!host.archived}
            className={`tree-row${isSelected ? ' selected' : ''}${row.path === focus ? ' focused' : ''}${row.path === active ? ' active' : ''}${drop === row.path && row.directory ? ' drop' : ''}${gitClass(letter)}${cutPaths?.has(row.path) ? ' cut' : ''}${kind ? ` kind-${kind}` : ''}`}
            style={style} onClick={event => activate(row, event)}
            onContextMenu={event => {
              event.preventDefault(); event.stopPropagation(); onActivate()
              if (!selection.paths.includes(row.path)) setSelection({ paths: [row.path], anchor: row.path })
              setFocus(row.path); setMenu({ x: event.clientX, y: event.clientY, row })
            }}
            onDragStart={event => dragStart(event, row)} onDragOver={event => dragOver(event, row)} onDrop={event => dropOn(event, row)}
            onDragEnd={() => { setDrop(undefined); clearTimeout(hover.current?.timer); hover.current = undefined }}>
            <span className="tree-twisty">{row.directory && <Icon name="chevronRight"/>}</span>
            <FileIcon name={row.name} folder={row.directory} expanded={row.expanded}/>
            <span className="tree-name">{row.name}</span>
            {row.loading && <span className="tree-dir">…</span>}
            {letter && <span className="tree-git" aria-hidden="true">{letter}</span>}
            {letter && <span className="sr-only">, {gitLetterNames[letter] ?? letter}</span>}
            {changed && <><span className="tree-dot" aria-hidden="true"/><span className="sr-only">{t('containsChangesSuffix')}</span></>}
            {cutPaths?.has(row.path) && <span className="sr-only">{t('cutEntrySuffix')}</span>}
          </div>
        })}
      </div>
    </>}
    {menu && <ContextMenu x={menu.x} y={menu.y} label={menu.row ? t('actionsForEntry', menu.row.name) : t('actionsForEntry', head.title)} onClose={() => setMenu(undefined)}>
      {menuItems(menu.row, !!host.archived).map((group, i) => <div key={group.join()} className="menu-group">
        {i > 0 && <hr className="menu-separator"/>}
        {group.map(item => <button key={item} type="button" role="menuitem" className={item === 'trash' ? 'menu-danger' : undefined}
          disabled={item === 'mention' && !host.mention} title={item === 'mention' && !host.mention ? t('mentionRequiresOpenSession') : undefined}
          onClick={() => act(item, menu.row)}><span>{menuLabels[item]}</span>{menuKeys[item] && <kbd>{menuKeys[item]}</kbd>}</button>)}
      </div>)}
    </ContextMenu>}
    {trash && <ConfirmDialog title={trash.paths.length === 1 ? t('confirmTrashItem', baseName(trash.paths[0])) : t('confirmTrashItems', trash.paths.length)}
      confirm={t('moveToTrash')} tone="danger" busy={trash.busy} error={trash.error} onClose={() => setTrash(undefined)} onConfirm={() => void confirmTrash()}>
      <p>{t('trashRecoveryHint')}</p>
      {trash.unsaved.map(name => <p key={name} className="attention-text">{name} {t('unsavedChangesWarning')}</p>)}
    </ConfirmDialog>}
  </section>
}

/** The name field of a new item or a rename: Enter confirms, Esc cancels, the name without its extension starts selected. */
function NameField({ initial, label, error, onChange, onSubmit, onCancel }: {
  initial: string; label: string; error: string; onChange: () => void; onSubmit: (name: string) => void; onCancel: () => void
}) {
  const [name, setName] = useState(initial)
  const field = useRef<HTMLInputElement>(null)
  useEffect(() => {
    const el = field.current
    if (!el) return
    requestAnimationFrame(() => {
      el.focus()
      const dot = initial.lastIndexOf('.')
      el.setSelectionRange(0, dot > 0 ? dot : initial.length)
    })
  }, [initial])
  const errorId=useId()
  useLayoutEffect(()=>{
    if(!error)return
    field.current?.focus({preventScroll:true})
    const frame=requestAnimationFrame(()=>field.current?.parentElement?.scrollIntoView({block:'center',inline:'nearest'}))
    return ()=>cancelAnimationFrame(frame)
  },[error])
  return <span className="tree-field">
    <input ref={field} aria-label={label} aria-invalid={!!error} aria-describedby={error?errorId:undefined} value={name} spellCheck={false} autoComplete="off"
      onChange={e => { setName(e.target.value); onChange() }}
      onKeyDown={e => { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); onSubmit(name) } if (e.key === 'Escape') { e.preventDefault(); onCancel() } }}
      onBlur={() => { if (!error && name === initial) onCancel() }}/>
    {error && <span id={errorId} className="tree-field-error" role="alert">{error}</span>}
  </span>
}

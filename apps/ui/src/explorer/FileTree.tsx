import { useCallback, useEffect, useId, useMemo, useRef, useState, type DragEvent, type KeyboardEvent, type MouseEvent, type MutableRefObject, type ReactNode } from 'react'
import { useVirtualizer } from '@tanstack/react-virtual'
import { command, fileNameError, isInside, type Data, type Target, type WorkspaceTab } from '@mirai/contracts'
import { Icon } from '../Icon'
import { loadEditor } from '../files/editorDrafts'
import { ConfirmDialog } from '../ui/Dialog'
import { ContextMenu } from '../ui/ContextMenu'
import { errorText } from '../ui/useAction'
import { menuItems, menuLabels, undoCreatedFile, UndoStack, type decorations, type MenuItem } from './rules'
import { ancestors, baseName, clipboardPaths, joinPath, parentPath, projectRows, searchFiles, selectRows, treeKey, type Cache, type Input, type Row } from './tree'

/** What the scope's toolbar asks of the tree. */
export interface TreeControls { refresh: () => void; collapseAll: () => void; create: (mode: 'file' | 'folder') => void }
/** What the tree asks of the window: tabs, the composer and the activity's state. */
export interface TreeHost {
  archived?: boolean
  open: (tab: WorkspaceTab) => void
  mention?: (absolute: string) => void
  retarget: (target: Target, from: string, to: string) => void
  closeFiles: (target: Target, paths: string[]) => void
  openPaths: (target: Target) => string[]
}

const rowHeight = 26
/** One stack per window: undo works across scopes, each operation carrying its own target. */
const history = new UndoStack()
const pathsType = 'application/x-mirai-paths'

export function FileTree({ target, project, label, host, expanded, setExpanded, active, decor, query, controls, empty }: {
  target: Target; project: boolean; label: string; host: TreeHost; expanded: string[]; setExpanded: (paths: string[]) => void
  active?: string; decor?: ReturnType<typeof decorations>; query: string; controls: MutableRefObject<TreeControls | undefined>; empty?: ReactNode
}) {
  const scope = JSON.stringify(target)
  const call = useCallback((action: string, payload: Data = {}) => window.mirai!.command(command(action, JSON.parse(scope) as Target, payload)), [scope])
  const [cache, setCache] = useState<Cache>({})
  const [root, setRoot] = useState('')
  const loading = useRef(new Set<string>())
  const expandedSet = useMemo(() => new Set(expanded), [expanded])
  const latest = useRef({ expanded, setExpanded, cache })
  latest.current = { expanded, setExpanded, cache }

  const load = useCallback(async (dir: string) => {
    if (loading.current.has(dir)) return
    loading.current.add(dir)
    try {
      const result = await call('files.list', { path: dir })
      if (dir === '') setRoot(String(result.path))
      setCache(c => ({ ...c, [dir]: { entries: result.entries as { name: string; directory: boolean }[] } }))
    } catch (err) {
      const message = errorText(err)
      // A folder that disappeared just closes; any other failure shows in its place.
      if (dir && /ENOENT/.test(message)) {
        setCache(c => { const next = { ...c }; delete next[dir]; return next })
        latest.current.setExpanded(latest.current.expanded.filter(p => !isInside(p, dir)))
      } else setCache(c => ({ ...c, [dir]: { error: message } }))
    } finally { loading.current.delete(dir) }
  }, [call])

  useEffect(() => { setCache({}); setRoot(''); void load('') }, [load])
  useEffect(() => { for (const dir of expanded) if (!cache[dir]) void load(dir) }, [expanded, cache, load])

  const refresh = useCallback(() => { void load(''); for (const dir of latest.current.expanded) void load(dir) }, [load])
  const reload = useCallback((dirs: string[]) => { for (const dir of new Set(dirs)) if (dir === '' || latest.current.cache[dir]) void load(dir) }, [load])

  // The disk watch (AD-005): the shown folders are watched, and the ones that changed are read again.
  const watcherId = useMemo(() => crypto.randomUUID(), [])
  useEffect(() => {
    let live = true, cursor = 0, timer: ReturnType<typeof setTimeout>
    async function poll() {
      try {
        const dirs = ['', ...latest.current.expanded.filter(d => latest.current.cache[d]?.entries)]
        const result = await call('files.watch', { watcherId, dirs, cursor })
        if (!live) return
        cursor = Number(result.cursor)
        reload(result.changed as string[])
      } catch { /* The next poll tries again; a read error shows on the folder. */ }
      if (live) timer = setTimeout(() => void poll(), 1000)
    }
    void poll()
    return () => { live = false; clearTimeout(timer) }
  }, [call, watcherId, reload])

  const [input, setInput] = useState<Input>()
  const [inputError, setInputError] = useState('')
  const [selection, setSelection] = useState<{ paths: string[]; anchor?: string }>({ paths: [] })
  const [focus, setFocus] = useState<string>()
  const [menu, setMenu] = useState<{ x: number; y: number; row?: Extract<Row, { kind: 'entry' }> }>()
  const [trash, setTrash] = useState<{ paths: string[]; unsaved: string[]; busy?: boolean; error?: string }>()
  const [notice, setNotice] = useState<{ text: string; error?: boolean }>()
  const [drop, setDrop] = useState<string>()
  const rows = useMemo(() => projectRows(cache, expandedSet, input), [cache, expandedSet, input])
  const index = rows.findIndex(r => r.path === focus)
  const scroller = useRef<HTMLDivElement>(null)
  const virtualizer = useVirtualizer({ count: rows.length, getScrollElement: () => scroller.current, estimateSize: () => rowHeight, overscan: 12 })
  const baseId = useId()
  const rowId = (path: string) => `${baseId}-${encodeURIComponent(path).replace(/%/g, '_')}`

  const expand = (path: string) => { if (!expandedSet.has(path)) setExpanded([...expanded, path]) }
  const collapse = (path: string) => setExpanded(expanded.filter(p => !isInside(p, path)))
  const toggle = (path: string) => expandedSet.has(path) ? collapse(path) : expand(path)
  const openFile = (path: string) => host.open({ kind: 'file', target, path })
  const say = (text: string, error = false) => setNotice({ text, error })

  // The file of the active tab: its folders open, its row is selected and scrolled into view once per change.
  const revealed = useRef<string>(undefined)
  useEffect(() => {
    if (!active || revealed.current === active) return
    const missing = ancestors(active).filter(a => !expandedSet.has(a))
    if (missing.length) { setExpanded([...expanded, ...missing]); return }
    const at = rows.findIndex(r => r.path === active)
    if (at < 0) return
    revealed.current = active
    // A selection that already holds the file (several rows picked with Ctrl) stays as it is.
    setFocus(active); setSelection(current => current.paths.includes(active) ? current : { paths: [active], anchor: active })
    virtualizer.scrollToIndex(at, { align: 'auto' })
  }, [active, rows, expanded, expandedSet, setExpanded, virtualizer])

  function startCreate(mode: 'file' | 'folder', parent = '') {
    if (host.archived) return
    if (parent) expand(parent)
    setInputError(''); setInput({ mode, parent })
  }
  controls.current = {
    refresh, create: mode => startCreate(mode),
    collapseAll: () => setExpanded([]),
  }

  async function submitInput(name: string) {
    if (!input) return
    const parent = input.mode === 'rename' ? parentPath(input.path) : input.parent
    const error = fileNameError(name, !project && parent === '')
    if (error) { setInputError(error); return }
    const path = joinPath(parent, name)
    try {
      if (input.mode === 'rename') {
        if (name !== baseName(input.path)) {
          const from = input.path
          await call('files.rename', { path: from, name })
          host.retarget(target, from, path)
          history.push({ label: 'Renomear', undo: async () => { await call('files.rename', { path, name: baseName(from) }); host.retarget(target, path, from) },
            redo: async () => { await call('files.rename', { path: from, name }); host.retarget(target, from, path) } })
        }
      } else if (input.mode === 'folder') {
        await call('files.mkdir', { path })
        history.push({ label: 'Nova pasta', undo: () => call('files.trash', { paths: [path] }).then(() => {}), redo: () => call('files.mkdir', { path }).then(() => {}) })
      } else {
        await call('files.create', { path })
        history.push({ label: 'Novo arquivo',
          undo: () => undoCreatedFile(async () => String((await call('files.read', { path })).content), async () => { await call('files.trash', { paths: [path] }); host.closeFiles(target, [path]) }),
          redo: () => call('files.create', { path }).then(() => {}) })
        openFile(path)
      }
      setInput(undefined); setFocus(path); setSelection({ paths: [path], anchor: path })
      reload([parent])
      requestAnimationFrame(() => scroller.current?.focus())
    } catch (err) {
      const message = errorText(err)
      setInputError(/EEXIST|Já existe/.test(message) ? 'Já existe um item com esse nome' : message)
    }
  }

  async function duplicate(path: string) {
    try {
      const copy = String((await call('files.duplicate', { path })).path)
      history.push({ label: 'Duplicar', undo: () => call('files.trash', { paths: [copy] }).then(() => {}), redo: () => call('files.duplicate', { path }).then(() => {}) })
      reload([parentPath(path)]); setFocus(copy); setSelection({ paths: [copy], anchor: copy })
    } catch (err) { say(errorText(err), true) }
  }

  async function move(paths: string[], to: string) {
    const items = paths.filter(p => parentPath(p) !== to)
    if (!items.length || host.archived) return
    if (items.some(p => isInside(to, p))) { say('Não é possível mover uma pasta para dentro dela mesma', true); return }
    try {
      const moved = (await call('files.move', { paths: items, to })).paths as string[]
      for (const [i, from] of items.entries()) host.retarget(target, from, moved[i])
      history.push({ label: 'Mover',
        undo: async () => {
          for (const [i, path] of moved.entries()) { await call('files.move', { paths: [path], to: parentPath(items[i]) }); host.retarget(target, path, items[i]) }
        },
        redo: async () => { await call('files.move', { paths: items, to }); for (const [i, from] of items.entries()) host.retarget(target, from, moved[i]) } })
      reload([to, ...items.map(parentPath)]); expand(to)
      setSelection({ paths: moved, anchor: moved[0] }); setFocus(moved[0])
    } catch (err) { say(errorText(err), true) }
  }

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
      await call('files.trash', { paths: trash.paths })
      host.closeFiles(target, trash.paths)
      reload(trash.paths.map(parentPath))
      setSelection({ paths: [] }); setTrash(undefined)
    } catch (err) { setTrash({ ...trash, busy: false, error: errorText(err) }) }
  }

  async function step(direction: 'undo' | 'redo') {
    try {
      const op = await history[direction]()
      if (op) { refresh(); say(`${direction === 'undo' ? 'Desfeito' : 'Refeito'}: ${op.label}`) }
    } catch (err) { say(errorText(err), true) }
  }

  const selected = selection.paths.length ? selection.paths : focus ? [focus] : []
  function act(item: MenuItem, row?: Extract<Row, { kind: 'entry' }>) {
    const folder = row ? (row.directory ? row.path : parentPath(row.path)) : ''
    const paths = row && selection.paths.includes(row.path) ? selection.paths : row ? [row.path] : []
    if (item === 'newFile' || item === 'newFolder') startCreate(item === 'newFile' ? 'file' : 'folder', folder)
    else if (item === 'rename' && row) { setInputError(''); setInput({ mode: 'rename', path: row.path }) }
    else if (item === 'duplicate' && row) void duplicate(row.path)
    else if (item === 'copyPath' || item === 'copyRelativePath')
      void navigator.clipboard.writeText(clipboardPaths(paths, root, item === 'copyPath' ? 'absolute' : 'relative')).then(() => say(paths.length > 1 ? 'Caminhos copiados' : 'Caminho copiado'))
    else if (item === 'mention' && row) host.mention?.(joinPath(root, row.path))
    else if (item === 'reveal' && row) void call('files.reveal', { path: row.path }).catch(err => say(errorText(err), true))
    else if (item === 'vscode' && row) void call('editor.open', { path: row.path }).catch(err => say(errorText(err), true))
    else if (item === 'trash') void askTrash(paths)
  }

  function activate(row: Row, event: MouseEvent) {
    if (row.kind !== 'entry') return
    const mode = event.ctrlKey || event.metaKey ? 'toggle' : event.shiftKey ? 'range' : 'replace'
    setSelection(current => selectRows(current, row.path, mode, rows))
    setFocus(row.path)
    if (mode !== 'replace') return
    if (row.directory) toggle(row.path)
    else openFile(row.path)
  }

  function keyDown(event: KeyboardEvent<HTMLDivElement>) {
    if ((event.target as HTMLElement).tagName === 'INPUT') return
    const row = index >= 0 ? rows[index] : undefined
    const entry = row?.kind === 'entry' ? row : undefined
    const ctrl = event.ctrlKey || event.metaKey
    if (ctrl && event.key.toLowerCase() === 'z') { event.preventDefault(); void step(event.shiftKey ? 'redo' : 'undo'); return }
    if (ctrl && event.key.toLowerCase() === 'y') { event.preventDefault(); void step('redo'); return }
    if (event.key === 'F2' && entry && !host.archived) { event.preventDefault(); act('rename', entry); return }
    if (event.key === 'Delete' && selected.length && !host.archived) { event.preventDefault(); void askTrash(selected); return }
    if ((event.key === 'F10' && event.shiftKey) || event.key === 'ContextMenu') {
      event.preventDefault()
      const box = (entry && document.getElementById(rowId(entry.path)))?.getBoundingClientRect() ?? scroller.current!.getBoundingClientRect()
      setMenu({ x: box.left + 24, y: box.top + (entry ? box.height : 8), row: entry })
      return
    }
    const action = treeKey(event.key, index, rows)
    if (!action) return
    event.preventDefault()
    if (action.kind === 'move') {
      const next = rows[action.index]
      setFocus(next.path)
      if (next.kind === 'entry') setSelection({ paths: [next.path], anchor: next.path })
      virtualizer.scrollToIndex(action.index, { align: 'auto' })
    }
    else if (action.kind === 'expand') expand(action.path)
    else if (action.kind === 'collapse') collapse(action.path)
    else openFile(action.path)
  }

  // Dragging rows onto a folder moves them; holding over a closed folder for 600 ms opens it.
  const hover = useRef<{ path: string; timer: ReturnType<typeof setTimeout> }>(undefined)
  const dropTarget = (row?: Row) => row?.kind === 'entry' ? (row.directory ? row.path : parentPath(row.path)) : ''
  function dragStart(event: DragEvent, row: Extract<Row, { kind: 'entry' }>) {
    const paths = selection.paths.includes(row.path) ? selection.paths : [row.path]
    if (!selection.paths.includes(row.path)) setSelection({ paths, anchor: row.path })
    event.dataTransfer.setData(pathsType, JSON.stringify({ scope, paths }))
    event.dataTransfer.effectAllowed = 'move'
  }
  function dragOver(event: DragEvent, row?: Row) {
    if (host.archived || !event.dataTransfer.types.includes(pathsType)) return
    event.preventDefault(); event.stopPropagation()
    const to = dropTarget(row)
    if (drop !== to) setDrop(to)
    if (row?.kind === 'entry' && row.directory && !row.expanded && hover.current?.path !== row.path) {
      clearTimeout(hover.current?.timer)
      hover.current = { path: row.path, timer: setTimeout(() => expand(row.path), 600) }
    }
  }
  function dropOn(event: DragEvent, row?: Row) {
    event.preventDefault(); event.stopPropagation()
    clearTimeout(hover.current?.timer); hover.current = undefined; setDrop(undefined)
    try {
      const data = JSON.parse(event.dataTransfer.getData(pathsType)) as { scope: string; paths: string[] }
      if (data.scope === scope) void move(data.paths, dropTarget(row))
    } catch { /* Not rows of this tree. */ }
  }

  // Search: the scope's file list, read once per search, filtered as the person types.
  const [list, setList] = useState<{ files: string[]; truncated: boolean; error?: string }>()
  const searching = !!query.trim()
  useEffect(() => {
    if (!searching) { setList(undefined); return }
    let live = true
    void call('files.list', { path: '', recursive: true }).then(r => { if (live) setList({ files: r.files as string[], truncated: r.truncated === true }) },
      err => { if (live) setList({ files: [], truncated: false, error: errorText(err) }) })
    return () => { live = false }
  }, [searching, call])
  const results = useMemo(() => list ? searchFiles(list.files, query) : [], [list, query])

  const items = virtualizer.getVirtualItems()
  const rootRead = cache['']
  const nothing = rootRead?.entries && !rootRead.entries.length && !input
  return <div className="file-tree">
    {searching && <section className="tree-search" aria-label="Resultados da busca">
      {!list ? <p className="tree-note" role="status">Buscando…</p> : list.error ? <p className="tree-note" role="alert">{list.error}</p> : <>
        {list.truncated && <p className="tree-note">Mostrando os primeiros 5.000 arquivos</p>}
        {results.length ? <ul>{results.map(path => <li key={path}><button type="button" className="tree-result" title={path} onClick={() => openFile(path)}>
          <Icon name="file"/><span className="tree-name">{baseName(path)}</span><span className="tree-dir">{parentPath(path)}</span>
        </button></li>)}</ul> : <p className="tree-note">Nenhum arquivo com “{query.trim()}”</p>}
      </>}
    </section>}
    <div hidden={searching} className="tree-frame">
      {nothing && empty}
      {rootRead?.error && <p className="tree-note" role="alert">{rootRead.error}</p>}
      {/* biome-ignore lint/a11y/useSemanticElements: a virtualized tree has no native element; role tree with aria-activedescendant is the pattern. */}
      <div ref={scroller} className={`tree-scroll${drop === '' ? ' drop' : ''}`} role="tree" aria-label={label} aria-multiselectable tabIndex={0}
        aria-activedescendant={focus && index >= 0 ? rowId(focus) : undefined} hidden={!!nothing && !input}
        onKeyDown={keyDown} onContextMenu={event => { if (event.target === event.currentTarget || (event.target as HTMLElement).classList.contains('tree-space')) {
          event.preventDefault(); if (!host.archived) setMenu({ x: event.clientX, y: event.clientY }) } }}
        onDragOver={event => dragOver(event)} onDragLeave={event => { if (event.currentTarget === event.target) setDrop(undefined) }} onDrop={event => dropOn(event)}
        onFocus={() => { if (index < 0 && rows[0]) setFocus(rows[0].path) }}>
        <div className="tree-space" style={{ height: virtualizer.getTotalSize() }}>
          {items.map(item => {
            const row = rows[item.index]
            const style = { transform: `translateY(${item.start}px)`, paddingLeft: 6 + row.depth * 14 }
            if (row.kind === 'error') return <div key={row.path} id={rowId(row.path)} role="treeitem" tabIndex={-1} aria-level={row.depth + 1} aria-disabled className="tree-row tree-error" style={style}>
              <Icon name="alert"/><span className="tree-name">{row.message}</span></div>
            if (row.kind === 'input') return <div key={row.path} className="tree-row tree-input" style={style}>
              <Icon name={row.mode === 'folder' ? 'folder' : row.mode === 'rename' ? 'edit' : 'file'}/>
              <NameField initial={row.name} label={row.mode === 'rename' ? `Novo nome de ${row.name}` : row.mode === 'folder' ? 'Nome da nova pasta' : 'Nome do novo arquivo'}
                error={inputError} onChange={() => setInputError('')} onSubmit={name => void submitInput(name)}
                onCancel={() => { setInput(undefined); setInputError(''); scroller.current?.focus() }}/>
            </div>
            const letter = !row.directory ? decor?.files.get(row.path) : undefined
            const changed = row.directory && decor?.folders.has(row.path)
            const isSelected = selection.paths.includes(row.path)
            // The tree's container takes the keys (aria-activedescendant); a row only answers the pointer.
            // biome-ignore lint/a11y/useKeyWithClickEvents: the keyboard reaches rows through the tree's own onKeyDown.
            return <div key={row.path} id={rowId(row.path)} role="treeitem" tabIndex={-1} aria-level={row.depth + 1} aria-selected={isSelected}
              aria-expanded={row.directory ? row.expanded : undefined} title={row.path} draggable={!host.archived}
              className={`tree-row${isSelected ? ' selected' : ''}${row.path === focus ? ' focused' : ''}${row.path === active ? ' active' : ''}${drop === row.path && row.directory ? ' drop' : ''}${letter ? ` git-${letter}` : ''}`}
              style={style} onClick={event => activate(row, event)}
              onContextMenu={event => {
                event.preventDefault(); event.stopPropagation()
                if (!selection.paths.includes(row.path)) setSelection({ paths: [row.path], anchor: row.path })
                setFocus(row.path); setMenu({ x: event.clientX, y: event.clientY, row })
              }}
              onDragStart={event => dragStart(event, row)} onDragOver={event => dragOver(event, row)} onDrop={event => dropOn(event, row)}
              onDragEnd={() => { setDrop(undefined); clearTimeout(hover.current?.timer); hover.current = undefined }}>
              <span className="tree-twisty">{row.directory && <Icon name="chevronRight"/>}</span>
              <Icon name={row.directory ? (row.expanded ? 'folderOpen' : 'folder') : 'file'}/>
              <span className="tree-name">{row.name}</span>
              {row.loading && <span className="tree-dir">…</span>}
              {letter && <span className="tree-git" title={`Git: ${letter}`}>{letter}</span>}
              {changed && <span className="tree-dot" aria-hidden="true"/>}
            </div>
          })}
        </div>
      </div>
    </div>
    {notice && <p className={`tree-notice${notice.error ? ' error' : ''}`} role={notice.error ? 'alert' : 'status'}>
      <span>{notice.text}</span><button type="button" className="icon-button" aria-label="Fechar aviso" onClick={() => setNotice(undefined)}><Icon name="close"/></button></p>}
    {menu && <ContextMenu x={menu.x} y={menu.y} label={menu.row ? `Ações de ${menu.row.name}` : 'Ações da pasta'} onClose={() => setMenu(undefined)}>
      {menuItems(menu.row, !!host.archived).map(item => <button key={item} type="button" role="menuitem" className={item === 'trash' ? 'menu-danger' : undefined}
        disabled={item === 'mention' && !host.mention} title={item === 'mention' && !host.mention ? 'Abra uma sessão para mencionar arquivos' : undefined}
        onClick={() => act(item, menu.row)}><span>{menuLabels[item]}</span>{item === 'rename' && <kbd>F2</kbd>}{item === 'trash' && <kbd>Del</kbd>}</button>)}
    </ContextMenu>}
    {trash && <ConfirmDialog title={trash.paths.length === 1 ? `Mover ${baseName(trash.paths[0])} para a lixeira?` : `Mover ${trash.paths.length} itens para a lixeira?`}
      confirm="Mover para a lixeira" tone="danger" busy={trash.busy} error={trash.error} onClose={() => setTrash(undefined)} onConfirm={() => void confirmTrash()}>
      <p>Os itens ficam na lixeira do sistema e podem ser recuperados por lá.</p>
      {trash.unsaved.map(name => <p key={name} className="attention-text">{name} tem alterações não salvas, que serão perdidas</p>)}
    </ConfirmDialog>}
  </div>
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
  return <span className="tree-field">
    <input ref={field} aria-label={label} aria-invalid={!!error} value={name} spellCheck={false} autoComplete="off"
      onChange={e => { setName(e.target.value); onChange() }}
      onKeyDown={e => { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); onSubmit(name) } if (e.key === 'Escape') { e.preventDefault(); onCancel() } }}
      onBlur={() => { if (!error && name === initial) onCancel() }}/>
    {error && <span className="tree-field-error" role="alert">{error}</span>}
  </span>
}

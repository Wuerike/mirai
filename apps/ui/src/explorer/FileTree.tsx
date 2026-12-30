import {TrashDialog} from './TrashIssue'
import {trashController,trashSelection} from './trashRecovery'
import {transfersFor} from './TransferIssue'
import {transferCause} from './transferRecovery'
import {NameIssue} from './NameIssue'
import {nameController,nameParent,nameLocked} from './nameRecovery'
import {TreeIssue} from './TreeIssue'
import {checkDrafts,directoryReader,treeFailure} from './treeRecovery'
import type {ActionReport} from '../tabs/tabRecovery'
import {detailCall} from '../projects/projectDetails'
import {useRootTools} from './RootIssue'
import { MenuItem, Input, IconButton, ContextMenu } from '../ui'
import {FileIcon} from "./FileIcon"
import {useAppearance} from "../settings/appearance"
import { shortcut } from '../settings/keyboard'
import { t } from '../settings/text'
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties, type DragEvent, type KeyboardEvent, type MouseEvent, type ReactNode, type RefObject } from 'react'
import { useVirtualizer } from '@tanstack/react-virtual'
import { command, isInside, type Data, type Status, type Target, type WorkspaceTab } from '@mirai/contracts'
import { Icon } from '../Icon'
import { loadEditor,pendingInFolder } from '../files/editorDrafts'
import {SearchIssue} from './SearchIssue'
import {searchReader} from './searchRecovery'
import { clipboard, systemFiles, useClip } from './clipboard'
import { createdFile, createdFolder, duplicated, moved as movedOp, pasted, renamed } from './operations'
import { gitClass, gitLetterNames, pathsType, menuItems, menuKeys, menuLabels, pasteSource, decorations, treeExpansionForKey, type MenuItem as TreeAction } from './rules'
import { ancestors, baseName, clipboardPaths, fileKind, joinPath, parentPath, projectRows, searchFiles, selectRows, treeKey, typeahead, withDeletedPaths, type Input as TreeInput, type Row } from './tree'
import { visibleFiles } from './visibleFiles'

/** Keyboard navigation across roots in the panel. */
export interface TreeControls {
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
  title: string; icon: 'files' | 'project'; detail?: ReactNode; meta?: ReactNode
  collapsed: boolean; toggle: (open?: boolean) => void
}

const rowHeight = 24 // Estimate for --h-xs. The virtualizer measures expanded inline editors.
const indent = 14
const headHeight = 32
type Names=ReturnType<typeof nameController>
const trashManagers=new Map<string,ReturnType<typeof trashController>>()
function trashFor(scope:string){
  let manager=trashManagers.get(scope)
  if(!manager){
    const target=JSON.parse(scope) as Target
    manager=trashController(target,request=>window.mirai!.command(request),path=>pendingInFolder(target,path))
    trashManagers.set(scope,manager)
  }
  return manager
}
const editors=new Map<string,Names>()
function namesFor(scope:string){
  let names=editors.get(scope)
  if(!names){
    const target=JSON.parse(scope) as Target
    names=nameController(target,request=>window.mirai!.command(request),path=>pendingInFolder(target,path))
    editors.set(scope,names)
  }
  return names
}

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
  useAppearance()
  const scope = JSON.stringify(target)
  const transfer=transfersFor(target)
  const {history}=transfer
  const call = useCallback((action: string, payload: Data = {}) => window.mirai!.command(command(action, JSON.parse(scope) as Target, payload)), [scope])
  const reader=useMemo(()=>directoryReader(JSON.parse(scope) as Target,request=>window.mirai!.command(request)),[scope])
  const {cache,root,issues,busy}=useSyncExternalStore(reader.subscribe,reader.get,reader.get)
  const {load}=reader
  const [watch,setWatch]=useState<ActionReport>()
  const [deleted,setDeleted]=useState<{path:string;issue:ActionReport}>()
  const [inspection,setInspection]=useState<{paths:string[];issue:ActionReport}>()
  const [opening,setOpening]=useState(false)
  const [checking,setChecking]=useState(false)
  const inspectionId=useRef(0)
  const expandedSet = useMemo(() => new Set(expanded), [expanded])
  const latest = useRef({ expanded, setExpanded })
  latest.current = { expanded, setExpanded }
  const { collapsed } = head
  const tools=useRootTools(target,head.title,host,()=>headRef.current?.focus())

  const openRequest = useRef(0)
  useEffect(()=>()=>{++openRequest.current;++inspectionId.current},[])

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
    const handle=visibleFiles.observe(JSON.parse(scope) as Target,'directories',[],reload,setWatch)
    subscription.current=handle
    return ()=>{ handle.close(); subscription.current=undefined }
  }, [observing,scope,reload])
  // biome-ignore lint/correctness/useExhaustiveDependencies: a replacement subscription needs the same paths even if the tree is unchanged.
  useEffect(() => {
    const reachable = (dir:string) => [...ancestors(dir),dir].every(path=>
      cache[parentPath(path)]?.entries?.some(entry=>entry.directory && entry.name===baseName(path)))
    subscription.current?.setPaths(['', ...(collapsed || query.trim() ? [] : expanded.filter(reachable))])
  }, [collapsed,expanded,cache,query,observing,scope,reload])

  const names=useMemo(()=>namesFor(scope),[scope])
  const edit=useSyncExternalStore(names.subscribe,names.get,names.get)
  const input=edit?.input
  const requestFocus=useRef(false)
  const [selection, setSelection] = useState<{ paths: string[]; anchor?: string }>({ paths: [] })
  const [focus, setFocus] = useState<string>()
  const [menu, setMenu] = useState<{ x: number; y: number; row?: Extract<Row, { kind: 'entry' }> }>()
  const bin=useMemo(()=>trashFor(scope),[scope])
  const trash=useSyncExternalStore(bin.subscribe,bin.get,bin.get)
  const [drop, setDrop] = useState<string>()
  const visible = useMemo(() => withDeletedPaths(cache, decor?.deleted.keys() ?? []), [cache, decor])
  const rows = useMemo(() => projectRows(visible, expandedSet, input), [visible, expandedSet, input])
  const index = rows.findIndex(r => r.path === focus)
  const searching = !!query.trim()
  const shown = !collapsed && !searching

  // The rows live in the panel's scroll area, below the headings and roots above them: the virtualizer starts at that offset.
  const treeRef = useRef<HTMLDivElement>(null)
  const headRef = useRef<HTMLButtonElement>(null)
  const recovery=useRef<{button:Element;dir?:string}>(undefined)
  function retryRead(dir?:string){
    if(document.activeElement)recovery.current={button:document.activeElement,dir}
    if(dir===undefined)subscription.current?.retry()
    else void load(dir,true)
  }
  useLayoutEffect(()=>{
    const prior=recovery.current
    if(!prior||prior.button.isConnected)return
    recovery.current=undefined
    if(!observing||document.activeElement!==document.body)return
    if(prior.dir&&treeRef.current){
      setFocus(prior.dir)
      treeRef.current.focus()
    }else headRef.current?.focus()
  })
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
  const openFile = async (path: string,retry=false) => {
    const request = ++openRequest.current
    // The status poll may still show a deletion on its previous side of the index.
    let staged: boolean | undefined
    setOpening(true)
    if (retry||decor?.deleted.has(path)) {
      try {
        const status = await detailCall(request=>window.mirai!.command(request),command('git.status',target)) as unknown as Status
        staged = decorations(status).deleted.get(path)
      } catch (error) {
        if (request === openRequest.current){
          setOpening(false)
          setDeleted({path,issue:treeFailure('git.status',error,deleted?.path===path?deleted.issue:undefined)})
        }
        return
      }
    }
    if (request !== openRequest.current) return
    setOpening(false)
    setDeleted(undefined)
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
    beginName({mode,parent})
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
    focus: where => shown && focusRow(where === 'first' ? 0 : rows.length - 1),
  })

  function beginName(next:TreeInput){
    if(host.archived)return
    requestFocus.current=true
    if(edit){
      const at=rows.findIndex(row=>row.kind==='input')
      if(at>=0)virtualizer.scrollToIndex(at)
      treeRef.current?.querySelector<HTMLInputElement>('.tree-input input')?.focus()
      return
    }
    const identity=next.mode==='rename'?cache[parentPath(next.path)]?.entries?.find(item=>item.name===baseName(next.path))?.identity:undefined
    names.begin(next,identity)
  }
  useLayoutEffect(()=>{
    if(!requestFocus.current||!input||!shown)return
    const at=rows.findIndex(row=>row.kind==='input')
    if(at>=0)virtualizer.scrollToIndex(at,{align:'auto'})
  },[input,rows,shown,virtualizer])
  function cancelName(){
    if(!edit)return
    names.cancel()
    if(names.get())return
    if(edit.issue)reload([nameParent(edit.input)])
    ;(treeRef.current??headRef.current)?.focus({preventScroll:true})
  }
  function submitName(){
    if(!edit||host.archived&&edit.issue?.outcome!=='unknown')return
    if(edit.input.mode==='rename'&&baseName(edit.input.path)===edit.name&&!nameLocked(edit)){
      cancelName()
      return
    }
    void names.submit()
  }
  useLayoutEffect(()=>{
    if(!edit?.confirmed)return
    const done=names.take()
    if(!done)return
    const {input,path}=done
    const tracked=transfer.tracked(target,[path],done.identities)
    if(input.mode==='rename'){
      const from=input.path
      host.retarget(target,from,path)
      history.push(renamed(tracked,from,path,(a,b)=>transfer.dispatch(latest=>latest.retarget(target,a,b))))
      if(expanded.some(dir=>isInside(dir,from)))setExpanded(expanded.map(dir=>isInside(dir,from)?path+dir.slice(from.length):dir))
    }else if(input.mode==='folder')history.push(createdFolder(tracked,path))
    else{
      history.push(createdFile(tracked,path,gone=>transfer.dispatch(latest=>latest.closeFiles(target,[gone]))))
      if(observing)host.open({kind:'file',target,path})
    }
    setFocus(path)
    setSelection({paths:[path],anchor:path})
    reload([nameParent(input)])
    if(treeRef.current?.contains(document.activeElement))treeRef.current.focus({preventScroll:true})
  },[edit,names,host,target,transfer,history,observing,reload,expanded,setExpanded])

  function duplicate(path:string){
    if(host.archived)return
    return transfer.run('files.duplicate',async()=>{
      const {paths,ids}=await transfer.execute(target,'files.duplicate',{path})
      const copy=paths[0]
      history.push(duplicated(transfer.tracked(target,paths,ids),path,copy))
      reload([parentPath(path)])
      setFocus(copy)
      setSelection({paths,anchor:copy})
    })
  }

  function move(paths:string[],to:string,cut?:ReturnType<typeof clipboard.get>){
    if(host.archived)return
    return transfer.run('files.move',async()=>{
      const items=paths.filter(p=>parentPath(p)!==to).filter((p,_,all)=>!all.some(o=>o!==p&&isInside(p,o)))
      if(items.some(p=>isInside(to,p)))throw transferCause('cannotMoveAFolderIntoItself')
      if(!items.length){if(cut&&clipboard.get()===cut)clipboard.set(undefined);return}
      const {paths:moved,ids}=await transfer.execute(target,'files.move',{paths:items,to})
      const completed=items.slice(0,moved.length)
      const follow=(from:string,destination:string)=>transfer.dispatch(latest=>latest.retarget(target,from,destination))
      completed.forEach((from,i)=>{follow(from,moved[i])})
      history.push(movedOp(transfer.tracked(target,moved,ids),completed,moved,to,follow))
      if(cut&&clipboard.get()===cut){
        const remaining=items.slice(completed.length)
        clipboard.set(remaining.length?{...cut,paths:remaining}:undefined)
      }
      reload([to,...completed.map(parentPath)])
      if(to)expand(to)
      setSelection({paths:moved,anchor:moved[0]})
      setFocus(moved[0])
    })
  }

  const clip=useClip()
  const cutPaths=clip?.cut&&clip.scope===scope?new Set(clip.paths):undefined
  const clipGeneration=useRef(0)
  async function readFiles(){
    try{return await systemFiles()}
    catch{
      await transfer.run('mirai:clipboardFiles',async()=>{throw transferCause('clipboardUnavailable')})
    }
  }
  async function copyOut(paths:string[],cut:boolean){
    if(!paths.length||cut&&host.archived)return
    ++clipGeneration.current
    await clipboard.prepare(async()=>{
      const system=await readFiles()
      return system?{scope,root,paths,cut,system}:undefined
    })
    if(clipboard.get()?.paths!==paths)return
    const many=paths.length>1
    say(t('pasteSelectionShortcutHint',cut?t(many?'itemsCut':'itemCut'):t(many?'itemsCopied':'copied'),'',many?t('itemCount',paths.length):baseName(paths[0]),shortcut('tree.paste','Mod+V')))
  }
  async function paste(folder:string){
    if(host.archived)return
    const id=++clipGeneration.current
    const pending=clipboard.pending()
    if(pending){
      await pending
      if(!clipboard.get()||clipboard.pending()||id!==clipGeneration.current)return
    }
    const current=clipboard.get()
    const system=await readFiles()
    if(!system||id!==clipGeneration.current||current!==clipboard.get())return
    const how=pasteSource(current,system,scope)
    const own=how.kind==='copy'&&how.from==='tree'&&current?.scope===scope?current.paths.find(p=>isInside(folder,p)):undefined
    const to=own===undefined?folder:parentPath(own)
    if(how.kind==='none')say(t('emptyClipboardHint'))
    else if(how.kind==='otherScope')await transfer.run('files.move',async()=>{throw transferCause('transferScope')})
    else if(how.kind==='move')await move(how.paths,to,current)
    else await copyIn(how.sources,to)
  }
  function copyIn(sources:string[],to:string,from?:string){
    if(host.archived)return
    return transfer.run('files.copy',async()=>{
      if(!sources.length||sources.some(source=>!source))throw transferCause('transferDrag')
      const {paths:copies,ids}=await transfer.execute(target,'files.copy',{sources,to})
      const tracked=transfer.tracked(target,copies,ids)
      history.push(pasted(tracked,sources.slice(0,copies.length),to,copies,gone=>transfer.dispatch(latest=>latest.closeFiles(target,gone))))
      setSelection({paths:copies,anchor:copies[0]})
      setFocus(copies[0])
      if(from&&copies.length===sources.length)say(t('copiedWithOriginalLocation',head.title,from))
      head.toggle(true)
      reload([to])
      if(to)expand(to)
    })
  }
  const folderOf = (row?: Row) => row?.kind === 'entry' ? (row.directory ? row.path : parentPath(row.path)) : ''

  async function askTrash(selection: string[]) {
    if(host.archived||checking)return
    const paths=trashSelection(selection)
    if(!paths.length)return
    if(bin.get()){void bin.start(paths);return}
    const id=++inspectionId.current
    setChecking(true)
    try{
      const unsaved=await checkDrafts(paths,host.openPaths(target),path=>loadEditor({kind:'file',target,path}))
      if(id!==inspectionId.current)return
      setInspection(undefined)
      void bin.start(paths,unsaved.length>0)
    }catch(error){
      if(id===inspectionId.current)setInspection({paths,issue:treeFailure('draft.read',error,inspection?.paths===paths?inspection.issue:undefined)})
    }finally{if(id===inspectionId.current)setChecking(false)}
  }
  useLayoutEffect(()=>{
    if(!trash?.removed)return
    const applied=bin.take()
    if(!applied)return
    const {paths,removed}=applied
    transfer.dispatch(latest=>latest.closeFiles(target,removed))
    reload(removed.map(parentPath))
    setSelection({paths,anchor:paths[0]})
    setFocus(paths[0])
    if(clip?.scope===scope&&clip.paths.some(path=>removed.some(item=>isInside(path,item))))clipboard.set(undefined)
  },[trash,bin,target,transfer,reload,clip,scope])

  async function step(direction:'undo'|'redo'){
    if(host.archived)return
    await transfer.run(direction==='undo'?'tree.undo':'tree.redo',async()=>{
      const op=await history[direction]()
      if(op){refresh();say(t(direction==='undo'?'undone':'redone')+' · '+op.label)}
    })
  }

  const selected = selection.paths.length ? selection.paths : focus ? [focus] : []
  function act(item: TreeAction, row?: Extract<Row, { kind: 'entry' }>) {
    const folder = folderOf(row)
    // Without a row the item acts on the root itself.
    const paths = row && selection.paths.includes(row.path) ? selection.paths : row ? [row.path] : ['']
    if (item === 'newFile' || item === 'newFolder') startCreate(item === 'newFile' ? 'file' : 'folder', folder)
    else if (item === 'cut' || item === 'copy') void copyOut(paths, item === 'cut')
    else if (item === 'paste') void paste(folder)
    else if (item === 'rename' && row) beginName({mode:'rename',path:row.path})
    else if (item === 'duplicate' && row) void duplicate(row.path)
    else if (item === 'copyPath' || item === 'copyRelativePath')
      void transfer.run('clipboard.writeText',async()=>{
        if(item==='copyPath'&&!root)throw transferCause('transferPath')
        await navigator.clipboard.writeText(clipboardPaths(paths,root,item==='copyPath'?'absolute':'relative'))
        say(paths.length>1?t('pathsCopied'):t('pathCopied'))
      })
    else if (item === 'mention' && row) host.mention?.(joinPath(root, row.path))
    else if (item === 'reveal'&&!row)tools.reveal()
    else if (item === 'reveal') void transfer.run('files.reveal',async()=>{await call('files.reveal',{path:row?.path??''})})
    else if (item === 'vscode' && row) void transfer.run('editor.open',async()=>{await call('editor.open',{path:row.path})})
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
    if (!event.currentTarget.contains(event.target as Node) || (event.target as HTMLElement).closest('.tree-input')) return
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
    try {
      if (!event.dataTransfer.types.includes(pathsType)) {
        const sources = [...event.dataTransfer.files].map(file => window.mirai?.pathForFile?.(file) ?? '')
        void copyIn(sources, dropTarget(row))
        return
      }
      const data = JSON.parse(event.dataTransfer.getData(pathsType)) as { scope: string; root: string; title: string; paths: string[] }
      if(!Array.isArray(data.paths)||!data.paths.length||!data.paths.every(path=>typeof path==='string'&&
        !path.split('/').some(part=>!part||part==='.'||part==='..'))||!data.root)throw Error()
      if (data.scope === scope) void move(data.paths, dropTarget(row))
      else void copyIn(data.paths.map(p => `${data.root.replace(/\/+$/, '')}/${p}`), dropTarget(row), data.title)
    } catch { void transfer.run('files.copy',async()=>{throw transferCause('transferDrag')}) }
  }
  const dropArea = {
    onDragOver: (event: DragEvent) => dragOver(event), onDrop: (event: DragEvent) => dropOn(event),
    onDragLeave: (event: DragEvent) => { if (event.currentTarget === event.target) setDrop(undefined) },
  }

  const search=useMemo(()=>searchReader(JSON.parse(scope) as Target,request=>window.mirai!.command(request)),[scope])
  const list=useSyncExternalStore(search.subscribe,search.snapshot)
  const retryButton=useRef<Element|null>(null)
  useEffect(()=>{
    if(!searching)return
    void search.read()
    return search.clear
  },[searching,search])
  useLayoutEffect(()=>{
    if(list?.busy)return
    const button=retryButton.current
    retryButton.current=null
    if(searching&&button&&!button.isConnected&&document.activeElement===document.body)
      headRef.current?.closest('.right-sidebar')?.querySelector<HTMLInputElement>('.explorer-search input')?.focus()
  },[list,searching])
  const results=useMemo(()=>list?searchFiles(list.files,query,201):[],[list,query])

  const field=edit&&<NameField edit={edit} focusRequested={requestFocus} change={names.edit} submit={submitName} cancel={cancelName}/>
  const items = virtualizer.getVirtualItems()
  const rootRead = visible['']
  const nothing = !issues.has('') && !!rootRead?.entries && !rootRead.entries.length && !input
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
      <span className="tree-head-tools" data-density="compact">
        {!host.archived && <>
          <IconButton icon="newFile" label={t('newFileInFolder', head.title)} title={t('newFile')} onClick={() => startCreate('file')}/>
          <IconButton icon="newFolder" label={t('newFolderInFolder', head.title)} title={t('newFolder')} onClick={() => startCreate('folder')}/>
        </>}
        {tools.menu}
      </span>
    </div>
    {tools.notice}
    {trash&&<TrashDialog manager={bin} state={trash}/>}
    {edit&&(!shown||!rows.some(row=>row.kind==='input'))&&<div className="tree-input tree-name-pending">{field}</div>}
    {deleted&&<TreeIssue {...deleted.issue} issue={deleted.issue} busy={opening}
      recover={()=>void openFile(deleted.path,true)} cancel={()=>{setDeleted(undefined);headRef.current?.focus()}}/>}
    {inspection&&<TreeIssue {...inspection.issue} issue={inspection.issue} busy={checking}
      recover={()=>void askTrash(inspection.paths)} cancel={()=>{setInspection(undefined);headRef.current?.focus()}}/>}
    {watch&&!issues.has('')&&<TreeIssue {...watch} issue={watch} recover={()=>retryRead()}/>}
    {!collapsed && searching && <div className="tree-search">
      {!list || list.busy&&!list.cause ? <p className="tree-note" role="status">{t('searching')}</p> : <>
        {list.cause&&<SearchIssue stale={list.stale} cause={list.cause} busy={list.busy} inaccessible={list.inaccessible}
          recover={()=>{retryButton.current=document.activeElement;void search.read()}}/>}
        {list.truncated && <p className="tree-note search-truncated" role="status">{t('fileSearchResultLimit')}</p>}
        {results.length>200&&<p className="tree-note search-limit" role="status">{t('searchMatchesLimit')}</p>}
        {results.length ? <ul aria-label={t('fileResultsInFolder', head.title)}>{results.slice(0,200).map(path => <li key={path}><button type="button" className="tree-result" onClick={() => openFile(path)}>
          <FileIcon name={baseName(path)}/><span className="tree-name">{baseName(path)}</span><span className="tree-dir">{parentPath(path)}</span>
        </button></li>)}</ul> : !list.cause&&!list.truncated&&<p className="tree-note search-empty" role="status">{t('noMatchingFilePrefix')}{query.trim()}”</p>}
      </>}
    </div>}
    {shown && <>
      {[...issues].map(([dir,issue])=>(!dir||expandedSet.has(dir)&&!issues.has(''))&&
        <TreeIssue key={dir} {...issue} issue={issue} folder={dir} stale={!!cache[dir]?.entries} busy={busy.has(dir)} recover={()=>retryRead(dir)}/>)}
      {nothing&&<p className="tree-note tree-empty" role="status">{t('treeReadEmpty')}</p>}
      <div ref={treeRef} className={`tree-rows${drop === '' ? ' drop' : ''}`} role="tree" aria-label={label} aria-multiselectable tabIndex={nothing ? -1 : 0}
        aria-activedescendant={focus && index >= 0 ? rowId(focus) : undefined} style={{ height: virtualizer.getTotalSize() }}
        onKeyDown={keyDown} onContextMenu={event => { if (event.target === event.currentTarget) { event.preventDefault(); setMenu({ x: event.clientX, y: event.clientY }) } }}
        {...dropArea} onFocus={() => { if (index < 0 && rows[0]) setFocus(rows[0].path) }}>
        {items.map(item => {
          const row = rows[item.index]
          const depth = row.depth + 1
          const style = { transform: `translateY(${item.start - margin}px)`, paddingLeft: 6 + depth * indent, '--depth': depth } as CSSProperties
          if (row.kind === 'error') return <div key={row.path} id={rowId(row.path)} role="treeitem" tabIndex={-1} aria-level={row.depth + 1} aria-disabled className="tree-row tree-error" style={style}>
            <Icon name="errorOctagon"/><span className="tree-name" title={row.message}>{row.message}</span></div>
          if (row.kind === 'input') return <div key={row.path} className="tree-row tree-input" data-index={item.index} ref={virtualizer.measureElement} style={style}>
            <span className="tree-twisty"/>
            <Icon name={row.mode === 'folder' ? 'folder' : row.mode === 'rename' ? 'edit' : 'file'}/>
            {field}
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
        {group.map(item => <MenuItem key={item} danger={item === 'trash'}
          disabled={item === 'mention' && !host.mention||item==='reveal'&&!menu.row&&tools.blocked} title={item === 'mention' && !host.mention ? t('mentionRequiresOpenSession') : undefined}
          onClick={() => act(item, menu.row)}><span>{menuLabels[item]}</span>{menuKeys[item] && <kbd>{menuKeys[item]}</kbd>}</MenuItem>)}
      </div>)}
    </ContextMenu>}
  </section>
}

/** The name field of a new item or a rename: Enter confirms, Esc cancels, the name without its extension starts selected. */
function NameField({edit,focusRequested,change,submit,cancel}:{
  edit:NonNullable<ReturnType<Names['get']>>;focusRequested:{current:boolean};change:(value:string)=>void;submit:()=>void;cancel:()=>void
}){
  const field=useRef<HTMLInputElement>(null)
  const errorId=useId()
  const {issue,busy,input,name}=edit
  const label=input.mode==='rename'?t('renameEntryPrompt',baseName(input.path)):t(input.mode==='folder'?'newFolderName':'newFileName')
  useLayoutEffect(()=>{
    const el=field.current
    if(!el||!focusRequested.current)return
    focusRequested.current=false
    el.focus()
    const dot=name.lastIndexOf('.')
    el.setSelectionRange(0,dot>0?dot:name.length)
  })
  useLayoutEffect(()=>{
    if(!issue||!field.current?.parentElement?.contains(document.activeElement))return
    const frame=requestAnimationFrame(()=>field.current?.parentElement?.scrollIntoView({block:'nearest',inline:'nearest'}))
    return ()=>cancelAnimationFrame(frame)
  },[issue])
  return <div className="tree-field">
    <Input ref={field} aria-label={label} aria-invalid={!!issue} aria-describedby={issue?errorId:undefined}
      value={name} readOnly={nameLocked(edit)} spellCheck={false} autoComplete="off"
      onChange={e=>change(e.target.value)}
      onKeyDown={e=>{
        e.stopPropagation()
        if(e.nativeEvent.isComposing)return
        if(e.key==='Enter'){e.preventDefault();submit()}
        if(e.key==='Escape'){e.preventDefault();cancel()}
      }}
      onBlur={()=>{if(!issue&&!busy&&!name)cancel()}}/>
    {issue&&<NameIssue {...issue} issue={issue} busy={busy} id={errorId} cancel={cancel} review={edit.review}
      recover={()=>{if(issue.outcome==='unknown')submit();else if(issue.outcome==='changed')cancel();else field.current?.focus()}}/>}
  </div>
}

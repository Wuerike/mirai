import {TransferIssue,transfersFor} from './TransferIssue'
import {checkedBase,monitorBase,type BaseMonitor} from './baseMonitor'
import {detailCall} from '../projects/projectDetails'
import { ExplorerSearch } from './ExplorerSearch'
import { IconButton, Button, Recovery, RecoveryLayer, RecoverySource } from '../ui'
import { ExplorerTabs } from './ExplorerTabs'
import { t } from '../settings/text'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { changedCount, command, type Target } from '@mirai/contracts'
import { Icon } from '../Icon'
import {currentChecks,pullReader,type PullInfo} from './checksRecovery'
import { RootIssue } from './RootIssue'
import { useExplorerView } from './ExplorerView'
import { availableRoot,checkoutFailure,rootController,type RootProject } from './rootRecovery'
import { Preparation } from '../workspaces/Preparation'
import type { WorkspaceProject } from '../worktrees/ProjectRow'
import type { Activity } from '../workspaces/WorkspaceForm'
import { Changes } from './Changes'
import { Checks } from './Checks'
import { FileTree, type TreeControls, type TreeHost } from './FileTree'
import { badgeText, checksDot, checksRefresh, decorations, draftsKey, rootOpen, toggleCollapsed, type SavedView } from './rules'

import {indexFor,releaseIndexes,type IndexController,type StatusEntry} from './changesRecovery'
const checkNames = { get failed(){return t('failingChecks')}, get pending(){return t('runningChecks')} }

export const checkoutTarget = (activity: Activity, project: WorkspaceProject): Target =>
  ({ ...activity.target, projectId: project.projectId, worktreeId: project.worktreeId })
const sameFolder = (a: Target, b: Target) => (['environmentId', 'workspaceId', 'projectId', 'worktreeId'] as const).every(k => a[k] === b[k])

// Refresh immediately on reopening, then wait for each request before scheduling the next.
function useProjectPolling(key: string, observing: boolean, read: () => Promise<void>, delay: number) {
  const lastRead = useRef<{key: string; time: number}>(undefined)
  useEffect(() => {
    if (!observing || !key) { lastRead.current = undefined; return }
    let live = true, running = false, timer: ReturnType<typeof setTimeout>
    const loop = async () => {
      clearTimeout(timer)
      if (document.hidden || running) return
      running = true
      await read()
      running = false
      if (live && !document.hidden) {
        lastRead.current = { key, time: Date.now() }
        timer = setTimeout(loop, delay)
      }
    }
    document.addEventListener('visibilitychange', loop)
    const last = lastRead.current
    if (last?.key === key) timer = setTimeout(loop, Math.max(0, last.time + delay - Date.now()))
    else void loop()
    return () => {
      live = false
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', loop)
    }
  }, [key, observing, read, delay])
}

/** The git status of each ready project, read again every 2 s while it is on screen and every 10 s otherwise. */
function useStatuses(activity: Activity, projects: WorkspaceProject[], observing: boolean, fast: boolean) {
  const key=JSON.stringify(projects.filter(availableRoot).map(project=>checkoutTarget(activity,project)))
  const readers=useMemo(()=>{
    const entries:Record<string,IndexController>={}
    for(const target of JSON.parse(key) as Target[])entries[target.projectId!]=indexFor(target)
    return entries
  },[key])
  const [,redraw]=useState(0)
  useEffect(()=>{
    const off=Object.values(readers).map(reader=>reader.subscribe(()=>redraw(value=>value+1)))
    return ()=>{for(const remove of off)remove();releaseIndexes()}
  },[readers])
  const read=useCallback(async()=>{
    await Promise.all(Object.values(readers).map(reader=>reader.refresh()))
  },[readers])
  useProjectPolling(key,observing&&key!=='[]',read,fast?2000:10_000)
  const statuses:Record<string,StatusEntry>={}
  for(const [id,reader] of Object.entries(readers)){
    const entry=reader.get()
    if(!entry.stale&&!entry.status?.partial&&!entry.status?.busy)statuses[id]=entry
  }
  return {statuses,readers}
}

/** The pull request of each ready project's branch, read again every 30 s while a check runs and every 2 min otherwise. */
function usePulls(activity:Activity,projects:WorkspaceProject[],observing:boolean,indexes:Record<string,IndexController>){
  const key=JSON.stringify(projects.filter(availableRoot).flatMap(project=>{
    const entry=indexes[project.projectId]?.get()
    if(!entry?.status&&!entry?.issue)return []
    const status=entry.status
    return [{target:checkoutTarget(activity,project),branch:status?.branch,upstream:status?.upstream,
      originVersion:(status as {originVersion?:string}|undefined)?.originVersion}]
  }))
  const readers=useMemo(()=>{
    const records:Record<string,ReturnType<typeof pullReader>>={}
    for(const {target,originVersion} of JSON.parse(key) as {target:Target;originVersion?:string}[]){
      records[target.projectId!]=pullReader(target,request=>window.mirai!.command(request),originVersion)
    }
    return records
  },[key])
  const [,redraw]=useState(0)
  useEffect(()=>{
    const off=Object.values(readers).map(reader=>reader.subscribe(()=>redraw(value=>value+1)))
    return ()=>{for(const remove of off)remove()}
  },[readers])
  const read=useCallback(async(only?:string)=>{
    await Promise.all(Object.entries(readers).filter(([id,reader])=>only?only===id:!reader.get().issue).map(([,reader])=>reader.read()))
  },[readers])
  const pulls:Record<string,PullInfo>={}
  for(const [id,reader] of Object.entries(readers))pulls[id]=reader.get()
  useProjectPolling(key,observing&&key!=='[]',read,checksRefresh(Object.values(pulls).flatMap(currentChecks))??120_000)
  return {pulls,read}
}

/**
 * The activity's right panel. Arquivos is one tree whose roots are the activity's own folder (Rascunhos) and each project's checkout;
 * Alterações and Verificações list the same projects, one group each. Nothing here depends on a project chosen elsewhere.
 */
export type ExplorerControl={tab:SavedView['tab'];select:(tab:SavedView['tab'])=>void}
export function RightSidebar({ activity, revision, host, onControl, activeFile, activeDiff, observing, onManage, onProject, revealedProject }: {
  onControl?:(control:ExplorerControl)=>void
  activity: Activity; revision: number; host: TreeHost; activeFile?: { target: Target; path: string }; observing:boolean
  activeDiff?: { target: Target; file?: string; staged?: boolean }
  onManage: () => void; onProject?:(id:string)=>void; revealedProject?:{id:string;request:number}
}) {
  const transfers=transfersFor(activity.target)
  const transfer=useSyncExternalStore(transfers.subscribe,transfers.get,transfers.get)
  useLayoutEffect(()=>transfers.attach(host),[transfers,host])
  const [reader]=useState(()=>rootController(activity.target,request=>window.mirai!.command(request)))
  const {projects,issue:projectsError,busy}=useSyncExternalStore(reader.subscribe,reader.get,reader.get)
  useEffect(()=>{void reader.observe(revision,observing)},[reader,revision,observing])
  const {view,save,notice:viewNotice}=useExplorerView(activity.id)
  const select=useCallback((tab:SavedView['tab'])=>save(v=>v.tab===tab ? v : {...v,tab}),[save])
  useLayoutEffect(()=>{onControl?.({tab:view.tab,select})},[onControl,view.tab,select])
  const isOpen = (key: string) => rootOpen(view,key)
  const openRoot = useCallback((key: string, open?: boolean) => save(v => toggleCollapsed(v, key, open)), [save])

  const { statuses, readers } = useStatuses(activity, projects ?? [], observing, view.tab !== 'checks')
  const { pulls, read: readPulls } = usePulls(activity, projects ?? [], observing, readers)
  const ready = (projects ?? []).filter(availableRoot)
  const [bases,setBases]=useState<Record<string,BaseMonitor>>({})
  const baseKey=JSON.stringify(ready.map(p=>[p.projectId,p.worktreeId]))
  const environmentId=activity.target.environmentId,workspaceId=activity.target.workspaceId
  useEffect(()=>{
    if(activity.archived)return
    const monitors=(JSON.parse(baseKey) as string[][]).map(([projectId,worktreeId])=>{
      const target={environmentId,workspaceId,projectId,worktreeId}
      const monitor=monitorBase(async remote=>checkedBase(await detailCall(request=>window.mirai!.command(request),command('base.check',target,{remote}))),
        state=>setBases(prev=>({...prev,[worktreeId]:{...state,read:remote=>monitor.read(remote)}})))
      function refresh(event:Event){
       if((event as CustomEvent).detail===worktreeId)void monitor.read()
      }
      window.addEventListener('mirai-base',refresh)
      return {stop(){monitor.stop();window.removeEventListener('mirai-base',refresh)}}
    })
    return ()=>{for(const monitor of monitors)monitor.stop()}
  },[baseKey,environmentId,workspaceId,activity.archived])
  const changed = ready.reduce((sum, p) => sum + (statuses[p.projectId]?.status ? changedCount(statuses[p.projectId].status!) : 0), 0)
  const dot = checksDot(ready.flatMap(p => currentChecks(pulls[p.projectId])))

  // The roots in order, and the one the person works in (it keeps its selection and shows its heading's tools).
  const roots = useMemo(() => [draftsKey, ...(projects ?? []).map(p => p.projectId)], [projects])
  const activeRoot = activeFile ? (activeFile.target.projectId ?? draftsKey) : undefined
  const [currentRoot, setCurrentRoot] = useState(activeRoot ?? draftsKey)
  // Opening a file in a closed root opens the root, so the file can show.
  // biome-ignore lint/correctness/useExhaustiveDependencies: each newly opened file (its path) opens its root again, even one closed since.
  useEffect(() => {
    if (activeRoot === undefined) return
    setCurrentRoot(activeRoot)
    openRoot(activeRoot, true)
  }, [activeRoot, activeFile?.path, openRoot])

  useEffect(()=>{
    if(!revealedProject)return
    const id=revealedProject.id
    save(v=>({...toggleCollapsed(v,id,true),tab:'files'}))
    setCurrentRoot(id)
    requestAnimationFrame(()=>document.querySelector<HTMLButtonElement>(`#workspace-explorer [data-root="${CSS.escape(id)}"] .tree-head-toggle`)?.focus())
  },[revealedProject,save])
  const controls = useRef<Record<string, TreeControls>>({})
  const panel = useRef<HTMLDivElement>(null)
  const scroll = useRef<HTMLDivElement>(null)
  const headOf = (key: string) => panel.current?.querySelector<HTMLButtonElement>(`[data-root="${CSS.escape(key)}"] .tree-head-toggle`)
  const recoveryFocus=useRef<{button:Element;key?:string}>(undefined)
  function retryRoots(key?:string){
    if(busy)return
    const button=document.activeElement
    if(button&&panel.current?.contains(button))recoveryFocus.current={button,key}
    void reader.read(revision)
  }
  useLayoutEffect(()=>{
    if(!recoveryFocus.current||busy)return
    const {button,key}=recoveryFocus.current
    recoveryFocus.current=undefined
    if(!observing||button.isConnected||document.activeElement!==document.body)return
    const owner=panel.current
    const destination=projectsError?owner?.querySelector<HTMLButtonElement>('.root-issue button'):
      owner?.querySelector<HTMLButtonElement>(`[data-root="${CSS.escape(key??draftsKey)}"] .tree-head-toggle`)
    ;(destination??owner?.querySelector<HTMLButtonElement>('.explorer-tab[aria-selected=true]'))?.focus()
  },[busy,observing,projectsError])
  const transferTrigger=useRef<Element|null>(null)
  function closeTransfer(action:()=>void){
    transferTrigger.current=document.activeElement
    action()
  }
  useLayoutEffect(()=>{
    if(transfer.issue||transfer.busy||!transferTrigger.current)return
    const previous=transferTrigger.current
    transferTrigger.current=null
    if(!observing||previous.isConnected||document.activeElement!==document.body)return
    const destination=panel.current?.querySelector<HTMLElement>(`[data-root="${CSS.escape(currentRoot)}"] [role=tree]`)??headOf(currentRoot)??
      panel.current?.querySelector<HTMLElement>('.explorer-tab[aria-selected=true]')
    destination?.focus({preventScroll:true})
  })
  function edge(key: string, direction: 'up' | 'down') {
    const at = roots.indexOf(key), next = roots[direction === 'down' ? at + 1 : at - 1]
    if (next === undefined) return
    if (direction === 'up' && controls.current[next]?.focus('last')) return
    headOf(next)?.focus()
  }

  const [notice, setNotice] = useState<{ text: string; error?: boolean }>()
  const say = useCallback((text: string, error = false) => setNotice({ text, error }), [])
  // A confirmation leaves after 4 s; an error stays until it is closed.
  useEffect(() => {
    if (!notice || notice.error) return
    const timer = setTimeout(() => setNotice(undefined), 4000)
    return () => clearTimeout(timer)
  }, [notice])

  const searchField = useRef<HTMLInputElement>(null)
  const [query, setQuery] = useState('')
  const [searching, setSearching] = useState(false)
  const find = () => { setSearching(true); requestAnimationFrame(() => searchField.current?.select()) }
  const [searchClosed,setSearchClosed]=useState<string[]>([])
  function updateQuery(value:string){
    setQuery(value)
    if(!value.trim())setSearchClosed([])
  }
  function toggleSearch(key:string,open?:boolean){
    setSearchClosed(keys=>(open??keys.includes(key))?keys.filter(id=>id!==key):[...keys,key])
  }
  const endFind = () => { updateQuery(''); setSearching(false); requestAnimationFrame(() => headOf(currentRoot)?.focus()) }
  const gitMeta = (p: WorkspaceProject) => {
    const status = statuses[p.projectId]?.status, count = status ? changedCount(status) : 0, checks = checksDot(currentChecks(pulls[p.projectId]))
    return <span className="root-meta">
      {count > 0 && <span className="root-count" title={`${count} ${count === 1 ? t('changedFile') : t('changedFiles')}`}>{badgeText(count)}<span className="sr-only"> {count === 1 ? t('changedFile') : t('changedFiles')}</span></span>}
      {checks && <span className={`root-dot ${checks}`} title={checkNames[checks]}><span className="sr-only">{checkNames[checks]}</span></span>}
    </span>
  }
  const branchOf = (p: WorkspaceProject) => statuses[p.projectId]?.status?.branch ?? p.reference

  const activePath = (target: Target) => activeFile && sameFolder(activeFile.target, target) ? activeFile.path : undefined
  const treeFor = (key: string, target: Target, project: WorkspaceProject | undefined) => {
    const title = project?.name ?? t('drafts')
    return <div key={JSON.stringify([key,target.worktreeId])} data-root={key}>
      <RecoverySource.Provider value={title}><FileTree target={target} project={!!project} label={project ? t('filesForProject', project.name) : t('activityDrafts')} host={host}
        observing={observing}
        expanded={view.expanded[key] ?? []} setExpanded={paths => save(v => ({ ...v, expanded: { ...v.expanded, [key]: paths } }))}
        active={activePath(target)} decor={project ? decorations(statuses[project.projectId]?.status) : undefined} query={query}
        register={c => { controls.current[key] = c }} scrollRef={scroll} current={currentRoot === key} onActivate={() => setCurrentRoot(key)}
        onEdge={direction => edge(key, direction)} say={say}
        head={{
          title, icon: project ? 'project' : 'files', collapsed: query.trim()?searchClosed.includes(key):!isOpen(key),
          toggle: open => query.trim()?toggleSearch(key,open):openRoot(key,open),
          detail: project ? <code className="tree-head-detail">{branchOf(project)}</code> : undefined,
          meta: project && gitMeta(project),
        }}/></RecoverySource.Provider>
    </div>
  }

  // Ctrl+F anywhere in the panel opens the search of Arquivos.
  // biome-ignore lint/a11y/noStaticElementInteractions: a shortcut for the whole panel; every control inside keeps its own keys.
  return <div className="right-sidebar" ref={panel} onKeyDown={event => {
    if(searching&&event.key==='Escape'&&event.target instanceof Element&&event.target.closest('.tree-search')&&!event.target.closest('dialog')){
      event.preventDefault()
      event.stopPropagation()
      endFind()
      return
    }
    if ((event.ctrlKey || event.metaKey) && !event.shiftKey && !event.altKey && event.key.toLowerCase() === 'f' && view.tab === 'files') { event.preventDefault(); find() }
  }}>
    <RecoveryLayer>
    <ExplorerTabs selected={view.tab} changed={changed} dot={dot}
      select={select} find={find}
      collapseFolders={() => save(v => ({ ...v, expanded: {} }))}/>
    {view.tab === 'files' && searching &&
      <ExplorerSearch field={searchField} query={query} change={updateQuery} close={endFind}/>}
    <div className="explorer-scroll" ref={scroll}>
      <div className="explorer-column">
        {viewNotice&&<Recovery>{viewNotice}</Recovery>}
        {projectsError&&<RootIssue {...projectsError} issue={projectsError} stale={!!projects} busy={busy} recover={()=>retryRoots()}/>}
        {view.tab === 'files' && <>
          {treeFor(draftsKey, activity.target, undefined)}
          {projects?.map(p => availableRoot(p) ? treeFor(p.projectId, checkoutTarget(activity, p), p)
            : <PendingRoot key={JSON.stringify([p.projectId,p.worktreeId,p.state,p.localCommit])} busy={busy||!!projectsError} refresh={()=>retryRoots(p.projectId)} activity={activity} project={p} open={isOpen(p.projectId)} toggle={open => openRoot(p.projectId, open)}
              onEdge={direction => edge(p.projectId, direction)}/>)}
          {!projects && !projectsError && <p className="explorer-note">{t('loadingProjects')}</p>}
          {projects && !activity.archived && <div className="explorer-add"><Button variant="ghost" size="sm" onClick={onManage}>
            <Icon name="add"/>{projects.length ? t('addOrRemoveProjects') : t('addProject')}</Button></div>}
        </>}

        {view.tab !== 'files' && projects?.filter(p=>p.checkoutIssue).map(p=>
          <Group key={p.projectId} id={view.tab+':'+p.projectId} title={p.name} branch={p.reference} meta={null}
            open={isOpen(view.tab+':'+p.projectId)} toggle={()=>openRoot(view.tab+':'+p.projectId)}>
            <RootIssue {...checkoutFailure(p.checkoutIssue!)} issue={checkoutFailure(p.checkoutIssue!)} partial busy={busy} recover={()=>retryRoots(view.tab+':'+p.projectId)}/>
          </Group>)}
        {view.tab !== 'files' && (projects||!projectsError) && (!projects ? <p className="explorer-note">{t('loadingProjects')}</p> : !ready.length&&!projects.some(p=>p.checkoutIssue)
          ? <div className="explorer-empty" data-density="header"><p>{projects.length ? t('noReadyProjects') : t('noProjectsInThisActivity')}</p>
            {!activity.archived && !projects.length && <Button variant="link" onClick={onManage}>{t('addProject')}</Button>}</div>
          : ready.map(p => <Group key={p.worktreeId} id={`${view.tab}:${p.projectId}`} title={p.name} branch={branchOf(p)} meta={gitMeta(p)}
            open={isOpen(`${view.tab}:${p.projectId}`)} toggle={() => openRoot(`${view.tab}:${p.projectId}`)}>
            {view.tab === 'changes'
              ? <Changes key={JSON.stringify([environmentId,workspaceId,p.projectId,p.worktreeId])} base={activity.archived?undefined:bases[p.worktreeId!]} target={checkoutTarget(activity, p)} project={p} controller={readers[p.projectId]} archived={!!activity.archived} open={host.open}
                active={activeDiff && sameFolder(activeDiff.target, checkoutTarget(activity,p)) ? activeDiff : undefined}/>
              : <Checks project={()=>onProject?onProject(p.projectId):onManage()} info={pulls[p.projectId]} refresh={() => void readPulls(p.projectId)}/>}
          </Group>))}
      </div>
    </div>

    <output className="sr-only">{notice && !notice.error ? notice.text : ''}</output>
    {transfer.issue&&<TransferIssue {...transfer} {...transfer.issue} recover={()=>closeTransfer(transfers.recover)} cancel={()=>closeTransfer(transfers.dismiss)}/>}
    {!transfer.issue&&notice && <p data-density="compact" className={`explorer-notice${notice.error ? ' error' : ''}`} role={notice.error ? 'alert' : undefined}>
      {notice.error&&<Icon name="errorOctagon"/>}<span>{notice.text}</span><IconButton icon="close" label={t('closeNotice')} onClick={() => setNotice(undefined)}/></p>}
    </RecoveryLayer>
  </div>
}

/** One project's group in Alterações or Verificações: a heading that opens and closes, and the project's own panel. */
function Group({ id, title, branch, meta, open, toggle, children }: {
  id: string; title: string; branch: string; meta: ReactNode; open: boolean; toggle: () => void; children: ReactNode
}) {
  return <section className={`tree-root group${open ? '' : ' closed'}`} aria-labelledby={`group-${id}`} data-root={id}>
    <div className="tree-head">
      <h3 className="tree-head-title">
        <button id={`group-${id}`} type="button" className="tree-head-toggle" aria-expanded={open} onClick={toggle}>
          <span className="tree-twisty"><Icon name="chevronRight"/></span><Icon name="project"/>
          <span className="tree-head-name">{title}</span><code className="tree-head-detail" title={branch}>{branch}</code>
        </button>
      </h3>
      {meta}
    </div>
    {open && <div className="group-body"><RecoverySource.Provider value={title}>{children}</RecoverySource.Provider></div>}
  </section>
}

const states: Record<string, { label: string; tone: string }> = {
  Pronta: { get label(){return t('ready')}, tone: 'ok' }, Preparando:{get label(){return t('preparing')},tone:'pending'}, Recolhida:{get label(){return t('removed')},tone:'pending'}, Falhou: { get label(){return t('failed')}, tone: 'error' }, AguardaEscolha: { get label(){return t('awaitingChoice')}, tone: 'warn' }, pending: { get label(){return t('preparing')}, tone: 'pending' },
}
export const projectState = (state: string) => states[state] ?? { label: state, tone: 'pending' }

/** A project whose checkout is not ready: a root with its state instead of files, and the actions that fix it. */
function PendingRoot({ activity, project, open, toggle, onEdge, busy, refresh }: {
  activity: Activity; project: RootProject; busy:boolean;refresh:()=>void; open: boolean; toggle: (open?: boolean) => void; onEdge: (direction: 'up' | 'down') => void
}) {
  const state = projectState(project.checkoutIssue?'Falhou':project.state)
  const issue=project.checkoutIssue&&checkoutFailure(project.checkoutIssue)
  return <section className={`tree-root pending${open ? '' : ' closed'}`} aria-labelledby={`root-${project.projectId}`} data-root={project.projectId}>
    <div className="tree-head">
      <h3 className="tree-head-title">
        <button id={`root-${project.projectId}`} type="button" className="tree-head-toggle" aria-expanded={open} onClick={() => toggle()}
          onKeyDown={event => {
            if (event.key === 'ArrowDown' || event.key === 'ArrowUp') { event.preventDefault(); onEdge(event.key === 'ArrowDown' ? 'down' : 'up') }
            else if (event.key === 'ArrowRight' && !open) { event.preventDefault(); toggle(true) }
            else if (event.key === 'ArrowLeft' && open) { event.preventDefault(); toggle(false) }
          }}>
          <span className="tree-twisty"><Icon name="chevronRight"/></span><Icon name="project"/>
          <span className="tree-head-name">{project.name}</span><code className="tree-head-detail">{project.reference}</code>
        </button>
      </h3>
      <span className={`checkout-state ${state.tone}`}>{state.label}</span>
    </div>
    {issue?<RecoverySource.Provider value={project.name}><RootIssue {...issue} issue={issue} partial busy={busy} recover={refresh}/></RecoverySource.Provider>:
      open&&project.state!=='Recolhida'&&<div className="root-detail">
        <Preparation target={checkoutTarget(activity,project)} project={project} refresh={refresh} disabled={busy||!!activity.archived}/>
      </div>}
  </section>
}

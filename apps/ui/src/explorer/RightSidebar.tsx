import { shortcut } from '../settings/keyboard'
import { t } from '../settings/text'
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { ApplicationError, changedCount, command, type Status, type Target } from '@mirai/contracts'
import { Icon } from '../Icon'
import { MenuButton } from '../ui/Menu'
import { errorText, useAction } from '../ui/useAction'
import { createTerminal } from '../worktrees/Terminals'
import { useWorkspaceProjects, type WorkspaceProject } from '../worktrees/ProjectRow'
import type { Activity } from '../workspaces/WorkspaceForm'
import { Changes } from './Changes'
import { Checks, type PullInfo } from './Checks'
import { FileTree, type TreeControls, type TreeHost } from './FileTree'
import { badgeText, checksDot, checksRefresh, decorations, draftsKey, readView, toggleCollapsed, writeView, type SavedView } from './rules'

export type ExplorerTab = SavedView['tab']
export type StatusEntry = { status?: Status; error?: string }
const tabs: { id: ExplorerTab; label: string; icon: 'files' | 'branch' | 'checkCircle' }[] = [
  { id: 'files', get label(){return t('files')}, icon: 'files' }, { id: 'changes', get label(){return t('changes')}, icon: 'branch' }, { id: 'checks', get label(){return t('checks')}, icon: 'checkCircle' },
]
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
  const [statuses, setStatuses] = useState<Record<string, StatusEntry>>({})
  const ready = useMemo(() => projects.filter(p => p.state === 'Pronta'), [projects])
  const key = ready.map(p => p.worktreeId).join()
  const latest = useRef({ ready, activity, observing })
  latest.current = { ready, activity, observing }
  const read = useCallback(async (only?: string) => {
    for (const project of latest.current.ready) {
      if (!latest.current.observing || document.hidden) break
      if (only && project.projectId !== only) continue
      try {
        const status = await window.mirai!.command(command('git.status', checkoutTarget(latest.current.activity, project))) as unknown as Status
        setStatuses(s => ({ ...s, [project.projectId]: { status } }))
      } catch (err) { setStatuses(s => ({ ...s, [project.projectId]: { error: errorText(err) } })) }
    }
  }, [])
  useProjectPolling(key, observing, read, fast ? 2000 : 10_000)
  const set = useCallback((projectId: string, status: Status) => setStatuses(s => ({ ...s, [projectId]: { status } })), [])
  return { statuses, set, read }
}

/** The pull request of each ready project's branch, read again every 30 s while a check runs and every 2 min otherwise. */
function usePulls(activity: Activity, projects: WorkspaceProject[], observing: boolean) {
  const [pulls, setPulls] = useState<Record<string, PullInfo>>({})
  const ready = useMemo(() => projects.filter(p => p.state === 'Pronta'), [projects])
  const key = ready.map(p => p.worktreeId).join()
  const latest = useRef({ ready, activity })
  latest.current = { ready, activity }
  const read = useCallback(async (only?: string) => {
    await Promise.all(latest.current.ready.filter(p => !only || p.projectId === only).map(async project => {
      setPulls(s => ({ ...s, [project.projectId]: { ...s[project.projectId], loading: true } }))
      try {
        const info = await window.mirai!.command(command('github.pr', checkoutTarget(latest.current.activity, project))) as unknown as PullInfo
        setPulls(s => ({ ...s, [project.projectId]: { ...info, at: Date.now() } }))
      } catch (err) { setPulls(s => ({ ...s, [project.projectId]: { error: errorText(err), reason:err instanceof ApplicationError?err.issue.code:undefined, at: Date.now() } })) }
    }))
  }, [])
  const all = Object.values(pulls).flatMap(p => p.checks ?? [])
  const delay = checksRefresh(all) ?? 120_000
  useProjectPolling(key, observing, read, delay)
  return { pulls, read }
}

/**
 * The activity's right panel. Arquivos is one tree whose roots are the activity's own folder (Rascunhos) and each project's checkout;
 * Alterações and Verificações list the same projects, one group each. Nothing here depends on a project chosen elsewhere.
 */
export function RightSidebar({ activity, revision, host, activeFile, activeDiff, observing, close, onManage, onProject, revealedProject }: {
  activity: Activity; revision: number; host: TreeHost; activeFile?: { target: Target; path: string }; observing:boolean
  activeDiff?: { target: Target; file?: string; staged?: boolean }
  close: () => void; onManage: () => void; onProject?:(id:string)=>void; revealedProject?:{id:string;request:number}
}) {
  const { projects, error: projectsError } = useWorkspaceProjects(activity.target, revision)
  const [view, setView] = useState<SavedView>(() => readView(localStorage, activity.id))
  const save = useCallback((change: (view: SavedView) => SavedView) =>
    setView(v => { const next = change(v); if (next !== v) writeView(localStorage, activity.id, next); return next }), [activity.id])
  const isOpen = (key: string) => !view.collapsed.includes(key)
  const openRoot = useCallback((key: string, open?: boolean) => save(v => toggleCollapsed(v, key, open)), [save])

  const { statuses, set: setStatus, read: readStatus } = useStatuses(activity, projects ?? [], observing, view.tab !== 'checks')
  const { pulls, read: readPulls } = usePulls(activity, projects ?? [], observing)
  const ready = (projects ?? []).filter(p => p.state === 'Pronta')
  const changed = ready.reduce((sum, p) => sum + (statuses[p.projectId]?.status ? changedCount(statuses[p.projectId].status!) : 0), 0)
  const dot = checksDot(ready.flatMap(p => pulls[p.projectId]?.checks ?? []))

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
  const endFind = () => { setQuery(''); setSearching(false); requestAnimationFrame(() => headOf(currentRoot)?.focus()) }
  const tool = useAction()
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([])

  const projectTools = (target: Target, name: string, vscode: boolean) =>
    <MenuButton label={t('moreActionsForItem', name)} className="icon-button" buttonLabel={t('moreActionsForItem', name)} title={t('moreActions')} role="menu" button={<Icon name="more"/>}>
      {close => <>
        {!activity.archived && <button type="button" role="menuitem" disabled={tool.busy} onClick={() => { close(); void tool.run(async () => host.open(await createTerminal(target))) }}><span>{t('openTerminalHere')}</span><Icon name="terminal"/></button>}
        {vscode && <button type="button" role="menuitem" disabled={tool.busy} onClick={() => { close(); void tool.run(() => window.mirai!.command(command('editor.open', target))) }}><span>{t('openInVsCode')}</span><Icon name="code"/></button>}
      </>}
    </MenuButton>
  const gitMeta = (p: WorkspaceProject) => {
    const status = statuses[p.projectId]?.status, count = status ? changedCount(status) : 0, checks = checksDot(pulls[p.projectId]?.checks ?? [])
    return <span className="root-meta">
      {count > 0 && <span className="root-count" title={`${count} ${count === 1 ? t('changedFile') : t('changedFiles')}`}>{badgeText(count)}<span className="sr-only"> {count === 1 ? t('changedFile') : t('changedFiles')}</span></span>}
      {checks && <span className={`root-dot ${checks}`} title={checkNames[checks]}><span className="sr-only">{checkNames[checks]}</span></span>}
    </span>
  }
  const branchOf = (p: WorkspaceProject) => statuses[p.projectId]?.status?.branch ?? p.reference

  const activePath = (target: Target) => activeFile && sameFolder(activeFile.target, target) ? activeFile.path : undefined
  const treeFor = (key: string, target: Target, project: WorkspaceProject | undefined) => {
    const title = project?.name ?? t('drafts')
    return <div key={key} data-root={key}>
      <FileTree target={target} project={!!project} label={project ? t('filesForProject', project.name) : t('activityDrafts')} host={host}
        observing={observing}
        expanded={view.expanded[key] ?? []} setExpanded={paths => save(v => ({ ...v, expanded: { ...v.expanded, [key]: paths } }))}
        active={activePath(target)} decor={project ? decorations(statuses[project.projectId]?.status) : undefined} query={query}
        register={c => { controls.current[key] = c }} scrollRef={scroll} current={currentRoot === key} onActivate={() => setCurrentRoot(key)}
        onEdge={direction => edge(key, direction)} say={say}
        head={{
          title, icon: project ? 'project' : 'files', collapsed: !isOpen(key), toggle: open => openRoot(key, open),
          detail: project ? <code className="tree-head-detail">{branchOf(project)}</code> : undefined,
          meta: project && gitMeta(project), tools: projectTools(target, title, !!project),
        }}/>
    </div>
  }

  // Ctrl+F anywhere in the panel opens the search of Arquivos.
  // biome-ignore lint/a11y/noStaticElementInteractions: a shortcut for the whole panel; every control inside keeps its own keys.
  return <div className="right-sidebar" ref={panel} onKeyDown={event => {
    if ((event.ctrlKey || event.metaKey) && !event.shiftKey && !event.altKey && event.key.toLowerCase() === 'f' && view.tab === 'files') { event.preventDefault(); find() }
  }}>
    <header className="explorer-heading">
      <div role="tablist" aria-label={t('activityPanel')} className="explorer-tabs">
        {tabs.map((tab, i) => <button key={tab.id} ref={el => { tabRefs.current[i] = el }} type="button" role="tab" aria-selected={view.tab === tab.id}
          tabIndex={view.tab === tab.id ? 0 : -1} aria-label={tab.id === 'changes' && changed ? t('projectChangedFileCount', tab.label, changed) : tab.id === 'checks' && dot ? `${tab.label}: ${dot === 'failed' ? t('someChecksFailed') : t('checksRunning')}` : tab.label}
          title={tab.label} className="explorer-tab" onClick={() => save(v => ({ ...v, tab: tab.id }))}
          onKeyDown={event => {
            const next = event.key === 'ArrowRight' ? (i + 1) % tabs.length : event.key === 'ArrowLeft' ? (i + tabs.length - 1) % tabs.length : -1
            if (next < 0) return
            event.preventDefault(); save(v => ({ ...v, tab: tabs[next].id })); tabRefs.current[next]?.focus()
          }}>
          <span className="explorer-tab-icon">
            <Icon name={tab.icon}/>
            {tab.id === 'checks' && dot && <span className={`explorer-dot ${dot}`} aria-hidden="true"/>}
          </span>
          <span className="explorer-tab-label">{tab.label}</span>
          {tab.id === 'changes' && badgeText(changed) && <span className="explorer-badge">{badgeText(changed)}</span>}
        </button>)}
      </div>
      <button type="button" aria-label={t('collapseExplorer')} title={t('collapseExplorer')+' ('+shortcut('app.toggleExplorer','Mod+Alt+B')+')'} className="icon-button" onClick={close}><Icon name="close"/></button>
    </header>

    <div className="explorer-toolbar">
      {view.tab === 'files' && searching ? <div className="explorer-search">
        <Icon name="search"/>
        <input ref={searchField} type="search" aria-label={t('searchAllRootsHint')} placeholder={t('fileSearchPlaceholder')} value={query}
          autoComplete="off" spellCheck={false} onChange={e => setQuery(e.target.value)} onKeyDown={e => { if (e.key === 'Escape') { e.preventDefault(); endFind() } }}/>
      </div> : <p className="explorer-toolbar-title">{activity.title}</p>}
      <div className="explorer-tools">
        {view.tab === 'files' ? <>
          <button type="button" className="icon-button" aria-label={searching ? t('closeFileSearch') : t('searchFiles')} title={searching ? t('closeFileSearch')+" ("+shortcut("search.close","Escape")+")" : t('searchFiles')+" ("+shortcut("panel.find","Mod+F")+")"}
            aria-pressed={searching} onClick={() => searching ? endFind() : find()}><Icon name={searching ? 'close' : 'search'}/></button>
          <button type="button" className="icon-button" aria-label={t('refresh')} title={t('refresh')} onClick={() => { for (const c of Object.values(controls.current)) c.refresh() }}><Icon name="refresh"/></button>
          <button type="button" className="icon-button" aria-label={t('collapseFolders')} title={t('collapseFolders')} onClick={() => { for (const c of Object.values(controls.current)) c.collapseAll() }}><Icon name="collapse"/></button>
        </> : <button type="button" className="icon-button" aria-label={t('refresh')} title={t('refresh')}
          onClick={() => view.tab === 'changes' ? void readStatus() : void readPulls()}><Icon name="refresh"/></button>}
      </div>
    </div>
    {tool.error && <p className="explorer-error" role="alert">{tool.error}</p>}
    {projectsError && <p className="explorer-error" role="alert">{projectsError}</p>}

    <div className="explorer-scroll" ref={scroll}>
      <div className="explorer-column">
        {view.tab === 'files' && <>
          {treeFor(draftsKey, activity.target, undefined)}
          {projects?.map(p => p.state === 'Pronta' ? treeFor(p.projectId, checkoutTarget(activity, p), p)
            : <PendingRoot key={p.projectId} activity={activity} project={p} open={isOpen(p.projectId)} toggle={open => openRoot(p.projectId, open)}
              onEdge={direction => edge(p.projectId, direction)}/>)}
          {!projects && <p className="explorer-note">{t('loadingProjects')}</p>}
          {projects && !activity.archived && <button type="button" className="explorer-add" onClick={onManage}>
            <Icon name="add"/>{projects.length ? t('addOrRemoveProjects') : t('addProject')}</button>}
        </>}

        {view.tab !== 'files' && (!projects ? <p className="explorer-note">{t('loadingProjects')}</p> : !ready.length
          ? <div className="explorer-empty"><p>{projects.length ? t('noReadyProjects') : t('noProjectsInThisActivity')}</p>
            {!activity.archived && !projects.length && <button type="button" className="link-button" onClick={onManage}>{t('addProject')}</button>}</div>
          : ready.map(p => <Group key={p.projectId} id={`${view.tab}:${p.projectId}`} title={p.name} branch={branchOf(p)} meta={gitMeta(p)}
            open={isOpen(`${view.tab}:${p.projectId}`)} toggle={() => openRoot(`${view.tab}:${p.projectId}`)}>
            {view.tab === 'changes'
              ? <Changes target={checkoutTarget(activity, p)} project={p} entry={statuses[p.projectId]} archived={!!activity.archived} open={host.open}
                active={activeDiff && sameFolder(activeDiff.target, checkoutTarget(activity,p)) ? activeDiff : undefined}
                onStatus={status => setStatus(p.projectId, status)}/>
              : <Checks project={()=>onProject?onProject(p.projectId):onManage()} info={pulls[p.projectId]} refresh={() => void readPulls(p.projectId)}/>}
          </Group>))}
      </div>
    </div>

    <output className="sr-only">{notice && !notice.error ? notice.text : ''}</output>
    {notice && <p className={`explorer-notice${notice.error ? ' error' : ''}`} role={notice.error ? 'alert' : undefined}>
      <span>{notice.text}</span><button type="button" className="icon-button" aria-label={t('closeNotice')} onClick={() => setNotice(undefined)}><Icon name="close"/></button></p>}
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
    {open && <div className="group-body">{children}</div>}
  </section>
}

const states: Record<string, { label: string; tone: string }> = {
  Pronta: { get label(){return t('ready')}, tone: 'ok' }, Preparando:{get label(){return t('preparing')},tone:'pending'}, Recolhida:{get label(){return t('removed')},tone:'pending'}, Falhou: { get label(){return t('failed')}, tone: 'error' }, AguardaEscolha: { get label(){return t('awaitingChoice')}, tone: 'warn' }, pending: { get label(){return t('preparing')}, tone: 'pending' },
}
export const projectState = (state: string) => states[state] ?? { label: state, tone: 'pending' }

/** A project whose checkout is not ready: a root with its state instead of files, and the actions that fix it. */
function PendingRoot({ activity, project, open, toggle, onEdge }: {
  activity: Activity; project: WorkspaceProject; open: boolean; toggle: (open?: boolean) => void; onEdge: (direction: 'up' | 'down') => void
}) {
  const { busy, error, run } = useAction()
  const state = projectState(project.state)
  const waiting = project.state === 'AguardaEscolha'
  const act = (action: 'worktree.retry' | 'worktree.useLocal') => void run(() => window.mirai!.command(command(action, checkoutTarget(activity, project),
    action === 'worktree.useLocal' ? { commit: project.localCommit } : {})))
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
    {open && <div className="root-detail">
      {project.state === 'Falhou' || waiting ? null : <p>{t('preparingProjectCheckout')}</p>}
      {project.error && <p role="alert">{project.error}</p>}
      {waiting && project.localCommit && <p className="field-hint">{t('localCommitPrefix')} <code title={project.localCommit}>{project.localCommit.slice(0,8)}<span className="sr-only">{project.localCommit.slice(8)}</span></code></p>}
      {!activity.archived && (waiting || project.state === 'Falhou') && <div className="tool-actions">
        {waiting && <button type="button" disabled={busy} onClick={() => act('worktree.useLocal')}>{t('useLocalCommit')}</button>}
        <button type="button" disabled={busy} onClick={() => act('worktree.retry')}>{t('retryProjectPreparation')}</button>
      </div>}
      {error && <p role="alert">{error}</p>}
    </div>}
  </section>
}

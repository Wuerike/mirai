import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { changedCount, command, type Status, type Target } from '@mirai/contracts'
import { Icon } from '../Icon'
import { MenuButton } from '../ui/Menu'
import { errorText, useAction } from '../ui/useAction'
import { createTerminal } from '../worktrees/Terminals'
import { useWorkspaceProjects, type WorkspaceProject } from '../worktrees/ProjectRow'
import type { Activity } from '../workspaces/WorkspaceForm'
import { Changes, ProjectChangesList } from './Changes'
import { Checks, ProjectChecksList, type PullInfo } from './Checks'
import { FileTree, type TreeControls, type TreeHost } from './FileTree'
import { badgeText, checksDot, checksRefresh, decorations, readView, scopeKey, writeView, type SavedView } from './rules'

export type ExplorerTab = SavedView['tab']
export type StatusEntry = { status?: Status; error?: string }
const tabs: { id: ExplorerTab; label: string; icon: 'files' | 'branch' | 'checkCircle' }[] = [
  { id: 'files', label: 'Arquivos', icon: 'files' }, { id: 'changes', label: 'Alterações', icon: 'branch' }, { id: 'checks', label: 'Verificações', icon: 'checkCircle' },
]

export const checkoutTarget = (activity: Activity, project: WorkspaceProject): Target =>
  ({ ...activity.target, projectId: project.projectId, worktreeId: project.worktreeId })

/** The git status of each ready project, read again every 2 s while it is on screen and every 10 s otherwise. */
function useStatuses(activity: Activity, projects: WorkspaceProject[], fast: boolean) {
  const [statuses, setStatuses] = useState<Record<string, StatusEntry>>({})
  const ready = useMemo(() => projects.filter(p => p.state === 'Pronta'), [projects])
  const key = ready.map(p => p.worktreeId).join()
  const latest = useRef({ ready, activity })
  latest.current = { ready, activity }
  const read = useCallback(async (only?: string) => {
    for (const project of latest.current.ready) {
      if (only && project.projectId !== only) continue
      try {
        const status = await window.mirai!.command(command('git.status', checkoutTarget(latest.current.activity, project))) as unknown as Status
        setStatuses(s => ({ ...s, [project.projectId]: { status } }))
      } catch (err) { setStatuses(s => ({ ...s, [project.projectId]: { error: errorText(err) } })) }
    }
  }, [])
  // biome-ignore lint/correctness/useExhaustiveDependencies: the ready projects are read through a ref; their key restarts the loop.
  useEffect(() => {
    let live = true, timer: ReturnType<typeof setTimeout>
    const loop = async () => { await read(); if (live) timer = setTimeout(() => void loop(), fast ? 2000 : 10_000) }
    void loop()
    return () => { live = false; clearTimeout(timer) }
  }, [key, fast, read])
  const set = useCallback((projectId: string, status: Status) => setStatuses(s => ({ ...s, [projectId]: { status } })), [])
  return { statuses, set, read }
}

/** The pull request of each ready project's branch, read again every 30 s while a check runs and every 2 min otherwise. */
function usePulls(activity: Activity, projects: WorkspaceProject[]) {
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
      } catch (err) { setPulls(s => ({ ...s, [project.projectId]: { error: errorText(err), at: Date.now() } })) }
    }))
  }, [])
  const all = Object.values(pulls).flatMap(p => p.checks ?? [])
  const delay = checksRefresh(all) ?? 120_000
  // biome-ignore lint/correctness/useExhaustiveDependencies: the ready projects are read through a ref; their key restarts the loop.
  useEffect(() => {
    let live = true
    void read()
    const timer = setInterval(() => { if (live) void read() }, delay)
    return () => { live = false; clearInterval(timer) }
  }, [key, delay, read])
  return { pulls, read }
}

export function RightSidebar({ activity, revision, host, activeFile, close, onManage }: {
  activity: Activity; revision: number; host: TreeHost; activeFile?: { target: Target; path: string }; close: () => void; onManage: () => void
}) {
  const { projects, error: projectsError } = useWorkspaceProjects(activity.target, revision)
  const [view, setView] = useState<SavedView>(() => readView(localStorage, activity.id, undefined))
  const save = (change: (view: SavedView) => SavedView) => setView(v => { const next = change(v); writeView(localStorage, activity.id, next); return next })
  const wanted = view.scope.kind === 'project' ? view.scope.projectId : undefined
  // Only a ready project can be the scope; one that left the activity, or is not ready, shows the activity's own folder.
  const project = wanted ? projects?.find(p => p.projectId === wanted && p.state === 'Pronta') : undefined
  const resolving = !!wanted && !projects
  const scope = project ? checkoutTarget(activity, project) : activity.target
  const shown = project ? scopeKey({ kind: 'project', projectId: project.projectId }) : ''
  const expanded = view.expanded[shown] ?? []
  const setExpanded = (paths: string[]) => save(v => ({ ...v, expanded: { ...v.expanded, [shown]: paths } }))
  const enter = (projectId?: string) => save(v => ({ ...v, scope: projectId ? { kind: 'project', projectId } : { kind: 'activity' } }))

  const { statuses, set: setStatus, read: readStatus } = useStatuses(activity, projects ?? [], view.tab === 'changes' || (view.tab === 'files' && !!project))
  const { pulls, read: readPulls } = usePulls(activity, projects ?? [])
  const scoped = project ? [project] : (projects ?? [])
  const changed = scoped.reduce((sum, p) => sum + (statuses[p.projectId]?.status ? changedCount(statuses[p.projectId].status!) : 0), 0)
  const dot = checksDot(scoped.flatMap(p => pulls[p.projectId]?.checks ?? []))
  const decor = useMemo(() => project ? decorations(statuses[project.projectId]?.status) : undefined, [project, statuses])

  const controls = useRef<TreeControls>(undefined)
  const [query, setQuery] = useState('')
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new scope starts with an empty search.
  useEffect(() => { setQuery('') }, [shown])
  const tool = useAction()
  const ready = (projects ?? []).filter(p => p.state === 'Pronta')
  const active = activeFile && (['environmentId', 'workspaceId', 'projectId', 'worktreeId'] as const).every(k => activeFile.target[k] === scope[k]) ? activeFile.path : undefined
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([])

  return <div className="right-sidebar">
    <header className="explorer-heading">
      <div role="tablist" aria-label="Painel da atividade" className="explorer-tabs">
        {tabs.map((tab, i) => <button key={tab.id} ref={el => { tabRefs.current[i] = el }} type="button" role="tab" aria-selected={view.tab === tab.id}
          tabIndex={view.tab === tab.id ? 0 : -1} aria-label={tab.id === 'changes' && changed ? `${tab.label}: ${changed} arquivos alterados` : tab.id === 'checks' && dot ? `${tab.label}: ${dot === 'failed' ? 'há checks com falha' : 'há checks rodando'}` : tab.label}
          title={tab.label} className="explorer-tab" onClick={() => save(v => ({ ...v, tab: tab.id }))}
          onKeyDown={event => {
            const next = event.key === 'ArrowRight' ? (i + 1) % tabs.length : event.key === 'ArrowLeft' ? (i + tabs.length - 1) % tabs.length : -1
            if (next < 0) return
            event.preventDefault(); save(v => ({ ...v, tab: tabs[next].id })); tabRefs.current[next]?.focus()
          }}>
          <Icon name={tab.icon}/>
          {tab.id === 'changes' && badgeText(changed) && <span className="explorer-badge">{badgeText(changed)}</span>}
          {tab.id === 'checks' && dot && <span className={`explorer-dot ${dot}`} aria-hidden="true"/>}
        </button>)}
      </div>
      <button type="button" aria-label="Recolher explorador" title="Recolher explorador" className="icon-button" onClick={close}><Icon name="close"/></button>
    </header>

    <div className="explorer-scope">
      {project ? <nav className="scope-path" aria-label="Escopo do explorador">
        <button type="button" className="icon-button scope-back" aria-label={`Voltar para ${activity.title}`} title={`Voltar para ${activity.title}`} onClick={() => enter()}><Icon name="chevronRight"/></button>
        <button type="button" className="scope-crumb" onClick={() => enter()}>{activity.title}</button>
        <span className="scope-separator" aria-hidden="true">/</span>
        <MenuButton label="Trocar de projeto" className="scope-project" buttonLabel={`Projeto ${project.name}; trocar de projeto`}
          button={<><span>{project.name}</span><Icon name="chevron"/></>}>
          {close => ready.map(p => <button key={p.projectId} type="button" role="option" aria-selected={p.projectId === project.projectId}
            onClick={() => { close(); enter(p.projectId) }}><span><strong>{p.name}</strong><small>{statuses[p.projectId]?.status?.branch ?? p.reference}</small></span>
            {p.projectId === project.projectId && <Icon name="check"/>}</button>)}
        </MenuButton>
      </nav> : <p className="scope-path"><strong>{activity.title}</strong></p>}
      {view.tab === 'files' && <div className="scope-tools">
        {!activity.archived && <>
          <button type="button" className="icon-button" aria-label="Novo arquivo" title="Novo arquivo" onClick={() => controls.current?.create('file')}><Icon name="newFile"/></button>
          <button type="button" className="icon-button" aria-label="Nova pasta" title="Nova pasta" onClick={() => controls.current?.create('folder')}><Icon name="newFolder"/></button>
        </>}
        <button type="button" className="icon-button" aria-label="Atualizar" title="Atualizar" onClick={() => controls.current?.refresh()}><Icon name="refresh"/></button>
        <button type="button" className="icon-button" aria-label="Recolher tudo" title="Recolher tudo" onClick={() => controls.current?.collapseAll()}><Icon name="collapse"/></button>
        {project && <MenuButton label="Mais ações do projeto" className="icon-button" buttonLabel="Mais ações do projeto" title="Mais ações" role="menu" button={<Icon name="more"/>}>
          {close => <>
            {!activity.archived && <button type="button" role="menuitem" disabled={tool.busy} onClick={() => { close(); void tool.run(async () => host.open(await createTerminal(scope))) }}><span>Abrir terminal</span><Icon name="terminal"/></button>}
            <button type="button" role="menuitem" disabled={tool.busy} onClick={() => { close(); void tool.run(() => window.mirai!.command(command('editor.open', scope))) }}><span>Abrir no VS Code</span><Icon name="code"/></button>
          </>}
        </MenuButton>}
      </div>}
      {view.tab !== 'files' && project && <div className="scope-tools">
        <button type="button" className="icon-button" aria-label="Atualizar" title="Atualizar"
          onClick={() => view.tab === 'changes' ? void readStatus(project.projectId) : void readPulls(project.projectId)}><Icon name="refresh"/></button>
      </div>}
    </div>
    {tool.error && <p className="explorer-error" role="alert">{tool.error}</p>}
    {projectsError && <p className="explorer-error" role="alert">{projectsError}</p>}

    {resolving && <p className="explorer-note" role="status">Carregando projetos…</p>}
    {!resolving && view.tab === 'files' && <>
      <div className="explorer-search">
        <Icon name="search"/>
        <input type="search" aria-label="Buscar arquivos" placeholder="Buscar arquivos…" value={query} autoComplete="off" spellCheck={false}
          onChange={e => setQuery(e.target.value)} onKeyDown={e => { if (e.key === 'Escape') { e.preventDefault(); setQuery('') } }}/>
      </div>
      {project ? <FileTree key={project.worktreeId} target={scope} project label={`Arquivos de ${project.name}`} host={host} expanded={expanded} setExpanded={setExpanded}
        active={active} decor={decor} query={query} controls={controls}/>
      : <div className="explorer-activity">
        {!query.trim() && <section className="explorer-section explorer-projects" aria-labelledby="explorer-projects">
          <h2 id="explorer-projects">Projetos</h2>
          {!projects ? <p className="explorer-note" role="status">Carregando projetos…</p> : projects.length ? <ul>
            {projects.map(p => <ProjectEntry key={p.projectId} activity={activity} project={p} status={statuses[p.projectId]} onEnter={() => enter(p.projectId)}/>)}
          </ul> : <p className="explorer-note">Nenhum projeto nesta atividade. {!activity.archived && <button type="button" className="link-button" onClick={onManage}>Acrescentar projeto</button>}</p>}
        </section>}
        <section className="explorer-section explorer-files" aria-labelledby="explorer-files">
          {!query.trim() && <h2 id="explorer-files">Arquivos da atividade</h2>}
          <FileTree key="activity" target={activity.target} project={false} label="Arquivos da atividade" host={host} expanded={expanded} setExpanded={setExpanded}
            active={active} query={query} controls={controls}
            empty={<div className="explorer-empty"><p>Nenhum arquivo na atividade. Crie um arquivo para notas ou rascunhos que não entram nos projetos.</p>
              {!activity.archived && <button type="button" onClick={() => controls.current?.create('file')}><Icon name="newFile"/>Novo arquivo</button>}</div>}/>
        </section>
      </div>}
    </>}

    {!resolving && view.tab === 'changes' && (project
      ? <Changes target={scope} project={project} entry={statuses[project.projectId]} archived={!!activity.archived} open={host.open}
        onStatus={status => setStatus(project.projectId, status)}/>
      : <ProjectChangesList projects={projects} statuses={statuses} onEnter={enter}/>)}

    {!resolving && view.tab === 'checks' && (project
      ? <Checks info={pulls[project.projectId]} refresh={() => void readPulls(project.projectId)}/>
      : <ProjectChecksList projects={projects} pulls={pulls} onEnter={enter}/>)}
  </div>
}

const states: Record<string, { label: string; tone: string }> = {
  Pronta: { label: 'Pronta', tone: 'ok' }, Falhou: { label: 'Falhou', tone: 'error' }, AguardaEscolha: { label: 'Aguarda escolha', tone: 'warn' }, pending: { label: 'Preparando', tone: 'pending' },
}
export const projectState = (state: string) => states[state] ?? { label: state, tone: 'pending' }

/** A project in the activity's view: a ready one opens its tree; one that is not shows why, with the actions that fix it. */
function ProjectEntry({ activity, project, status, onEnter }: { activity: Activity; project: WorkspaceProject; status?: StatusEntry; onEnter: () => void }) {
  const { busy, error, run } = useAction()
  const state = projectState(project.state)
  const ready = project.state === 'Pronta', waiting = project.state === 'AguardaEscolha'
  const act = (action: 'worktree.retry' | 'worktree.useLocal') => void run(() => window.mirai!.command(command(action, checkoutTarget(activity, project),
    action === 'worktree.useLocal' ? { commit: project.localCommit } : {})))
  return <li className="project-entry">
    <button type="button" className="project-entry-main" disabled={!ready} onClick={onEnter} title={ready ? `Abrir ${project.name}` : undefined}>
      <Icon name="branch"/>
      <span className="project-entry-name"><strong>{project.name}</strong><code>{status?.status?.branch ?? project.reference}</code></span>
      <span className={`checkout-state ${state.tone}`}>{state.label}</span>
      {ready && <Icon name="chevronRight"/>}
    </button>
    {!ready && <div className="project-entry-detail">
      {project.error && <p role="alert">{project.error}</p>}
      {waiting && project.localCommit && <p className="field-hint">Commit local: <code>{project.localCommit}</code></p>}
      {!activity.archived && (waiting || project.state === 'Falhou') && <div className="tool-actions">
        {waiting && <button type="button" disabled={busy} onClick={() => act('worktree.useLocal')}>Usar commit local</button>}
        <button type="button" disabled={busy} onClick={() => act('worktree.retry')}>Tentar novamente</button>
      </div>}
      {error && <p role="alert">{error}</p>}
    </div>}
  </li>
}


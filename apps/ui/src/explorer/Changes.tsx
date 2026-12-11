import { useState } from 'react'
import { changedCount, command, type Change, type Status, type Target, type WorkspaceTab } from '@mirai/contracts'
import { Icon } from '../Icon'
import { ConfirmDialog } from '../ui/Dialog'
import { useAction } from '../ui/useAction'
import type { WorkspaceProject } from '../worktrees/ProjectRow'
import { baseName, parentPath } from './tree'
import type { StatusEntry } from './RightSidebar'

const letterNames: Record<Change['letter'], string> = { M: 'Modificado', A: 'Novo no índice', D: 'Removido', R: 'Renomeado', U: 'Não rastreado', C: 'Conflito' }

/** The activity's projects with their branch and how many files changed; a click enters the project. */
export function ProjectChangesList({ projects, statuses, onEnter }: {
  projects?: WorkspaceProject[]; statuses: Record<string, StatusEntry>; onEnter: (projectId: string) => void
}) {
  if (!projects) return <p className="explorer-note" role="status">Carregando projetos…</p>
  const ready = projects.filter(p => p.state === 'Pronta')
  if (!ready.length) return <p className="explorer-note">Nenhum projeto pronto nesta atividade.</p>
  return <ul className="explorer-list">{ready.map(p => {
    const entry = statuses[p.projectId], count = entry?.status ? changedCount(entry.status) : undefined
    return <li key={p.projectId}><button type="button" className="explorer-list-item" onClick={() => onEnter(p.projectId)}>
      <Icon name="branch"/><span className="project-entry-name"><strong>{p.name}</strong><code>{entry?.status?.branch ?? p.reference}</code></span>
      <span className="explorer-count">{entry?.error ? 'Erro' : count === undefined ? '…' : count ? `${count} alterado${count > 1 ? 's' : ''}` : 'Sem alterações'}</span>
      <Icon name="chevronRight"/>
    </button></li>
  })}</ul>
}

/** One project's changes: branch and sync, the commit box, and the staged, changed and conflicting files. */
export function Changes({ target, project, entry, archived, open, onStatus }: {
  target: Target; project: WorkspaceProject; entry?: StatusEntry; archived: boolean; open: (tab: WorkspaceTab) => void; onStatus: (status: Status) => void
}) {
  const { busy, error, run } = useAction()
  const [message, setMessage] = useState('')
  const [confirm, setConfirm] = useState<{ kind: 'stageAll' } | { kind: 'discard'; paths: string[] }>()
  const status = entry?.status
  if (!status) return entry?.error ? <p className="explorer-error" role="alert">{entry.error}</p> : <p className="explorer-note" role="status">Lendo o status…</p>
  const git = async (action: string, payload = {}) => {
    const next = await run(() => window.mirai!.command(command(action, target, payload)))
    if (next) onStatus(next as unknown as Status)
    return next
  }
  const showDiff = (change: Change, staged: boolean) => open({ kind: 'diff', target, name: project.name, path: project.path ?? '', file: change.path, staged })
  async function commit(all = false) {
    if (await git('git.commit', { message, all })) setMessage('')
  }
  const empty = !status.staged.length && !status.changes.length && !status.conflicts.length
  const writable = !archived
  return <div className="changes">
    <div className="changes-branch">
      <Icon name="branch"/><strong>{status.branch ?? 'HEAD destacado'}</strong>
      <span className="changes-sync">{status.upstream ? <>{status.upstream} <span title={`${status.ahead} à frente, ${status.behind} atrás`}>↑{status.ahead} ↓{status.behind}</span></> : 'Sem branch remota'}</span>
    </div>
    {writable && <div className="actions changes-sync-actions">
      <button type="button" disabled={busy || !status.upstream} title={status.upstream ? `Traz os commits de ${status.upstream} sem criar merge` : 'A branch não tem branch remota'}
        onClick={() => void git('git.pull')}><Icon name="pull"/>Pull</button>
      <button type="button" disabled={busy || !status.branch} title={status.upstream ? `Envia para ${status.upstream}` : 'Publica a branch em origin'}
        onClick={() => void git('git.push')}><Icon name="send"/>Push</button>
    </div>}
    {writable && !empty && <form className="changes-commit" onSubmit={event => {
      event.preventDefault()
      if (!message.trim()) return
      if (!status.staged.length) setConfirm({ kind: 'stageAll' }); else void commit()
    }}>
      <label className="sr-only" htmlFor={`commit-${project.worktreeId}`}>Mensagem do commit</label>
      <textarea id={`commit-${project.worktreeId}`} rows={2} placeholder="Mensagem do commit…" value={message} onChange={e => setMessage(e.target.value)}
        onKeyDown={e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); e.currentTarget.form?.requestSubmit() } }}/>
      <button type="submit" className="primary" disabled={busy || !message.trim()} title="Commit (Ctrl+Enter)"><Icon name="check"/>Commit</button>
    </form>}
    {error && <p className="explorer-error" role="alert">{error}</p>}
    {empty && <div className="explorer-empty"><p><strong>Sem alterações</strong></p>
      <p>{status.upstream ? (status.ahead ? `${status.ahead} commit${status.ahead > 1 ? 's' : ''} para enviar a ${status.upstream}` : `Nada à frente de ${status.upstream}`) : 'Nada para enviar'}</p></div>}
    <ChangeGroup title="Conflitos" changes={status.conflicts} onOpen={c => showDiff(c, false)}/>
    <ChangeGroup title="Staged" changes={status.staged} onOpen={c => showDiff(c, true)}
      all={writable ? { label: 'Unstage de tudo', icon: 'minus', run: () => void git('git.unstage') } : undefined}
      each={writable ? [{ label: 'Unstage', icon: 'minus', run: c => void git('git.unstage', { paths: [c.path] }) }] : []} busy={busy}/>
    <ChangeGroup title="Alterações" changes={status.changes} onOpen={c => showDiff(c, false)}
      all={writable ? { label: 'Stage de tudo', icon: 'add', run: () => void git('git.stage') } : undefined}
      each={writable ? [{ label: 'Descartar', icon: 'rewind', run: c => setConfirm({ kind: 'discard', paths: [c.path] }) },
        { label: 'Stage', icon: 'add', run: c => void git('git.stage', { paths: [c.path] }) }] : []} busy={busy}/>
    {confirm?.kind === 'stageAll' && <ConfirmDialog title="Nada em stage. Fazer stage de todas as alterações e commitar?" confirm="Fazer stage e commitar"
      busy={busy} onClose={() => setConfirm(undefined)} onConfirm={() => { setConfirm(undefined); void commit(true) }}/>}
    {confirm?.kind === 'discard' && <ConfirmDialog title={`Descartar as alterações em ${baseName(confirm.paths[0])}? Isso não pode ser desfeito.`} confirm="Descartar" tone="danger"
      busy={busy} onClose={() => setConfirm(undefined)} onConfirm={() => { const paths = confirm.paths; setConfirm(undefined); void git('git.discard', { paths }) }}>
      <p>Um arquivo novo, não rastreado, vai para a lixeira do sistema.</p>
    </ConfirmDialog>}
  </div>
}

type Action = { label: string; icon: 'add' | 'minus' | 'rewind'; run: (change: Change) => void }
function ChangeGroup({ title, changes, onOpen, all, each = [], busy }: {
  title: string; changes: Change[]; onOpen: (change: Change) => void; all?: { label: string; icon: 'add' | 'minus'; run: () => void }; each?: Action[]; busy?: boolean
}) {
  const [open, setOpen] = useState(true)
  if (!changes.length) return null
  return <section className="change-group" aria-label={title}>
    <header className="change-group-head">
      <button type="button" className="change-group-toggle" aria-expanded={open} onClick={() => setOpen(!open)}><Icon name="chevronRight"/>{title}<span className="explorer-count">{changes.length}</span></button>
      {all && <button type="button" className="icon-button" aria-label={all.label} title={all.label} disabled={busy} onClick={all.run}><Icon name={all.icon}/></button>}
    </header>
    {open && <ul>{changes.map(change => <li key={change.path} className="change-row">
      <button type="button" className="change-file" title={change.from ? `${change.from} → ${change.path}` : change.path} onClick={() => onOpen(change)}>
        <Icon name="file"/><span className="tree-name">{baseName(change.path)}</span><span className="tree-dir">{parentPath(change.path)}</span>
      </button>
      <span className="change-actions">{each.map(a => <button key={a.label} type="button" className="icon-button" aria-label={`${a.label} ${change.path}`} title={a.label}
        disabled={busy} onClick={() => a.run(change)}><Icon name={a.icon}/></button>)}</span>
      <span className={`change-letter git-${change.letter}`} title={letterNames[change.letter]}>{change.letter}</span>
    </li>)}</ul>}
  </section>
}

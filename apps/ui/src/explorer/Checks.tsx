import { useState } from 'react'
import { Icon } from '../Icon'
import { Markdown } from '../chat/Markdown'
import { duration } from '../chat/labels'
import { ago, iso, moment } from '../ui/format'
import type { WorkspaceProject } from '../worktrees/ProjectRow'
import { checkState, checkSummary, prStateLabel, sortChecks, type Check, type CheckState } from './rules'

export interface Comment { kind: 'comment' | 'review'; at?: number; body: string; state?: string; url: string | null; author: string; bot: boolean }
export interface PullInfo {
  branch?: string | null; pr?: { number: number; title: string; state: string; draft: boolean; url: string; updatedAt?: number } | null
  checks?: Check[]; comments?: Comment[]; error?: string; loading?: boolean; at?: number
}

const stateIcons: Record<CheckState, 'x' | 'circle' | 'checkCircle' | 'minus'> = { failed: 'x', pending: 'circle', success: 'checkCircle', skipped: 'minus' }
const stateNames: Record<CheckState, string> = { failed: 'Falhou', pending: 'Pendente', success: 'Sucesso', skipped: 'Ignorado' }
const reviewStates: Record<string, string> = { APPROVED: 'aprovou', CHANGES_REQUESTED: 'pediu mudanças', COMMENTED: 'comentou', DISMISSED: 'teve a review descartada' }
const noMarkdownActions = { languages: [], runCommand: async () => {}, onFile: async () => { throw Error('Abra o link no GitHub') } }

function Summary({ checks }: { checks: Check[] }) {
  const count = checkSummary(checks)
  if (!checks.length) return <span>Nenhum check</span>
  return <span className="checks-summary">
    <span className="check-success">{count.success} com sucesso</span> · <span className="check-failed">{count.failed} falharam</span> · <span className="check-pending">{count.pending} pendentes</span>
  </span>
}

/** The activity's projects with their pull request and checks; a click enters the project. */
export function ProjectChecksList({ projects, pulls, onEnter }: { projects?: WorkspaceProject[]; pulls: Record<string, PullInfo>; onEnter: (projectId: string) => void }) {
  if (!projects) return <p className="explorer-note" role="status">Carregando projetos…</p>
  const ready = projects.filter(p => p.state === 'Pronta')
  if (!ready.length) return <p className="explorer-note">Nenhum projeto pronto nesta atividade.</p>
  return <ul className="explorer-list">{ready.map(p => {
    const info = pulls[p.projectId]
    return <li key={p.projectId}><button type="button" className="explorer-list-item" onClick={() => onEnter(p.projectId)}>
      <Icon name="checkCircle"/>
      <span className="project-entry-name"><strong>{p.name}</strong>
        <small>{!info || (info.loading && !info.at) ? 'Carregando…' : info.error ? info.error : info.pr ? <>#{info.pr.number} {prStateLabel(info.pr)} · <Summary checks={info.checks ?? []}/></> : 'Nenhum PR para a branch'}</small></span>
      <Icon name="chevronRight"/>
    </button></li>
  })}</ul>
}

/** One project's pull request: its state, the checks by state, and the comments and reviews with a people/bots filter. */
export function Checks({ info, refresh }: { info?: PullInfo; refresh: () => void }) {
  const [filter, setFilter] = useState<'all' | 'people' | 'bots'>('all')
  if (!info || (info.loading && !info.at)) return <p className="explorer-note" role="status">Carregando o pull request…</p>
  if (info.error) return <div className="explorer-empty"><p role="alert">{info.error}</p><button type="button" onClick={refresh}><Icon name="refresh"/>Tentar de novo</button></div>
  if (!info.pr) return <div className="explorer-empty"><p>{info.branch ? `Nenhum PR para a branch ${info.branch}` : 'O checkout não está numa branch'}</p></div>
  const { pr } = info, checks = sortChecks(info.checks ?? []), comments = info.comments ?? []
  const people = comments.filter(c => !c.bot).length, bots = comments.length - people
  const shown = comments.filter(c => filter === 'all' || (filter === 'bots') === c.bot)
  return <div className="checks">
    <header className="pr-head">
      <a href={pr.url} target="_blank" rel="noreferrer" className="pr-number">#{pr.number}</a>
      <span className={`pr-state ${pr.state.toLowerCase()}${pr.draft ? ' draft' : ''}`}>{prStateLabel(pr)}</span>
      <a href={pr.url} target="_blank" rel="noreferrer" className="icon-button" aria-label="Abrir o PR no GitHub" title="Abrir no GitHub"><Icon name="external"/></a>
    </header>
    <p className="pr-title">{pr.title}</p>
    {pr.updatedAt && <p className="field-hint">Atualizado <time dateTime={iso(pr.updatedAt)} title={moment(pr.updatedAt)}>{ago(pr.updatedAt)}</time></p>}
    <section aria-label="Checks" className="checks-list">
      <p className="checks-line"><Summary checks={checks}/>{info.loading && <span className="field-hint"> · atualizando…</span>}</p>
      <ul>{checks.map(check => {
        const state = checkState(check)
        const took = check.startedAt && check.completedAt ? duration(check.completedAt - check.startedAt) : undefined
        return <li key={`${check.name}-${check.url}`} className={`check-row state-${state}`}>
          <span className="check-icon" title={stateNames[state]}><Icon name={stateIcons[state]}/><span className="sr-only">{stateNames[state]}</span></span>
          <span className="tree-name">{check.name}</span>
          {took && <span className="tree-dir">{took}</span>}
          {check.url && <a href={check.url} target="_blank" rel="noreferrer" className="icon-button" aria-label={`Abrir ${check.name}`} title="Abrir"><Icon name="external"/></a>}
        </li>
      })}</ul>
    </section>
    <section aria-label="Comentários" className="pr-comments">
      <header className="change-group-head"><h2>Comentários <span className="explorer-count">{comments.length}</span></h2></header>
      {comments.length > 0 && <fieldset className="segmented"><legend className="sr-only">Filtrar comentários</legend>
        {([['all', `Todos ${comments.length}`], ['people', `Humanos ${people}`], ['bots', `Bots ${bots}`]] as const).map(([id, label]) =>
          <button key={id} type="button" aria-pressed={filter === id} onClick={() => setFilter(id)}>{label}</button>)}
      </fieldset>}
      {!comments.length && <p className="explorer-note">Nenhum comentário.</p>}
      {shown.map(c => <article key={`${c.kind}-${c.author}-${c.at}-${c.url}`} className="pr-comment">
        <header><strong>{c.author}</strong>{c.bot && <span className="tag">Bot</span>}
          {c.kind === 'review' && c.state && <span className="field-hint">{reviewStates[c.state] ?? c.state.toLowerCase()}</span>}
          {c.at && <time className="field-hint" dateTime={iso(c.at)} title={moment(c.at)}>{ago(c.at)}</time>}</header>
        {c.body ? <Markdown text={c.body} {...noMarkdownActions}/> : null}
      </article>)}
    </section>
  </div>
}

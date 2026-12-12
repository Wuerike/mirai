import { t } from '../settings/text'
import { appError } from "@mirai/contracts"
import { useState } from 'react'
import { Icon } from '../Icon'
import { Markdown } from '../chat/Markdown'
import { duration } from '../chat/labels'
import { ago, iso, moment } from '../ui/format'
import { checkState, checkSummary, prStateLabel, sortChecks, type Check, type CheckState } from './rules'

export interface Comment { kind: 'comment' | 'review'; at?: number; body: string; state?: string; url: string | null; author: string; bot: boolean }
export interface PullInfo {
  branch?: string | null; pr?: { number: number; title: string; state: string; draft: boolean; url: string; updatedAt?: number } | null
  checks?: Check[]; comments?: Comment[]; error?: string; loading?: boolean; at?: number
}

const stateIcons: Record<CheckState, 'x' | 'circle' | 'checkCircle' | 'minus'> = { failed: 'x', pending: 'circle', success: 'checkCircle', skipped: 'minus' }
const stateNames: Record<CheckState, string> = { get failed(){return t("Falhou")}, get pending(){return t("Pendente")}, get success(){return t("Sucesso")}, get skipped(){return t("Ignorado")} }
const reviewStates: Record<string, string> = { get APPROVED(){return t("aprovou")}, get CHANGES_REQUESTED(){return t("pediu mudanças")}, get COMMENTED(){return t("comentou")}, get DISMISSED(){return t("teve a review descartada")} }
const noMarkdownActions = { languages: [], runCommand: async () => {}, onFile: async () => { throw appError('openTheLinkOnGithub') } }

function Summary({ checks }: { checks: Check[] }) {
  const count = checkSummary(checks)
  if (!checks.length) return <span>{t("Nenhum check")}</span>
  const parts = [
    count.failed ? <span key="f" className="check-failed">{count.failed} {count.failed > 1 ? t("falharam") : t("falhou")}</span> : null,
    count.pending ? <span key="p" className="check-pending">{count.pending} {count.pending > 1 ? t("pendentes") : t("pendente")}</span> : null,
    count.success ? <span key="s" className="check-success">{count.success} {t("com sucesso")}</span> : null,
    count.skipped ? <span key="k">{count.skipped} {count.skipped > 1 ? t("ignorados") : t("ignorado")}</span> : null,
  ].filter(Boolean)
  return <span className="checks-summary">{parts.flatMap((part, i) => i ? [' · ', part] : [part])}</span>
}

/** One project's pull request: its state, the checks by state, and the comments and reviews with a people/bots filter. */
export function Checks({ info, refresh }: { info?: PullInfo; refresh: () => void }) {
  const [filter, setFilter] = useState<'all' | 'people' | 'bots'>('all')
  if (!info || (info.loading && !info.at)) return <p className="explorer-note" role="status">{t("Carregando o pull request…")}</p>
  if (info.error) return <div className="explorer-empty"><p role="alert">{info.error}</p><button type="button" onClick={refresh}><Icon name="refresh"/>{t("Tentar de novo")}</button></div>
  if (!info.pr) return <div className="explorer-empty"><p>{info.branch ? t("Nenhum PR para a branch {0}", info.branch) : t("O checkout não está numa branch")}</p></div>
  const { pr } = info, checks = sortChecks(info.checks ?? []), comments = info.comments ?? []
  const people = comments.filter(c => !c.bot).length, bots = comments.length - people
  const shown = comments.filter(c => filter === 'all' || (filter === 'bots') === c.bot)
  return <div className="checks">
    <header className="pr-head">
      <a href={pr.url} target="_blank" rel="noreferrer" className="pr-number">#{pr.number}</a>
      <span className={`pr-state ${pr.state.toLowerCase()}${pr.draft ? ' draft' : ''}`}>{prStateLabel(pr)}</span>
      <a href={pr.url} target="_blank" rel="noreferrer" className="icon-button" aria-label={t("Abrir o PR no GitHub")} title={t("Abrir no GitHub")}><Icon name="external"/></a>
    </header>
    <p className="pr-title">{pr.title}</p>
    {pr.updatedAt && <p className="field-hint">{t("Atualizado")} <time dateTime={iso(pr.updatedAt)} title={moment(pr.updatedAt)}>{ago(pr.updatedAt)}</time></p>}
    <section aria-label="Checks" className="checks-list">
      <p className="checks-line"><Summary checks={checks}/>{info.loading && <span className="field-hint"> {t("· atualizando…")}</span>}</p>
      <ul>{checks.map(check => {
        const state = checkState(check)
        const took = check.startedAt && check.completedAt ? duration(check.completedAt - check.startedAt) : undefined
        return <li key={`${check.name}-${check.url}`} className={`check-row state-${state}`}>
          <span className="check-icon" title={stateNames[state]}><Icon name={stateIcons[state]}/><span className="sr-only">{stateNames[state]}</span></span>
          <span className="tree-name">{check.name}</span>
          {took && <span className="tree-dir">{took}</span>}
          {check.url && <a href={check.url} target="_blank" rel="noreferrer" className="icon-button" aria-label={t("Abrir {0}", check.name)} title={t("Abrir")}><Icon name="external"/></a>}
        </li>
      })}</ul>
    </section>
    <section aria-label={t("Comentários")} className="pr-comments">
      <header className="change-group-head"><h2>{t("Comentários")} <span className="explorer-count">{comments.length}</span></h2></header>
      {comments.length > 0 && <fieldset className="segmented"><legend className="sr-only">{t("Filtrar comentários")}</legend>
        {([['all', t("Todos {0}", comments.length)], ['people', t("Humanos {0}", people)], ['bots', `Bots ${bots}`]] as const).map(([id, label]) =>
          <button key={id} type="button" aria-pressed={filter === id} onClick={() => setFilter(id)}>{label}</button>)}
      </fieldset>}
      {!comments.length && <p className="explorer-note">{t("Nenhum comentário.")}</p>}
      {shown.map(c => <article key={`${c.kind}-${c.author}-${c.at}-${c.url}`} className="pr-comment">
        <header><strong>{c.author}</strong>{c.bot && <span className="tag">Bot</span>}
          {c.kind === 'review' && c.state && <span className="field-hint">{reviewStates[c.state] ?? c.state.toLowerCase()}</span>}
          {c.at && <time className="field-hint" dateTime={iso(c.at)} title={moment(c.at)}>{ago(c.at)}</time>}</header>
        {c.body ? <Markdown text={c.body} {...noMarkdownActions}/> : null}
      </article>)}
    </section>
  </div>
}

import { Button, SegmentedControl } from '../ui'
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
  checks?: Check[]; comments?: Comment[]; error?: string; reason?:string; loading?: boolean; at?: number
}

const stateIcons: Record<CheckState, 'x' | 'circle' | 'checkCircle' | 'minus'> = { failed: 'x', pending: 'circle', success: 'checkCircle', skipped: 'minus' }
const stateNames: Record<CheckState, string> = { get failed(){return t('failed')}, get pending(){return t('pending')}, get success(){return t('success')}, get skipped(){return t('skipped')} }
const reviewStates: Record<string, string> = { get APPROVED(){return t('reviewApproved')}, get CHANGES_REQUESTED(){return t('reviewChangesRequested')}, get COMMENTED(){return t('reviewCommented')}, get DISMISSED(){return t('reviewDismissed')} }
const noMarkdownActions = { languages: [], runCommand: async () => {}, onFile: async () => { throw appError('openTheLinkOnGithub') } }

function Summary({ checks }: { checks: Check[] }) {
  const count = checkSummary(checks)
  if (!checks.length) return <span>{t('noChecks')}</span>
  const parts = [
    count.failed ? <span key="f" className="check-failed">{count.failed} {count.failed > 1 ? t('multipleChecksFailed') : t('singleCheckFailed')}</span> : null,
    count.pending ? <span key="p" className="check-pending">{count.pending} {count.pending > 1 ? t('multipleChecksPending') : t('singleCheckPending')}</span> : null,
    count.success ? <span key="s" className="check-success">{count.success} {t('checksSuccessful')}</span> : null,
    count.skipped ? <span key="k">{count.skipped} {count.skipped > 1 ? t('multipleChecksSkipped') : t('singleCheckSkipped')}</span> : null,
  ].filter(Boolean)
  return <span className="checks-summary">{parts.flatMap((part, i) => i ? [' · ', part] : [part])}</span>
}

/** One project's pull request: its state, the checks by state, and the comments and reviews with a people/bots filter. */
export function Checks({ info, refresh,project }: { project:()=>void; info?: PullInfo; refresh: () => void }) {
  const [filter, setFilter] = useState<'all' | 'people' | 'bots'>('all')
  if (!info || (info.loading && !info.at)) return <p className="explorer-note" role="status">{t('loadingPullRequest')}</p>
  if(info.error){
    const remote=info.reason==='githubOriginMissing'||info.reason==='theOriginRemoteIsNotOnGithub'
    const setup=info.reason==='githubSignIn'||info.reason==='installTheGithubCliGhToSeePull'
    return <div className="explorer-empty" data-density="header"><p role="alert">{info.error}</p>
      {remote?<Button onClick={project}>{t('viewProjectSetup')}</Button>:
        !setup&&<Button onClick={refresh}><Icon name="refresh"/>{t('retryQuery')}</Button>}
    </div>
  }
  if (!info.pr) return <div className="explorer-empty" data-density="header"><p>{info.branch ? t('noPullRequestForBranch', info.branch) : t('theCheckoutIsNotOnABranch')}</p></div>
  const { pr } = info, checks = sortChecks(info.checks ?? []), comments = info.comments ?? []
  const people = comments.filter(c => !c.bot).length, bots = comments.length - people
  const shown = comments.filter(c => filter === 'all' || (filter === 'bots') === c.bot)
  return <div className="checks">
    <header className="pr-head" data-density="compact">
      <a href={pr.url} target="_blank" rel="noreferrer" className="pr-number">#{pr.number}</a>
      <span className={`pr-state ${pr.state.toLowerCase()}${pr.draft ? ' draft' : ''}`}>{prStateLabel(pr)}</span>
      <a href={pr.url} target="_blank" rel="noreferrer" className="icon-button" aria-label={t('openPullRequestOnGitHub')} title={t('openOnGithub')}><Icon name="external"/></a>
    </header>
    <p className="pr-title">{pr.title}</p>
    {pr.updatedAt && <p className="field-hint">{t('updated')} <time dateTime={iso(pr.updatedAt)} title={moment(pr.updatedAt)}>{ago(pr.updatedAt)}</time></p>}
    <section aria-label="Checks" className="checks-list">
      <p className="checks-line"><Summary checks={checks}/>{info.loading && <span className="field-hint"> {t('refreshingSuffix')}</span>}</p>
      <ul>{checks.map(check => {
        const state = checkState(check)
        const took = check.startedAt && check.completedAt ? duration(check.completedAt - check.startedAt) : undefined
        return <li key={`${check.name}-${check.url}`} data-density="compact" className={`check-row state-${state}`}>
          <span className="check-icon" title={stateNames[state]}><Icon name={stateIcons[state]}/><span className="sr-only">{stateNames[state]}</span></span>
          <span className="tree-name">{check.name}</span>
          {took && <span className="tree-dir">{took}</span>}
          {check.url && <a href={check.url} target="_blank" rel="noreferrer" className="icon-button" aria-label={t('openNamedItem', check.name)} title={t('open')}><Icon name="external"/></a>}
        </li>
      })}</ul>
    </section>
    <section aria-label={t('comments')} className="pr-comments">
      <header className="change-group-head"><h2>{t('comments')} <span className="explorer-count">{comments.length}</span></h2></header>
      {comments.length > 0 && <SegmentedControl label={t('filterComments')} value={filter} onChange={setFilter} options={[
        {value:'all',label:t('allCommentsCount',comments.length)},
        {value:'people',label:t('peopleCommentsCount',people)},
        {value:'bots',label:`Bots ${bots}`},
      ]}/>}
      {!comments.length && <p className="explorer-note">{t('noComments')}</p>}
      {shown.map(c => <article key={`${c.kind}-${c.author}-${c.at}-${c.url}`} className="pr-comment">
        <header><strong>{c.author}</strong>{c.bot && <span className="tag">Bot</span>}
          {c.kind === 'review' && c.state && <span className="field-hint">{reviewStates[c.state] ?? c.state.toLowerCase()}</span>}
          {c.at && <time className="field-hint" dateTime={iso(c.at)} title={moment(c.at)}>{ago(c.at)}</time>}</header>
        {c.body ? <Markdown text={c.body} {...noMarkdownActions}/> : null}
      </article>)}
    </section>
  </div>
}

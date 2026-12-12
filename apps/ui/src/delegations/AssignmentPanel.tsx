import { t } from '../settings/text'
import { Icon } from '../Icon'
import { command, isRecord, type Target } from '@mirai/contracts'
import type { Session } from '../navigation'
import { moment } from '../ui/format'
import { Notice } from '../ui/Page'
import { useAction } from '../ui/useAction'

const labels:Record<string,string>={get active(){return t("Em andamento")},get blocked(){return t("Aguarda decisão de edição")},get completed(){return t("Concluída")},get cancelled(){return t("Encerrada")},get declined(){return t("Edição recusada")}}

export function SessionLink({session,current,open}:{session:Session;current:boolean;open:()=>void}) {
  const job=session.assignment
  const pending=session.pendingRequests
  const waiting=pending.some(r=>r.payload.kind==='approval') ? t("Aprovação pendente") : pending.length || session.question ? t("Pergunta pendente") : undefined
  const status=waiting ?? (job && (labels[job.state] ?? job.state))
  return <button type="button" className="nav-session" title={session.title} aria-current={current ? 'page' : undefined} onClick={open}>
    <Icon name={session.role==='branch' ? 'branchFrom' : 'chat'}/><span className="nav-session-title">{session.title}</span>
    {status && <small className={waiting || job?.state==='blocked' ? 'nav-status attention' : 'nav-status'}>{status}</small>}
  </button>
}

export function AssignmentSummary({session}:{session:Session}) {
  const job=session.assignment
  if (!job) return null
  return <div className="assignment-summary">
    <p className="assignment-goal">{job.goal}</p>
    <p className="field-hint">{job.names.join(', ') || t("Raiz da atividade")} · {job.intent==='read' ? t("Revisão") : t("Edição")} · {labels[job.state] ?? job.state}</p>
  </div>
}

export function AssignmentPanel({session,onOpen,own=true,archived}:{archived?:boolean;session:Session;onOpen:(target:Target)=>void;own?:boolean}) {
  const {busy,error,run}=useAction()
  const job=session.assignment
  if (!job) return null
  if (!own) return <div className="chat-notice">
    <button type="button" className="ghost-button" aria-label={t("Abrir sessão filha {0}", session.title)} onClick={()=>onOpen(session.target)}>
      <Icon name="branchFrom"/>{session.title} · {labels[job.state] ?? job.state}
    </button>
  </div>
  const conflict=session.conflict?.payload
  const blockers=Array.isArray(conflict?.blockers) ? conflict.blockers.filter(isRecord) : []
  const act=(action:string,decision?:string)=>void run(()=>window.mirai!.command(command(action,session.target,decision ? {decision,token:conflict?.token} : {})))
  const promote=own && !archived && job.intent==='read' && job.state==='active' && session.accessMode!=='read-only'
  const end=own && ['active','blocked'].includes(job.state)
  return <Notice className="assignment-panel" label={t("Atribuição ")+session.title} actions={(promote || end) && <>
      {promote && <button type="button" disabled={busy} onClick={()=>act('assignment.promote')}>{t("Permitir edição")}</button>}
      {end && <button type="button" className="ghost-button" disabled={busy} onClick={()=>act('assignment.end')}>{t("Encerrar atribuição")}</button>}
    </>}>
    <AssignmentSummary session={session}/>
    {session.authorization && <p className="field-hint">{t("Edição autorizada por")} {String(session.authorization.payload.actor)} · {moment(Number(session.authorization.payload.time))}</p>}
    {!archived && blockers.length>0 && <Notice tone="warn" title={t("Conflito de edição")} actions={<>
        <button type="button" className="primary" disabled={busy} onClick={()=>act('assignment.decide','allow')}>{t("Autorizar segunda edição")}</button>
        <button type="button" className="danger" disabled={busy} onClick={()=>act('assignment.decide','deny')}>{t("Recusar segunda edição")}</button>
      </>}>
      <p>{session.title} · {job.goal}</p>
      <ul className="item-list">{blockers.map(b=><li key={JSON.stringify([b.tree,b.target])}>
        <span className="item-head"><strong>{String(b.title)}</strong>{isRecord(b.tree) && <code>{String(b.tree.name)}</code>}</span>
        <span className="field-hint">{String(b.goal)}</span>
        <button type="button" className="ghost-button" onClick={()=>onOpen(b.target as Target)}>{t("Abrir sessão em andamento")}</button>
      </li>)}</ul>
    </Notice>}
    {error && <p role="alert">{error}</p>}
  </Notice>
}

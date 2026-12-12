import { t } from '../settings/text'
import { useState, type KeyboardEvent } from 'react'
import { command, isRecord, type Data, type Event, type Target } from '@mirai/contracts'
import { Icon } from '../Icon'
import { toolLabel, toolName } from './labels'
import { errorText } from '../ui/useAction'

interface Question { question: string; header?: string; options: { label: string; description?: string }[]; multiSelect: boolean }

const stateLabels: Record<string, string> = { get allowed(){return t("Permitido")}, get allowedSession(){return t("Permitido nesta sessão")}, get denied(){return t("Negado")}, get expired(){return t("Expirado")}, get answered(){return t("Respondido")} }

/** What the call touches: the command, the path, the address or the plan; otherwise its input. */
function detail(tool: string, input: Data) {
  for (const key of ['command', 'plan', 'file_path', 'notebook_path', 'path', 'url', 'pattern', 'query'])
    if (typeof input[key] === 'string' && input[key]) return String(input[key])
  return Object.keys(input).length ? JSON.stringify(input, null, 2) : tool
}

function questionsOf(payload: Data): Question[] {
  return (Array.isArray(payload.questions) ? payload.questions.filter(isRecord) : []).map(q => ({ question: String(q.question ?? ''),
    header: typeof q.header === 'string' ? q.header : undefined, multiSelect: q.multiSelect === true,
    options: (Array.isArray(q.options) ? q.options.filter(isRecord) : []).map(o => ({ label: String(o.label ?? ''),
      description: typeof o.description === 'string' ? o.description : undefined })) }))
}

const receiptIcons = { allowed: 'check', allowedSession: 'check', answered: 'check', denied: 'x', expired: 'stop' } as const

/** What a settled card says in one line: "Permitido · Bash git status", "Negado · <motivo>", "Respondido · Verde". */
function receipt(p: Data, cwd: string) {
  const state = String(p.state), tool = String(p.tool), input = isRecord(p.input) ? p.input : {}
  if (p.kind === 'question') {
    const answers = isRecord(p.answers) ? Object.values(p.answers).map(String).join(', ') : ''
    return state === 'answered' && answers ? answers : t("Pergunta")
  }
  const subject = tool === 'ExitPlanMode' ? t("sair do modo de plano")
    : `${toolName(tool)} ${typeof input.command === 'string' ? input.command : toolLabel({ name: tool, input, state: 'completed' }, cwd).target}`.trim()
  return state === 'denied' && typeof p.message === 'string' && p.message ? p.message : subject
}

/** The line a settled approval or question leaves in the timeline, where it was asked. */
export function Receipt({ event, cwd }: { event: Event; cwd: string }) {
  const state = String(event.payload.state), text = receipt(event.payload, cwd).replace(/\s+/g, ' ')
  const label = stateLabels[state] ?? state
  return <p className={`receipt ${state}`} title={`${label} · ${text}`}>
    <Icon name={receiptIcons[state as keyof typeof receiptIcons] ?? 'check'}/><strong>{label}</strong><span>· {text}</span></p>
}

/** An approval or question card of the timeline. Archived conversations show it without buttons. */
export function RequestCard({ event, target, readOnly }: { event: Event; target: Target; readOnly?: boolean }) {
  const p = event.payload, state = String(p.state)
  const [busy, setBusy] = useState(false), [error, setError] = useState('')
  async function send(action: string, payload: Data) {
    setBusy(true); setError('')
    try { await window.mirai!.command(command(action, target, { requestId: p.requestId, ...payload })) }
    catch (err) { setError(errorText(err)) } finally { setBusy(false) }
  }
  const props = { payload: p, state, readOnly: !!readOnly, busy, send }
  return <>{p.kind === 'question' ? <QuestionCard {...props}/> : <ApprovalCard {...props}/>}
    {error && <p className="request-error" role="alert">{error}</p>}</>
}

interface CardProps { payload: Data; state: string; readOnly: boolean; busy: boolean; send: (action: string, payload: Data) => Promise<void> }

function ApprovalCard({ payload, state, readOnly, busy, send }: CardProps) {
  const [denying, setDenying] = useState(false), [reason, setReason] = useState('')
  const tool = String(payload.tool), input = isRecord(payload.input) ? payload.input : {}
  const plan = tool === 'ExitPlanMode', pending = state === 'pending'
  const decide = (decision: string, message?: string) => void send('chat.respond', { decision, ...(message ? { message } : {}) })
  const buttons = pending || state === 'expired'
  return <section className={`request-card approval ${state}`} aria-label={plan ? t("Pedido para sair do modo de plano") : t("Pedido para usar {0}", toolName(tool))}>
    <header className="request-header">{plan ? t("Plano") : t("Aprovação")}</header>
    <p className="request-title">{plan ? t("O Claude quer sair do modo de plano e começar a executar") : <>{t("O Claude quer usar")} <strong>{toolName(tool)}</strong></>}</p>
    <pre className="request-detail">{detail(tool, input)}</pre>
    {!pending && <p className={`request-state ${state}`}>{stateLabels[state] ?? state}{typeof payload.message === 'string' && ` · ${payload.message}`}</p>}
    {buttons && !readOnly && (denying && pending ? <form className="request-deny" onSubmit={e => { e.preventDefault(); decide('deny', reason.trim()) }}>
      <input aria-label={t("Motivo da negação")} placeholder={t("Motivo, opcional…")} autoComplete="off" value={reason} onChange={e => setReason(e.target.value)}/>
      <button type="submit" className="danger" disabled={busy}>{t("Negar")}</button>
      <button type="button" className="ghost-button" disabled={busy} onClick={() => setDenying(false)}>{t("Cancelar")}</button>
    </form> : <div className="request-actions">
      <button type="button" className="primary" disabled={!pending || busy} onClick={() => decide('allow')}>{t("Permitir")}</button>
      {!plan && payload.grantable !== false && <button type="button" className="ghost-button" disabled={!pending || busy} onClick={() => decide('allowSession')}>{t("Permitir nesta sessão")}</button>}
      <button type="button" className="ghost-button" disabled={!pending || busy} onClick={() => setDenying(true)}>{t("Negar")}</button>
    </div>)}
  </section>
}

function QuestionCard({ payload, state, readOnly, busy, send }: CardProps) {
  const questions = questionsOf(payload), free = payload.tool === 'mirai_ask'
  const answers = isRecord(payload.answers) ? payload.answers : {}
  const [picked, setPicked] = useState<Record<string, string[]>>({}), [other, setOther] = useState<Record<string, string>>({})
  const pending = state === 'pending' && !readOnly
  /** A single choice gives way to a written answer; several choices take it along. */
  const answer = (q: Question) => {
    const typed = other[q.question]?.trim(), chosen = picked[q.question] ?? []
    return q.multiSelect ? [...chosen, ...typed ? [typed] : []] : typed ? [typed] : chosen.slice(0, 1)
  }
  const complete = questions.every(q => answer(q).length)
  function submit(values: Record<string, string[]>) {
    if (free) {
      const text = values[questions[0]?.question]?.[0] ?? ''
      void send('chat.answer', { text, answers: { answer: text } })
    } else void send('chat.respond', { answers: values })
  }
  const collect = () => Object.fromEntries(questions.map(q => [q.question, answer(q)]))
  function pick(q: Question, label: string) {
    // One question with one choice is answered by the click.
    if (questions.length === 1 && !q.multiSelect) return submit({ [q.question]: [label] })
    setPicked(current => {
      const chosen = current[q.question] ?? []
      return { ...current, [q.question]: q.multiSelect ? chosen.includes(label) ? chosen.filter(l => l !== label) : [...chosen, label] : [label] }
    })
  }
  const numbered = questions.length === 1
  /** With one question, digits 1–9 pick its options while the focus is on the card, outside the text field. */
  function digit(event: KeyboardEvent<HTMLElement>) {
    if (!pending || busy || !numbered || event.ctrlKey || event.metaKey || event.altKey || (event.target as HTMLElement).matches('input, textarea')) return
    const q = questions[0], option = q.options[Number(event.key) - 1]
    if (!/^[1-9]$/.test(event.key) || !option) return
    event.preventDefault(); pick(q, option.label)
  }
  return <section className={`request-card question ${state}`} aria-label={t("Pergunta do Claude")} onKeyDown={digit}>
    {questions.map(q => <div key={q.question} className="request-question">
      <header className="request-header">{q.header ?? t("Pergunta")}</header>
      <p className="request-text">{q.question}</p>
      {!pending ? <p className={`request-answer ${state}`}>{typeof answers[q.question] === 'string' ? String(answers[q.question]) : stateLabels[state] ?? state}</p> : <>
        {!!q.options.length && <fieldset className="request-options" aria-label={q.question}>
          {q.options.map((o, i) => <button key={o.label} type="button" disabled={busy}
            aria-pressed={(picked[q.question] ?? []).includes(o.label)} className="request-option" onClick={() => pick(q, o.label)}>
            {numbered && i < 9 && <kbd className="request-number" title={t("Tecla {0}", i + 1)}>{i + 1}</kbd>}<span><strong>{o.label}</strong>{o.description && <small>{o.description}</small>}</span>
          </button>)}
        </fieldset>}
        <textarea className="request-other" rows={free ? 3 : 1} aria-label={free ? t("Resposta") : t("Outra resposta")} placeholder={free ? t("Escreva a resposta…") : t("Outra resposta…")}
          value={other[q.question] ?? ''} onChange={e => setOther(current => ({ ...current, [q.question]: e.target.value }))}/>
      </>}
    </div>)}
    {pending && (free || questions.length > 1 || questions.some(q => q.multiSelect) || Object.values(other).some(v => v.trim())) &&
      <div className="request-actions"><button type="button" className="primary" disabled={busy || !complete} onClick={() => submit(collect())}>
        <Icon name="send"/>{t("Responder")}</button></div>}
  </section>
}

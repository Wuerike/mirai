import { t } from '../settings/text'
import { useId, useState, type KeyboardEvent } from 'react'
import { command, isRecord, type Data, type Event, type Target } from '@mirai/contracts'
import { Icon } from '../Icon'
import { toolLabel, toolName } from './labels'
import { errorText } from '../ui/useAction'

interface Question { question: string; header?: string; options: { label: string; description?: string }[]; multiSelect: boolean; required: boolean }

const stateLabels: Record<string, string> = { get allowed(){return t('allowed')}, get allowedSession(){return t('allowedInThisSession')}, get denied(){return t('denied')}, get expired(){return t('expired')}, get answered(){return t('answered')} }

/** What the call touches: the command, the path, the address or the plan; otherwise its input. */
function detail(tool: string, input: Data) {
  if (typeof input.destination==='string' && typeof input.text==='string') return `${input.destination}\n${input.text}`
  if (typeof input.terminal==='string' && typeof input.input==='string') return `${input.terminal}\n${input.input}`
  for (const key of ['command', 'plan', 'file_path', 'filePath', 'filepath', 'notebook_path', 'path', 'url', 'pattern', 'query'])
    if (typeof input[key] === 'string' && input[key]) return String(input[key])
  return Object.keys(input).length ? JSON.stringify(input, null, 2) : tool
}

function questionsOf(payload: Data): Question[] {
  return (Array.isArray(payload.questions) ? payload.questions.filter(isRecord) : []).map(q => ({ question: String(q.question ?? ''),
    header: typeof q.header === 'string' ? q.header : undefined, multiSelect: q.multiSelect === true, required: q.required !== false,
    options: (Array.isArray(q.options) ? q.options.filter(isRecord) : []).map(o => ({ label: String(o.label ?? ''),
      description: typeof o.description === 'string' ? o.description : undefined })) }))
}

const receiptIcons = { allowed: 'check', allowedSession: 'check', answered: 'check', denied: 'x', expired: 'stop' } as const

/** What a settled card says in one line: "Permitido · Bash git status", "Negado · <motivo>", "Respondido · Verde". */
function receipt(p: Data, cwd: string) {
  const state = String(p.state), tool = String(p.tool), input = isRecord(p.input) ? p.input : {}
  if (p.kind === 'question') {
    const answers = isRecord(p.answers) ? Object.values(p.answers).map(String).join(', ') : ''
    return state === 'answered' && answers ? answers : t('question')
  }
  const subject = tool === 'ExitPlanMode' ? t('exitPlanModeAction')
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
  const scopeId=useId()
  const plan = tool === 'ExitPlanMode', pending = state === 'pending'
  const terminal=payload.access==='terminal'
  const name = terminal ? 'Terminal' : tool.startsWith('mcp__') ? tool.slice(5).replace('__', ' / ') : toolName(tool)
  const writing=tool==='mirai_file'&&input.operation==='write'&&typeof input.content==='string'
  const destination=[input.project,input.relativePath??input.path].filter(Boolean).join(' / ')
  const sessionGrant = !plan && payload.grantable === true
  const decide = (decision: string, message?: string) => void send('chat.respond', { decision, ...(message ? { message } : {}) })
  const buttons = pending || state === 'expired'
  return <section className={`request-card approval ${state}`} aria-label={plan ? t('requestToExitPlanMode') : t('requestToUseTool', name)}>
    <header className="request-header">{plan ? t('plan') : t('approval')}</header>
    <p className="request-title">{plan ? t('claudeExitPlanModePrompt') : <strong>{name}</strong>}</p>
    {writing?<div className="write-preview">
      <strong>{t(input.exists===true?'replaceTextFile':input.exists===false?'createTextFile':'writeTextFile',destination)}</strong>
      <details><summary>{t('previewFileContents')}</summary>
        <code>{String(input.path)}</code>
        <pre className="request-detail">{input.content===''?t('emptyWrite'):String(input.content)}</pre>
      </details>
    </div>:<pre className="request-detail">{detail(tool, input)}</pre>}
    {pending && sessionGrant && <p className="request-scope" id={scopeId}>
      {t('approvalOnceScope')} {terminal ? t('approvalTerminalScope') : t('approvalToolScope',name)}
    </p>}
    {!pending && <p className={`request-state ${state}`}>{stateLabels[state] ?? state}{typeof payload.message === 'string' && ` · ${payload.message}`}</p>}
    {buttons && !readOnly && (denying && pending ? <form className="request-deny" onSubmit={e => { e.preventDefault(); decide('deny', reason.trim()) }}>
      <input aria-label={t('reasonForDenial')} placeholder={t('optionalDenialReason')} autoComplete="off" value={reason} onChange={e => setReason(e.target.value)}/>
      <button type="submit" className="danger" disabled={busy}>{t('deny')}</button>
      <button type="button" className="ghost-button" disabled={busy} onClick={() => setDenying(false)}>{t('cancel')}</button>
    </form> : <div className="request-actions">
      <button type="button" className="primary" disabled={!pending || busy} onClick={() => decide('allow')}>{t('allowOnce')}</button>
      {sessionGrant && <button type="button" className="ghost-button" aria-describedby={pending?scopeId:undefined}
        disabled={!pending || busy} onClick={() => decide('allowSession')}>{t('allowForThisSession')}</button>}
      <button type="button" className="ghost-button" disabled={!pending || busy} onClick={() => setDenying(true)}>{t('deny')}</button>
    </div>)}
  </section>
}

function QuestionCard({ payload, state, readOnly, busy, send }: CardProps) {
  const questions = questionsOf(payload)
  const answers = isRecord(payload.answers) ? payload.answers : {}
  const [picked, setPicked] = useState<Record<string, string[]>>({}), [other, setOther] = useState<Record<string, string>>({})
  const pending = state === 'pending' && !readOnly
  /** A single choice gives way to a written answer; several choices take it along. */
  const answer = (q: Question) => {
    const typed = other[q.question]?.trim(), chosen = picked[q.question] ?? []
    return q.multiSelect ? [...chosen, ...typed ? [typed] : []] : typed ? [typed] : chosen.slice(0, 1)
  }
  const complete = questions.every(q => !q.required || answer(q).length)
  const submit=(answers:Record<string,string[]>)=>void send('chat.respond',{answers})
  const collect = () => Object.fromEntries(questions.map(q => [q.question, answer(q)] as const).filter(([,values]) => values.length))
  function pick(q: Question, label: string) {
    // One question with one choice is answered by the click.
    if (questions.length === 1 && q.required && !q.multiSelect) return submit({ [q.question]: [label] })
    setPicked(current => {
      const chosen = current[q.question] ?? []
      const selected=q.multiSelect?chosen.includes(label)?chosen.filter(l=>l!==label):[...chosen,label]:
        !q.required&&chosen.includes(label)?[]:[label]
      return { ...current, [q.question]: selected }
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
  return <section className={`request-card question ${state}`} aria-label={t('claudeQuestion')} onKeyDown={digit}>
    {questions.map(q => <div key={q.question} className="request-question">
      <header className="request-header">{q.header ?? t('question')}</header>
      <p className="request-text">{q.required?q.question:t('optionalQuestion',q.question)}</p>
      {!pending ? <p className={`request-answer ${state}`}>{typeof answers[q.question] === 'string' ? String(answers[q.question]) : stateLabels[state] ?? state}</p> : <>
        {!!q.options.length && <fieldset className="request-options" aria-label={q.question}>
          {q.options.map((o, i) => <button key={o.label} type="button" disabled={busy}
            aria-pressed={(picked[q.question] ?? []).includes(o.label)} className="request-option" onClick={() => pick(q, o.label)}>
            {numbered && i < 9 && <kbd className="request-number" title={t('answerShortcutKey', i + 1)}>{i + 1}</kbd>}<span><strong>{o.label}</strong>{o.description && <small>{o.description}</small>}</span>
          </button>)}
        </fieldset>}
        <textarea className="request-other" rows={q.options.length ? 1 : 3} aria-label={q.options.length ? t('otherAnswer') : t('answerNoun')} placeholder={q.options.length ? t('otherAnswerPlaceholder') : t('writeYourAnswer')}
          value={other[q.question] ?? ''} onChange={e => setOther(current => ({ ...current, [q.question]: e.target.value }))}/>
      </>}
    </div>)}
    {pending && (questions.length > 1 || questions.some(q => !q.required || q.multiSelect || !q.options.length) || Object.values(other).some(v => v.trim())) &&
      <div className="request-actions"><button type="button" className="primary" disabled={busy || !complete} onClick={() => submit(collect())}>
        <Icon name="send"/>{t('submitAnswer')}</button></div>}
  </section>
}

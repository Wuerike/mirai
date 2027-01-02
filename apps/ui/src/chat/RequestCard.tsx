import { Textarea, Input, Button } from '../ui'
import { t } from '../settings/text'
import { useId, useState, type KeyboardEvent } from 'react'
import { isRecord, type Data, type Event } from '@mirai/contracts'
import { Icon } from '../Icon'
import { toolLabel, toolName } from './labels'
import {questionsOf,collectAnswers,typeAnswer,pickAnswer,emptyAnswers,type QuestionDraft,type Question} from './questionDraft'

const stateLabels: Record<string, string> = { get allowed(){return t('allowed')}, get allowedSession(){return t('allowedInThisSession')}, get denied(){return t('denied')}, get expired(){return t('expired')}, get answered(){return t('answered')} }

/** What the call touches: the command, the path, the address or the plan; otherwise its input. */
function detail(tool: string, input: Data) {
  if (typeof input.destination==='string' && typeof input.text==='string') return `${input.destination}\n${input.text}`
  if (typeof input.terminal==='string' && typeof input.input==='string') return `${input.terminal}\n${input.input}`
  for (const key of ['command', 'plan', 'file_path', 'filePath', 'filepath', 'notebook_path', 'path', 'url', 'pattern', 'query'])
    if (typeof input[key] === 'string' && input[key]) return String(input[key])
  return Object.keys(input).length ? JSON.stringify(input, null, 2) : tool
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
export function RequestCard({ event,readOnly,locked,respond,denying,reason,draft,edit }: {
  event: Event;readOnly?:boolean;locked?:boolean;respond:(payload:Data)=>Promise<void>;denying?:boolean;reason?:string
  draft?:QuestionDraft;edit:(draft:QuestionDraft)=>void
}) {
  const props={payload:event.payload,state:String(event.payload.state),readOnly:!!readOnly,busy:!!locked,send:respond}
  return event.payload.kind==='question'?<QuestionCard {...props} draft={draft??emptyAnswers()} edit={edit}/>:
    <ApprovalCard {...props} initialDeny={denying} initialReason={reason}/>
}

interface CardProps { payload: Data; state: string; readOnly: boolean; busy: boolean; send: (payload: Data) => Promise<void> }

function ApprovalCard({ payload, state, readOnly, busy, send,initialDeny,initialReason }: CardProps&{
  initialDeny?:boolean;initialReason?:string
}) {
  const [denying, setDenying] = useState(!!initialDeny), [reason, setReason] = useState(initialReason??'')
  const tool = String(payload.tool), input = isRecord(payload.input) ? payload.input : {}
  const scopeId=useId()
  const plan = tool === 'ExitPlanMode', pending = state === 'pending'
  const terminal=payload.access==='terminal'
  const name = terminal ? 'Terminal' : tool.startsWith('mcp__') ? tool.slice(5).replace('__', ' / ') : toolName(tool)
  const writing=tool==='mirai_file'&&input.operation==='write'&&typeof input.content==='string'
  const destination=[input.project,input.relativePath??input.path].filter(Boolean).join(' / ')
  const sessionGrant = !plan && payload.grantable === true
  const decide = (decision: string, message?: string) => void send({ decision, ...(message ? { message } : {}) })
  const buttons = pending || state === 'expired'
  return <section className={`request-card approval ${state}`} aria-label={plan ? t('requestToExitPlanMode') : t('requestToUseTool', name)}>
    <header className="request-header"><span data-recovery-protect="">{plan ? t('plan') : t('approval')}</span></header>
    <p className="request-title">{plan ? t('claudeExitPlanModePrompt') : <strong data-recovery-protect="">{name}</strong>}</p>
    {writing?<div className="write-preview">
      <strong>{t(input.exists===true?'replaceTextFile':input.exists===false?'createTextFile':'writeTextFile',destination)}</strong>
      <details><summary>{t('previewFileContents')}</summary>
        <code>{String(input.path)}</code>
        <pre className="request-detail">{input.content===''?t('emptyWrite'):String(input.content)}</pre>
      </details>
    </div>:<pre className="request-detail"><span data-recovery-protect="">{detail(tool, input)}</span></pre>}
    {pending && sessionGrant && <p className="request-scope" id={scopeId}>
      {t('approvalOnceScope')} {terminal ? t('approvalTerminalScope') : t('approvalToolScope',name)}
    </p>}
    {!pending && <p className={`request-state ${state}`}>{stateLabels[state] ?? state}{typeof payload.message === 'string' && ` · ${payload.message}`}</p>}
    {buttons && !readOnly && (denying && pending ? <form className="request-deny" onSubmit={e => { e.preventDefault(); if(!busy)decide('deny', reason.trim()) }}>
      <Input readOnly={busy} aria-label={t('reasonForDenial')} placeholder={t('optionalDenialReason')} autoComplete="off" value={reason} onChange={e => setReason(e.target.value)}/>
      <Button variant="danger" type="submit" disabled={busy}>{t('deny')}</Button>
      <Button variant="ghost" disabled={busy} onClick={() => setDenying(false)}>{t('cancel')}</Button>
    </form> : <div className="request-actions">
      <Button data-decision="allow" variant="primary" disabled={!pending || busy} onClick={() => decide('allow')}>{t('allowOnce')}</Button>
      {sessionGrant && <Button data-decision="allowSession" variant="ghost" aria-describedby={pending?scopeId:undefined} disabled={!pending || busy} onClick={() => decide('allowSession')}>{t('allowForThisSession')}</Button>}
      <Button variant="ghost" disabled={!pending || busy} onClick={() => setDenying(true)}>{t('deny')}</Button>
    </div>)}
  </section>
}

function QuestionCard({ payload, state, readOnly, busy, send,draft,edit }: CardProps&{draft:QuestionDraft;edit:(draft:QuestionDraft)=>void}) {
  const questions = questionsOf(payload)
  const answers = isRecord(payload.answers) ? payload.answers : {}
  const pending = state === 'pending' && !readOnly
  const values=collectAnswers(draft,questions)
  const missing=questions.find(q=>q.required&&!Object.hasOwn(values,q.question))
  const immediate=questions.length===1&&questions[0].required&&!questions[0].multiSelect&&!draft.reviewed
  function pick(q: Question, label: string) {
    if(!pending||busy)return
    const next=pickAnswer(draft,q,label)
    edit(next)
    if(immediate)void send({answers:collectAnswers(next,questions)})
  }
  const numbered = questions.length === 1
  /** With one question, digits 1–9 pick its options while the focus is on the card, outside the text field. */
  function digit(event: KeyboardEvent<HTMLElement>) {
    if (!pending || busy || !numbered || event.repeat || event.nativeEvent.isComposing || event.ctrlKey || event.metaKey || event.altKey || (event.target as HTMLElement).matches('input, textarea')) return
    const q = questions[0], option = q.options[Number(event.key) - 1]
    if (!/^[1-9]$/.test(event.key) || !option) return
    event.preventDefault(); pick(q, option.label)
  }
  return <section className={`request-card question ${state}`} aria-label={t('claudeQuestion')} onKeyDown={digit}>
    {!questions.length&&<p className="question-required" role="alert">{t('questionInvalid')}</p>}
    {questions.map(q => <div key={q.question} className="request-question">
      <header className="request-header">{q.header ?? t('question')}</header>
      <p className="request-text">{q.required?q.question:t('optionalQuestion',q.question)}</p>
      {!pending ? <p className={`request-answer ${state}`}>{Object.hasOwn(answers,q.question)&&typeof answers[q.question] === 'string' ? String(answers[q.question]) : stateLabels[state] ?? state}</p> : <>
        {!!q.options.length && <fieldset className="request-options" aria-label={q.question}>
          {q.options.map((o, i) => <Button key={o.label} disabled={busy}
            aria-pressed={(draft.chosen.get(q.question)??[]).includes(o.label)} variant="option" onClick={() => pick(q, o.label)}>
            {numbered && i < 9 && <kbd className="request-number" title={t('answerShortcutKey', i + 1)}>{i + 1}</kbd>}<span><strong>{o.label}</strong>{o.description && <small>{o.description}</small>}</span>
          </Button>)}
        </fieldset>}
        <Textarea variant="compact" data-request-other rows={q.options.length ? 1 : 3} aria-label={q.options.length ? t('otherAnswer') : t('answerNoun')} placeholder={q.options.length ? t('otherAnswerPlaceholder') : t('writeYourAnswer')}
          readOnly={busy} data-written={!!draft.typed.get(q.question)?.trim()} aria-required={q.required&&!q.options.length}
          value={draft.typed.get(q.question)??''} onChange={e => edit(typeAnswer(draft,q,e.target.value))}/>
      </>}
    </div>)}
    {pending&&missing&&<p className="question-required" role="status">{t('questionRequired')}</p>}
    {pending&&questions.length>0&&(!immediate||!questions[0].options.length||!!draft.typed.get(questions[0].question)?.trim())&&
      <div className="request-actions"><Button variant="primary" disabled={busy||!!missing} onClick={()=>void send({answers:values})}>
        {t('submitAnswer')}</Button></div>}
  </section>
}

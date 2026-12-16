import { readResourceMention } from '@mirai/contracts'
import { locale } from '../settings/locale'
import { t } from '../settings/text'
import { useLayoutEffect, useRef, useState } from 'react'
import { formatMessage,isMessage,command,providerNames,sessionMessageSender, type Data, type Event, type Target } from '@mirai/contracts'
import { Icon } from '../Icon'
import { Markdown } from './Markdown'
import { MessageImages } from './Attachments'
import { fillComposer } from './composerTarget'
import { mentionName, mentionParts } from './mentions'
import type { MarkdownActions } from './TimelineView'
import type { HandoffReceipt } from './timeline'
import {HandoffSummaryReceipt} from './HandoffStatus'
import { ConfirmDialog } from '../ui/Dialog'
import { clock, iso } from '../ui/format'
import { errorText } from '../ui/useAction'

/** Above this height (24rem) a message folds behind "Mostrar mensagem inteira". */
const tall = 384

function RewindDialog({ turns, files, busy, close, confirm }: { turns: number; files: boolean; busy: boolean; close: () => void; confirm: (restore: boolean) => void }) {
  const [restore, setRestore] = useState(false)
  return <ConfirmDialog title={t('confirmRewindMessage')} confirm={t('goBackHere')} busy={busy} onClose={close} onConfirm={() => confirm(restore)}>
    <p>{t(turns===1?'rewindOneTurnHint':'rewindMultipleTurnsHint',turns)}</p>
    {files && <label><input type="checkbox" checked={restore} onChange={e => setRestore(e.target.checked)}/>{t('alsoRestoreFiles')}</label>}
    <p className="field-hint">{t('fileEditsNotRestoredHint')}</p>
  </ConfirmDialog>
}

function Transfer({receipt,text}:{receipt:HandoffReceipt;text:string}){
  const {state,source,destination}=receipt
  if(receipt.configured&&state==='delivered')return <HandoffSummaryReceipt text={text}/>
  const status=state==='delivered'?t('delivered'):state==='uncertain'?t('uncertainDelivery'):state==='sending'?t('deliverySending'):t('statusUnavailable')
  const direction=destination && (source ? `${providerNames[source]} → ${providerNames[destination]}` : t('handoffDestination',providerNames[destination]))
  return <details className="handoff-receipt" data-state={state}>
    <summary><strong>{t('contextHandoff')}</strong>{direction && <span>{direction}</span>}<span className="handoff-state" role="status">{status}</span></summary>
    <pre>{text}</pre>
  </details>
}

/**
 * The person's message: a bubble on the right; on hover its time, copy, "Voltar até aqui" and "Ramificar daqui"
 * (only on a message that opened a turn, never while a turn runs).
 */
export function UserMessage({ event, turnId, handoff, markdown, target, running, readOnly, onOpen }: {
  event: Event; turnId?: string; handoff?: HandoffReceipt; markdown: MarkdownActions; target: Target; running?: boolean; readOnly?: boolean; onOpen?: (target: Target) => void
}) {
  const text = String(event.payload.text ?? ''), at = Number(event.payload.at)
  const bubble = useRef<HTMLDivElement>(null)
  const [folded, setFolded] = useState<boolean>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [copied, setCopied] = useState(false)
  const [confirming, setConfirming] = useState<{ turns: number; files: boolean }>()
  useLayoutEffect(() => { if (folded === undefined && (bubble.current?.scrollHeight ?? 0) > tall) setFolded(true) }, [folded])
  if (event.payload.role === 'result') return <div className="user-message result"><div className="user-bubble">
    <strong>{t('resultFromTheAdditionalSession')}</strong><Markdown text={text} {...markdown}/></div></div>
  const received = event.payload.role === 'session'
  const sender = received ? sessionMessageSender(event.payload.sender) : undefined
  const actions = !received && !readOnly && !!onOpen && turnId !== undefined
  async function run<T>(action: () => Promise<T>) {
    setBusy(true); setError('')
    try { return await action() } catch (err) { setError(errorText(err)); return undefined } finally { setBusy(false) }
  }
  const call = (action: string, payload: Data) => window.mirai!.command(command(action, target, { turnId, ...payload }))
  async function rewind(restoreFiles: boolean) {
    if (await run(() => call('chat.rewind', { restoreFiles }))) { setConfirming(undefined); fillComposer(target, text) }
  }
  async function fork() {
    const result = await run(() => call('chat.fork', {}))
    if (result?.target) onOpen?.(result.target as Target)
  }
  const disabled = busy || running
  return <div className="user-message" data-received={received || undefined} data-pending={event.payload.pending === true || undefined}>
    {handoff ? <Transfer receipt={handoff} text={text}/> : <div className={`user-bubble${folded ? ' folded' : ''}`} ref={bubble}><MessageImages attachments={event.payload.attachments} target={target}/>
      {received && <strong>{sender ? t('sessionMessageFrom', sender.title) : t('sessionMessageUnknownSender')}</strong>}
      {mentionParts(text, mention => !!readResourceMention(mention) || mention.includes('/')).map((part, index) => part.mention
        // biome-ignore lint/suspicious/noArrayIndexKey: the parts are the message's own order.
        ? <span key={index} className="mention" data-resource={readResourceMention(part.text)?.kind} title={part.text}>{mentionName(part.text)}</span> : part.text)}</div>}
    {event.payload.pending === true && <small role="status">{t('sendingMessage')}</small>}
    {typeof event.payload.failed === 'string' && <small role="alert">{t('sendFailedPrefix')} {isMessage(event.payload.issue) ? formatMessage(event.payload.issue,locale()) : event.payload.failed}</small>}
    {folded && <button type="button" className="ghost-button user-unfold" onClick={() => setFolded(false)}>{t('showEntireMessage')}</button>}
    <div className="user-actions">
      {Number.isFinite(at) && <time dateTime={iso(at)}>{clock(at)}</time>}
      <button type="button" className="ghost-button" aria-label={t('copyMessage')} title={copied ? t('copied') : t('copy')}
        onClick={() => void navigator.clipboard.writeText(text).then(() => setCopied(true))}><Icon name={copied ? 'check' : 'copy'}/></button>
      {actions && <>
        <button type="button" className="ghost-button" disabled={disabled} title={running ? t('waitForTheTurnToFinish') : undefined}
          onClick={() => void run(() => call('chat.rewind', { dryRun: true })).then(r => r && setConfirming({ turns: Number(r.turns), files: r.files === true }))}>
          <Icon name="rewind"/>{t('goBackHere')}</button>
        <button type="button" className="ghost-button" disabled={disabled} title={running ? t('waitForTheTurnToFinish') : undefined}
          onClick={() => void fork()}><Icon name="branchFrom"/>{t('branchFromHere')}</button>
      </>}
    </div>
    {error && <p className="user-error" role="alert">{error}</p>}
    {confirming && <RewindDialog {...confirming} busy={busy} close={() => setConfirming(undefined)} confirm={restore => void rewind(restore)}/>}
  </div>
}

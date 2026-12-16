import { readResourceMention } from '@mirai/contracts'
import { locale } from '../settings/locale'
import { t } from '../settings/text'
import { useLayoutEffect, useRef, useState } from 'react'
import { formatMessage,isMessage,providerNames,sessionMessageSender, type Event, type Target } from '@mirai/contracts'
import { Icon } from '../Icon'
import { Markdown } from './Markdown'
import { MessageImages } from './Attachments'
import { mentionName, mentionParts } from './mentions'
import type { MarkdownActions } from './TimelineView'
import type { HandoffReceipt } from './timeline'
import { clock, iso } from '../ui/format'

/** Above this height (24rem) a message folds behind "Mostrar mensagem inteira". */
const tall = 384

function Transfer({receipt,text}:{receipt:HandoffReceipt;text:string}){
  const {state,source,destination}=receipt
  const status=state==='delivered'?t('delivered'):state==='uncertain'?t('uncertainDelivery'):state==='sending'?t('deliverySending'):t('statusUnavailable')
  const direction=destination && (source ? `${providerNames[source]} → ${providerNames[destination]}` : t('handoffDestination',providerNames[destination]))
  return <details className="handoff-receipt" data-state={state}>
    <summary><strong>{t('contextHandoff')}</strong>{direction && <span>{direction}</span>}<span className="handoff-state" role="status">{status}</span></summary>
    <pre>{text}</pre>
  </details>
}

export function UserMessage({ event, handoff, markdown, target }: {
  event: Event; handoff?: HandoffReceipt; markdown: MarkdownActions; target: Target
}) {
  const text = String(event.payload.text ?? ''), at = Number(event.payload.at)
  const bubble = useRef<HTMLDivElement>(null)
  const [folded, setFolded] = useState<boolean>()
  const [copied, setCopied] = useState(false)
  useLayoutEffect(() => { if (folded === undefined && (bubble.current?.scrollHeight ?? 0) > tall) setFolded(true) }, [folded])
  if (event.payload.role === 'result') return <div className="user-message result"><div className="user-bubble">
    <strong>{t('resultFromTheAdditionalSession')}</strong><Markdown text={text} {...markdown}/></div></div>
  const received = event.payload.role === 'session'
  const sender = received ? sessionMessageSender(event.payload.sender) : undefined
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
    </div>
  </div>
}

import { readResourceMention, resourceMentionSyntax } from '@mirai/contracts'
import { locale } from '../settings/locale'
import { t } from '../settings/text'
import { useContext, useLayoutEffect, useRef, useState } from 'react'
import { formatMessage,isMessage,providerNames,sessionMessageSender, type Event, type Target } from '@mirai/contracts'
import { Icon } from '../Icon'
import { MessageImages } from './Attachments'
import { mentionName, mentionParts } from './mentions'
import type { HandoffReceipt } from './timeline'
import { HandoffSummaryReceipt } from './HandoffStatus'
import { clock, iso } from '../ui/format'
import { decodeSkillMentions, skillParts } from './skillDraft'
import { MentionDirectoryContext } from './mentionDirectory'

/** Above this height (24rem) a message folds behind "Mostrar mensagem inteira". */
const tall = 384

function Transfer({receipt,text}:{receipt:HandoffReceipt;text:string}){
  const {state,source,destination}=receipt
  if(receipt.configured&&state==='delivered')return <HandoffSummaryReceipt receipt={receipt} text={text}/>
  const status=state==='delivered'?t('delivered'):state==='uncertain'?t('uncertainDelivery'):state==='sending'?t('deliverySending'):t('statusUnavailable')
  const direction=destination && (source ? `${providerNames[source]} → ${providerNames[destination]}` : t('handoffDestination',providerNames[destination]))
  return <details className="handoff-receipt" data-state={state}>
    <summary><strong>{t('contextHandoff')}</strong>{direction && <span>{direction}</span>}<span className="handoff-state" role="status">{status}</span></summary>
    <pre>{text}</pre>
  </details>
}

export function UserMessage({ event, handoff, target }: {
  event: Event; handoff?: HandoffReceipt; target: Target
}) {
  const directory=useContext(MentionDirectoryContext)
  const {text,mentions:skills} = decodeSkillMentions(String(event.payload.text ?? '')), at = Number(event.payload.at)
  const bubble = useRef<HTMLDivElement>(null)
  const [folded, setFolded] = useState<boolean>()
  const [copied, setCopied] = useState(false)
  useLayoutEffect(() => { if (folded === undefined && (bubble.current?.scrollHeight ?? 0) > tall) setFolded(true) }, [folded])
  const received = event.payload.role === 'session'
  const sender = received ? sessionMessageSender(event.payload.sender) : undefined
  let offset=0
  return <div className="user-message" data-received={received || undefined} data-pending={event.payload.pending === true || undefined}>
    {handoff ? <Transfer receipt={handoff} text={text}/> : <div className={`user-bubble${folded ? ' folded' : ''}`} ref={bubble}><MessageImages attachments={event.payload.attachments} target={target}/>
      {received && <strong>{sender ? t('sessionMessageFrom', sender.title) : t('sessionMessageUnknownSender')}</strong>}
      {mentionParts(text, mention => !!readResourceMention(mention) || (!resourceMentionSyntax(mention) && mention.includes('/'))).map(part => {
        const start=offset
        offset+=part.text.length
        if(part.mention){
          const resource=readResourceMention(part.text)
          if(resource){
            const destination=directory(resource.kind,resource.id)
            return <button type="button" key={start} className="mention resource-mention" data-resource={resource.kind}
              disabled={!destination?.open} onClick={destination?.open}>{'@'+(destination?.name??resource.label)}</button>
          }
          return <span key={start} className="mention" title={part.text}>{mentionName(part.text)}</span>
        }
        return skillParts(part.text,skills,start).map(piece=>piece.path?<span key={piece.start} className="mention" data-resource="skill" title={piece.path}>{piece.text}</span>:piece.text)
      })}</div>}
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

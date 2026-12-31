import {MenuIssue} from './MenuIssue'
import {ComposerIssue} from './ComposerIssue'
import {messageEntry,reviewMessage} from './pending'
import { Button, IconButton, Recovery, Notice } from '../ui'
import { readResourceMention, resourceMentionSyntax } from '@mirai/contracts'
import {Details} from '../tabs/TabRecoveryNotice'
import type {ActionReport} from '../tabs/tabRecovery'
import {timelineCause,timelineReport} from './timelineRecovery'
import { t } from '../settings/text'
import { useContext, useLayoutEffect, useRef, useState } from 'react'
import { providerNames,sessionMessageSender, type Event, type Target } from '@mirai/contracts'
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

export function UserMessage({ event, handoff, target, review }: {
  review?:()=>void
  event: Event; handoff?: HandoffReceipt; target: Target
}) {
  const outgoing=messageEntry(event)
  const directory=useContext(MentionDirectoryContext)
  const [selected,setSelected]=useState<NonNullable<ReturnType<typeof readResourceMention>>>()
  const lookup=selected&&directory(selected.kind,selected.id,selected.label)?.failure
  const mention=useRef<HTMLButtonElement>(null)
  useLayoutEffect(()=>{
    if(selected&&!lookup){
      setSelected(undefined)
      if(document.activeElement===document.body)mention.current?.focus({preventScroll:true})
    }
  },[selected,lookup])
  const {text,mentions:skills} = decodeSkillMentions(String(event.payload.text ?? '')), at = Number(event.payload.at)
  const bubble = useRef<HTMLDivElement>(null)
  const [folded, setFolded] = useState<boolean>()
  const [copied, setCopied] = useState(false)
  const [copyIssue,setCopyIssue]=useState<ActionReport>()
  const [details,show]=useState<ActionReport>()
  const [busy,setBusy]=useState(false)
  const trigger=useRef<HTMLDivElement>(null)
  async function copy(){
    if(busy)return
    setBusy(true)
    setCopied(false)
    try{
      await navigator.clipboard.writeText(text)
      if(copyIssue&&document.activeElement?.closest('.message-copy-issue'))trigger.current?.querySelector('button')?.focus()
      setCopyIssue(undefined)
      setCopied(true)
    }catch{
      setCopyIssue(timelineReport('clipboard.writeText','clipboardUnavailable',copyIssue))
    }finally{setBusy(false)}
  }
  useLayoutEffect(() => { if (folded === undefined && (bubble.current?.scrollHeight ?? 0) > tall) setFolded(true) }, [folded])
  const received = event.payload.role === 'session'
  const sender = received ? sessionMessageSender(event.payload.sender) : undefined
  let offset=0
  return <div className="user-message" data-received={received || undefined} data-pending={event.payload.pending === true || undefined}>
    {handoff ? <Transfer receipt={handoff} text={text}/> : <div className={`user-bubble${folded ? ' folded' : ''}`} ref={bubble}><MessageImages attachments={event.payload.attachments} target={target}/>
      {received && <strong>{sender ? t('sessionMessageFrom', sender.title) : t('sessionMessageUnknownSender')}</strong>}
      {event.sequence<0&&!text&&t(event.payload.restored?'composerPrevious':'composerOnlyImages')}
      {mentionParts(text, mention => !!readResourceMention(mention) || (!resourceMentionSyntax(mention) && mention.includes('/'))).map(part => {
        const start=offset
        offset+=part.text.length
        if(part.mention){
          const resource=readResourceMention(part.text)
          if(resource){
            const destination=directory(resource.kind,resource.id,resource.label)
            return <button type="button" key={start} className="mention resource-mention" data-resource={resource.kind}
              data-stale={destination?.failure?true:undefined} disabled={!destination?.open&&!destination?.failure}
              onClick={e=>{if(destination?.failure){mention.current=e.currentTarget;setSelected(resource)}else destination?.open?.()}}>{'@'+(destination?.name??resource.label)}</button>
          }
          return <span key={start} className="mention" title={part.text}>{mentionName(part.text)}</span>
        }
        return skillParts(part.text,skills,start).map(piece=>piece.path?<span key={piece.start} className="mention" data-resource="skill" title={piece.path}>{piece.text}</span>:piece.text)
      })}</div>}
    {lookup&&<Recovery><div className="mention-directory-issue"><MenuIssue operation={lookup.operation} cause={lookup.cause} partial={false} recover={lookup.retry}/></div></Recovery>}
    {event.payload.pending === true && <small role="status">{t('sendingMessage')}</small>}
    {outgoing?.issue?<ComposerIssue issue={outgoing.issue} busy={outgoing.busy} recover={()=>reviewMessage(event,review)}/>:
      (event.payload.failed===true||typeof event.payload.failed==='string')&&
      <div className="message-send-issue" data-density="compact" data-operation={received?'chat.messageDelivery':'chat.send'}>
        <p role="status">{t(received?'timelineDelivery':'timelineSendUnknown')}</p>
        <div className="actions">
          {review&&<Button size="sm" data-message-review="" onClick={review}>{t('timelineReview')}</Button>}
          <Button variant="ghost" size="sm" onClick={()=>show(timelineReport(received?'chat.messageDelivery':'chat.send',timelineCause(event.payload.issue)))}>{t('tabDetails')}</Button>
        </div>
      </div>}
    {folded && <Button size="xs" variant="ghost" data-unfold onClick={() => setFolded(false)}>{t('showEntireMessage')}</Button>}
    <div ref={trigger} className="user-actions" data-density="compact">
      {Number.isFinite(at)&&Math.abs(at)<=8.64e15 && <time dateTime={iso(at)}>{clock(at)}</time>}
      <IconButton icon={copied ? 'check' : 'copy'} label={t('copyMessage')} title={copied ? t('copied') : t('copy')} aria-disabled={busy} onClick={()=>void copy()}/>
    </div>
    {copied&&<span className="sr-only" role="status">{t('copied')}</span>}
    {copyIssue&&<Recovery><div className="message-copy-issue" data-operation={copyIssue.operation} data-density="compact">
      <Notice tone="warn" actions={<>
        <Button size="sm" aria-disabled={busy} onClick={()=>void copy()}>{t('tryAgain')}</Button>
        <Button variant="ghost" size="sm" onClick={()=>show(copyIssue)}>{t('tabDetails')}</Button>
        <Button size="sm" variant="ghost" disabled={busy} onClick={()=>{setCopyIssue(undefined);trigger.current?.querySelector('button')?.focus()}}>{t('close')}</Button>
      </>}>
        <p role="status">{t('timelineCopyFailed')}</p>
      </Notice>
    </div></Recovery>}
    {details&&<Details issue={details} close={()=>show(undefined)}/>}
  </div>
}

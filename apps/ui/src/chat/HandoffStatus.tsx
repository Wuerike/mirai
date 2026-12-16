import {isEffortLevel,isProviderName,providerNames,type ChatConfiguration,type Event,type HandoffMode} from '@mirai/contracts'
import {Icon} from '../Icon'
import {t} from '../settings/text'

export type HandoffAttempt={
  id:string;state:'pending'|'rejected'|'resume_failed'|'uncertain'|'delivered';source?:keyof typeof providerNames
  configuration?:ChatConfiguration;mode?:HandoffMode;text?:string;reason?:unknown;phase?:unknown
}
export type HandoffRecovery={attempt:HandoffAttempt;action:'check'|'retrySummary'|'summary'|'history'|'catalog'|'newConversation'}

export function latestHandoff(events:Event[]):HandoffAttempt|undefined{
  const event=events.findLast(item=>item.kind.startsWith('handoff.'))
  if(!event)return
  const state=event.kind==='handoff.resumeFailed'?'resume_failed':event.kind.slice('handoff.'.length)
  const {id,source,destination,model,effort,mode,text,reason,phase}=event.payload
  if(typeof id!=='string'||!(state==='pending'||state==='rejected'||state==='resume_failed'||state==='uncertain'||state==='delivered'))return
  return {id,state,source:isProviderName(source)?source:undefined,
    configuration:isProviderName(destination)&&typeof model==='string'?{provider:destination,model,effort:isEffortLevel(effort)?effort:undefined}:undefined,
    mode:mode==='summary'||mode==='history'?mode:undefined,text:typeof text==='string'?text:undefined,reason,phase}
}

export function HandoffSummaryReceipt({text}:{text:string}){
  return <div className="picker-handoff-status" data-state="delivered">
    <p><Icon name="check"/>{t('pickerSummarySent')}</p>
    <blockquote>{text}</blockquote>
  </div>
}

export function HandoffStatus({attempt,disabled,busy,error,onRecover}:{attempt?:HandoffAttempt;disabled?:boolean;busy?:boolean;error?:string;onRecover:(action:HandoffRecovery)=>void}){
  if(!attempt)return null
  const {state,source,mode,phase,reason,text,configuration}=attempt
  if(state==='delivered'&&mode!=='history'||!configuration&&state!=='uncertain')return null
  const sourceName=providerNames[source??'claude']
  const summaryFailed=state==='rejected'&&phase==='summary'
  const rejected=state==='rejected'||state==='resume_failed'
  const label=state==='pending'?(mode==='summary'?'pickerTransferringSummary':'pickerTransferringHistory'):
    state==='uncertain'?'destinationDeliveryUnconfirmed':state==='delivered'?'pickerHistorySent':
    state==='resume_failed'?'pickerResumeError':
    summaryFailed?(reason==='quota'?'pickerSummaryQuota':'pickerSummaryError'):
    phase==='delivery'?(reason==='context'&&mode==='history'?'pickerHistoryContext':'pickerDestinationError'):'pickerPreparationError'
  const action=(action:HandoffRecovery['action'],label:string)=>
    <button type="button" disabled={disabled||busy} onClick={()=>onRecover({attempt,action})}>{label}</button>
  return <section className="picker-handoff-status" data-state={state} aria-live="polite">
    <p role={rejected?'alert':'status'}><Icon name={state==='delivered'?'check':state==='pending'?'refresh':'alert'}/>{t(label,sourceName)}</p>
    {(rejected||state==='uncertain')&&text&&label!=='pickerSummaryQuota'&&label!=='pickerHistoryContext'&&<p className="picker-handoff-detail">{text}</p>}
    {state==='uncertain'&&<div>{action('check',t('reviewDelivery'))}</div>}
    {state==='resume_failed'&&<div>{action('newConversation',t('reviewNewConversation'))}</div>}
    {state==='rejected'&&<div>{summaryFailed
      ?<>{action('history',t('pickerUseHistory'))}{action('retrySummary',t('pickerRetrySummary'))}</>
      :<>{mode==='history'&&action('summary',t('pickerUseSummary'))}{action('catalog',t('pickerAnotherModel'))}</>}</div>}
    {error&&<p role="alert">{error}</p>}
  </section>
}

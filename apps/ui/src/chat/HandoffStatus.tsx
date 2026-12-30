import { Button } from '../ui'
import {useState} from 'react'
import {Details} from '../tabs/TabRecoveryNotice'
import {isEffortLevel,isProviderName,providerNames,type ChatConfiguration,type Event,type HandoffMode} from '@mirai/contracts'
import type {HandoffReceipt} from './timeline'
import {Icon} from '../Icon'
import {t} from '../settings/text'

export type HandoffAttempt={
  id:string;state:'pending'|'rejected'|'resume_failed'|'uncertain'|'delivered';source?:keyof typeof providerNames
  configuration?:ChatConfiguration;mode?:HandoffMode;reason?:unknown;phase?:unknown
}
export type HandoffRecovery={attempt:HandoffAttempt;action:'check'|'retrySummary'|'summary'|'history'|'catalog'|'newConversation'}

export function latestHandoff(events:Event[]):HandoffAttempt|undefined{
  const event=events.findLast(item=>item.kind.startsWith('handoff.'))
  if(!event)return
  const state=event.kind==='handoff.resumeFailed'?'resume_failed':event.kind.slice('handoff.'.length)
  const {id,source,destination,model,effort,mode,reason,phase}=event.payload
  if(typeof id!=='string'||!(state==='pending'||state==='rejected'||state==='resume_failed'||state==='uncertain'||state==='delivered'))return
  return {id,state,source:isProviderName(source)?source:undefined,
    configuration:isProviderName(destination)&&typeof model==='string'?{provider:destination,model,effort:isEffortLevel(effort)?effort:undefined}:undefined,
    mode:mode==='summary'||mode==='history'?mode:undefined,reason,phase}
}

export function HandoffSummaryReceipt({text,receipt}:{text?:string;receipt:HandoffReceipt}){
  const {source,destination,modelLabel,resume}=receipt
  const agent=destination&&[providerNames[destination],modelLabel].filter(Boolean).join(' · ')
  return <div className="picker-handoff-status" data-state="delivered">
    <p><Icon name="check"/>{agent?t(text===undefined?'sentHistoryTo':'sentSummaryTo',agent):t(text===undefined?'pickerHistorySent':'pickerSummarySent')}</p>
    <small>{[source&&t('fromAgent',providerNames[source]),resume!==undefined&&t(resume?'resumedThread':'freshThread')].filter(Boolean).join(' · ')}</small>
    {text!==undefined&&<blockquote>{text}</blockquote>}
  </div>
}

export function HandoffStatus({attempt,disabled,busy,error,onRecover}:{attempt?:HandoffAttempt;disabled?:boolean;busy?:boolean;error?:string;onRecover:(action:HandoffRecovery)=>void}){
  const [details,show]=useState(false)
  if(!attempt)return null
  const {state,source,mode,phase,reason,configuration}=attempt
  if(state==='delivered'||!configuration&&state!=='uncertain'&&state!=='pending')return null
  const sourceName=providerNames[source??'claude']
  const summaryFailed=state==='rejected'&&phase==='summary'
  const rejected=state==='rejected'||state==='resume_failed'
  const label=state==='pending'?(mode==='summary'?'pickerTransferringSummary':'pickerTransferringHistory'):
    state==='uncertain'?'destinationDeliveryUnconfirmed':
    state==='resume_failed'?'pickerResumeError':
    summaryFailed?(reason==='quota'?'pickerSummaryQuota':'pickerSummaryError'):
    phase==='delivery'?(reason==='context'&&mode==='history'?'pickerHistoryContext':'pickerDestinationError'):'pickerPreparationError'
  const action=(action:HandoffRecovery['action'],label:string)=>
    <Button data-handoff={action} disabled={disabled||busy} onClick={()=>onRecover({attempt,action})}>{label}</Button>
  return <section data-density="compact" className="picker-handoff-status" data-state={state} aria-live="polite">
    <p role={rejected?'alert':'status'}><Icon name={state==='pending'?'refresh':rejected?'errorOctagon':'alert'}/>{t(label,sourceName)}</p>
    {state==='pending'&&<div>{action('check',t('composerCheck'))}</div>}
    {state==='uncertain'&&<div>{action('check',t('reviewDelivery'))}</div>}
    {state==='resume_failed'&&<div>{action('newConversation',t('reviewNewConversation'))}</div>}
    {state==='rejected'&&<div>{summaryFailed
      ?<>{action('history',t('pickerUseHistory'))}{action('retrySummary',t('pickerRetrySummary'))}</>
      :<>{mode==='history'&&action('summary',t('pickerUseSummary'))}{action('catalog',t('pickerAnotherModel'))}</>}</div>}
    {state!=='pending'&&<div><Button variant="ghost" size="sm" onClick={()=>show(true)}>{t('tabDetails')}</Button></div>}
    {details&&<Details issue={{intent:'handoff',operation:'handoff.confirm',provider:configuration?.provider,
      outcome:rejected?'unchanged':'unknown',cause:summaryFailed&&reason==='quota'?'turnQuotaExhausted':
        reason==='context'?'turnContextExceeded':state==='uncertain'?'reviewThePendingHandoff':
        summaryFailed?'theSourceDidNotFinishTheSummary':state==='resume_failed'?'agentAcpResumeUnsupported':'unknown',
      attempts:[{operation:'handoff.confirm',result:'failed'}]}} close={()=>show(false)}/>}
    {error&&<p role="alert">{error}</p>}
  </section>
}

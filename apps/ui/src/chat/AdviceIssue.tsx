import {useState} from 'react'
import {t} from '../settings/text'
import {Details} from '../tabs/TabRecoveryNotice'
import type {ActionReport} from '../tabs/tabRecovery'
import {Recovery,Button,Notice} from '../ui'

function hint({operation,cause,outcome}:ActionReport){
  if(cause==='baseStale')return 'adviceReload'
  if(operation==='base.read')return 'adviceReadFailed'
  if(outcome==='changed')return 'baseObsolete'
  if(cause==='summaryTimedOut'||cause==='ETIMEDOUT')return 'adviceTimeout'
  if(outcome==='unknown')return 'adviceUncertain'
  if(cause==='invalidOperation'||cause==='agentInvalidReply'||cause==='invalidResponse')return 'adviceInvalid'
  if(cause==='providerUnavailable'||cause==='agentUnavailableDetail')return 'adviceProvider'
  if(['codexHistoryUnavailable','sessionUnavailable','agentNativeCommandUnavailable','toolUnavailableInThisBranch'].includes(cause))
    return 'adviceSession'
  return 'baseAgentError'
}

export function AdviceIssue({issue,recover,manual,stale}:{issue:ActionReport;recover:()=>void;manual:()=>void;stale?:number}){
  const [details,show]=useState(false)
  return <Recovery><div className="advice-issue" data-operation={issue.operation} data-outcome={issue.outcome} data-density="compact">
    <Notice tone="warn" actions={<>
      <Button size="sm" onClick={recover}>
        {t(issue.cause==='baseStale'?'adviceRefresh':issue.operation==='base.read'?'adviceReviewProposal':'adviceReviewQuestion')}
      </Button>
      <Button variant="ghost" size="sm" onClick={()=>show(true)}>{t('tabDetails')}</Button>
      <Button variant="ghost" size="sm" onClick={manual}>{t('adviceManual')}</Button>
    </>}>
      <p role="status" aria-atomic="true">{t(hint(issue))}{!!stale&&<> {t('adviceSkipped',stale)}</>}</p>
    </Notice>
    {details&&<Details issue={issue} close={()=>show(false)}/>}
  </div></Recovery>
}

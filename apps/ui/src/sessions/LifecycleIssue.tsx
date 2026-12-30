import {useState} from 'react'
import {Button,Notice} from '../ui'
import {Details} from '../tabs/TabRecoveryNotice'
import type {ActionReport} from '../tabs/tabRecovery'
import {t} from '../settings/text'
import type {Operation} from './lifecycleRecovery'

function guidance(operation:Operation,outcome:ActionReport['outcome'],cause:string){
  const end=operation==='session.end'
  if(outcome==='unknown')return end?'endSessionUnknown':'resumeSessionUnknown'
  if(cause==='activityArchived')return 'lifecycleArchived'
  if(outcome==='changed')return end?'endSessionChanged':'resumeSessionChanged'
  if(outcome==='unavailable'||cause==='activityUnavailable'||cause==='unknownActivity'||cause==='sessionUnavailable'||cause==='invalidConversationTarget')return 'lifecycleGone'
  if(cause==='agentSwitchInProgress')return 'lifecycleSwitch'
  if(cause==='EACCES'||cause==='ENOSPC')return end?'endSessionStorage':'resumeSessionStorage'
  return end?'endSessionRefused':'resumeSessionRefused'
}

function reason(code:string){
  switch(code){
    case 'turnInProgress':case 'activeTurnBlocker':return t('lifecycleTurn')
    case 'agentTaskRunning':return t('lifecycleTask')
    case 'queuedMessage':return t('queuedMessageBlocker')
    case 'pendingApproval':return t('approvalPending').toLocaleLowerCase()
    case 'pendingQuestion':return t('questionPending').toLocaleLowerCase()
    case 'pendingAssignmentNamed':case 'unconfirmedDelivery':return t('lifecycleAssignment')
    case 'agentSwitchInProgress':return t('lifecycleAgent')
    case 'theTerminalIsStillRunning':return t('lifecycleTerminal')
  }
}

export function LifecycleIssue({operation,outcome,cause,blockers=[],recover,busy=false,issue}:{
  operation:Operation;outcome:ActionReport['outcome'];cause:string;blockers?:string[];recover:()=>void;busy?:boolean;issue?:ActionReport
}){
  const [details,show]=useState(false)
  const reasons=blockers.map(reason).filter(Boolean)
  const end=operation==='session.end'
  const report:ActionReport=issue??{intent:'sessionLifecycle',operation,outcome,cause,attempts:[{operation,result:'failed'}]}
  return <div className={end?'session-end-issue':'session-resume-issue'} data-outcome={outcome}>
    <Notice tone="warn" actions={<>
      <Button size="sm" aria-disabled={busy} aria-busy={busy} onClick={()=>{if(!busy)recover()}}>
        {t(busy?'loading':outcome==='unknown'?'creationCheck':outcome==='unavailable'?'tabAccept':reasons.length?'resolvePendingItem':'lifecycleReview')}
      </Button>
      <Button variant="ghost" size="sm" onClick={()=>show(true)}>{t('tabDetails')}</Button>
    </>}>
      <p role="status" aria-atomic="true">{reasons.length?t('lifecycleBlocked',reasons.join(', ')):t(guidance(operation,outcome,cause))}</p>
    </Notice>
    {details&&<Details issue={report} close={()=>show(false)}/>}
  </div>
}

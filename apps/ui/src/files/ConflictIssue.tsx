import {useState} from 'react'
import {t} from '../settings/text'
import {Details} from '../tabs/TabRecoveryNotice'
import type {ActionReport} from '../tabs/tabRecovery'
import {Button,Notice,Recovery} from '../ui'

function hint({operation,cause,outcome}:ActionReport){
  if(outcome==='unknown')return 'conflictUncertain'
  if(cause==='treeDraftPending')return 'conflictSaveDraft'
  if(cause==='baseInProgress'||cause==='operationInProgress')return 'baseReviewPending'
  if(cause==='activityArchived')return 'changesArchived'
  if(cause==='EACCES')return operation==='base.read'?'conflictReadDenied':'changesDenied'
  if(cause==='ENOSPC')return 'nameStorageFull'
  if((operation==='base.preserve'||operation==='base.resume')&&(cause==='baseStale'||outcome==='changed'))return 'conflictRecoveryChanged'
  if(cause==='conflictDecisionOutOfDate'||cause==='baseStale'||outcome==='changed')return 'conflictChanged'
  if(cause==='invalidResponse')return 'conflictInvalid'
  if(operation==='base.pending')return 'conflictCheckFailed'
  if(operation==='base.read')return 'conflictReadFailed'
  return 'conflictReview'
}

export function ConflictIssue({issue,recover,busy=false,running=false,review}:{
  issue:ActionReport;recover:()=>void;busy?:boolean;running?:boolean;review?:()=>void
}){
  const [details,show]=useState(false)
  const {operation,outcome}=issue
  const action=operation==='base.resolve'?'conflictResolveFailed':operation==='base.abort'?'conflictAbortFailed':
    operation==='base.finish'?'conflictFinishFailed':operation==='base.preserve'?'conflictPreserveFailed':
    operation==='base.resume'?'conflictResumeFailed':undefined
  return <Recovery><div className="conflict-issue" data-operation={operation} data-outcome={outcome} data-density="compact">
    <Notice tone="warn" actions={<>
      <Button size="sm" aria-disabled={busy} aria-busy={busy} onClick={()=>{if(!busy)recover()}}>
        {t(busy?'loading':outcome==='unknown'?'creationCheck':action?'changesReview':'tryAgain')}
      </Button>
      <Button variant="ghost" size="sm" onClick={()=>show(true)}>{t('tabDetails')}</Button>
      {review&&<Button size="sm" variant="ghost" disabled={busy} onClick={review}>{t('changesReview')}</Button>}
    </>}>
      <p role="status" aria-atomic="true">{action&&t(action)+' '}{t(running?'baseRunning':hint(issue))}</p>
    </Notice>
    {details&&<Details issue={issue} close={()=>show(false)}/>}
  </div></Recovery>
}

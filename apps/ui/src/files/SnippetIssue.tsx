import {useState} from 'react'
import {t} from '../settings/text'
import {Details} from '../tabs/TabRecoveryNotice'
import type {ActionReport} from '../tabs/tabRecovery'
import {Button,Notice,Recovery} from '../ui'

function guidance({operation,cause,outcome}:ActionReport){
  if(operation==='clipboard.writeText')return 'snippetClipboardDenied'
  if(operation==='session.lifecycle'){
    if(cause==='noSessions')return 'snippetNoSession'
    if(cause==='activityArchived')return 'snippetArchived'
    return outcome==='changed'?'snippetSessionChanged':'snippetSessionUnavailable'
  }
  if(outcome==='unknown')return 'snippetUnverified'
  if(outcome==='changed')return 'snippetDraftChanged'
  if(operation==='composer.draft.read')return 'snippetReadBlocked'
  return cause==='ENOSPC'?'snippetStorageFull':'snippetWriteBlocked'
}

export function SnippetIssue({issue,recover,cancel,busy=false}:{
  issue:ActionReport;recover:()=>void;cancel:()=>void;busy?:boolean
}){
  const [details,show]=useState(false)
  const action=issue.outcome==='changed'?(issue.operation==='session.lifecycle'?'snippetChoose':'snippetReview'):
    issue.outcome==='unknown'?'creationCheck':'tryAgain'
  return <Recovery><div className="snippet-issue" data-operation={issue.operation} data-outcome={issue.outcome} data-density="compact">
    <Notice tone="warn" actions={<>
      <Button size="sm" aria-busy={busy} aria-disabled={busy} onClick={()=>{if(!busy)recover()}}>{t(busy?'loading':action)}</Button>
      <Button variant="ghost" size="sm" onClick={()=>show(true)}>{t('tabDetails')}</Button>
      <Button size="sm" variant="ghost" onClick={cancel}>{t('cancel')}</Button>
    </>}>
      <p role="status" aria-atomic="true">{t(guidance(issue))}</p>
    </Notice>
    {details&&<Details issue={issue} close={()=>show(false)}/>}
  </div></Recovery>
}

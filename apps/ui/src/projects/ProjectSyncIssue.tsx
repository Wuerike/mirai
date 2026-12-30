import {useState} from 'react'
import {t} from '../settings/text'
import {Details} from '../tabs/TabRecoveryNotice'
import type {ActionReport} from '../tabs/tabRecovery'
import {Button,Recovery,Notice} from '../ui'

function guidance({cause,outcome,operation}:ActionReport){
  if(outcome==='unknown'){
    if(cause==='operationInProgress')return 'projectSyncRunning'
    if(cause==='noReceipt')return 'projectSyncNoReceipt'
    return 'projectSyncUnknown'
  }
  if(outcome==='changed'){
    if(cause==='diverged')return 'projectPullDiverged'
    if(cause==='localChanges')return 'projectPullChanges'
    return 'projectSyncChanged'
  }
  return operation==='project.fetch'?'projectFetchFailed':'projectPullFailed'
}

export function ProjectSyncIssue({issue,retry,busy=false,dismiss}:{
  issue:ActionReport;retry:()=>void;busy?:boolean;dismiss?:()=>void
}){
  const [details,show]=useState(false)
  const label=issue.outcome==='changed'?'projectEditorChecked':issue.outcome==='unknown'?'projectSyncVerify':'tryAgain'
  return <Recovery><div className="project-sync-issue" data-operation={issue.operation} data-outcome={issue.outcome} data-cause={issue.cause}>
    <Notice tone="warn" actions={<>
      <Button size="sm" aria-busy={busy} aria-disabled={busy} onClick={()=>{if(!busy)retry()}}>{t(label)}</Button>
      <Button variant="ghost" size="sm" onClick={()=>show(true)}>{t('tabDetails')}</Button>
      {dismiss&&issue.outcome!=='changed'&&<Button size="sm" variant="ghost" disabled={busy} onClick={dismiss}>
        {t(issue.outcome==='unknown'?'projectEditorChecked':'dismiss')}
      </Button>}
    </>}>
      <p role="status" aria-atomic="true"><strong>{issue.operation==='project.fetch'?'Git fetch':'Git pull'} · </strong>{t(guidance(issue))}</p>
    </Notice>
    {details&&<Details issue={issue} close={()=>show(false)}/>}
  </div></Recovery>
}

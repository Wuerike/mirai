import {useState} from 'react'
import {t} from '../settings/text'
import {Details} from '../tabs/TabRecoveryNotice'
import type {ActionReport} from '../tabs/tabRecovery'
import {Button,Recovery,Notice} from '../ui'

function guidance({operation,cause,outcome}:ActionReport){
  if(operation==='project.editor'){
    if(outcome==='unknown')return 'projectEditorUnknown'
    if(cause==='vsCodeWasNotFoundInTheActivity')return 'projectEditorMissing'
    return 'projectEditorFailed'
  }
  if(operation==='project.save'){
    if(outcome==='unknown')return 'projectDefaultUnknown'
    if(cause==='unknownProject')return 'selectedProjectGone'
    if(outcome==='changed')return 'projectDefaultChanged'
    if(cause==='selectAnAvailableBranchInTheClone'||cause==='projectBranchUnavailable')return 'projectDefaultRefused'
    return 'projectDefaultFailed'
  }
  if(cause==='projectBranchUnavailable')return 'projectDefaultGone'
  if(outcome==='changed')return 'projectFactsPartial'
  if(cause==='EACCES')return 'selectedProjectDenied'
  if(cause==='unknownProject')return 'projectDetailRemoved'
  return 'projectDetailFailed'
}

export function ProjectDetailIssue({issue,retry,busy=false,dismiss}:{
  issue:ActionReport;retry:()=>void;busy?:boolean;dismiss?:()=>void
}){
  const [details,show]=useState(false)
  const label=issue.operation==='project.editor'&&issue.outcome==='unknown'?'projectEditorChecked':
    issue.operation==='project.save'&&issue.outcome==='unknown'?'projectDefaultVerify':
    issue.operation==='project.save'&&issue.outcome==='changed'?'projectDefaultKeep':
    guidance(issue)==='projectDefaultRefused'?'projectDefaultRead':'tryAgain'
  return <Recovery><div className="project-detail-issue" data-operation={issue.operation} data-outcome={issue.outcome} data-cause={issue.cause}>
    <Notice tone="warn" actions={<>
      <Button size="sm" aria-busy={busy} aria-disabled={busy} onClick={()=>{if(!busy)retry()}}>{t(label)}</Button>
      <Button variant="ghost" size="sm" onClick={()=>show(true)}>{t('tabDetails')}</Button>
      {dismiss&&issue.outcome==='unchanged'&&<Button size="sm" variant="ghost" disabled={busy} onClick={dismiss}>{t('dismiss')}</Button>}
    </>}>
      <p role="status" aria-atomic="true">{t(guidance(issue))}</p>
    </Notice>
    {details&&<Details issue={issue} close={()=>show(false)}/>}
  </div></Recovery>
}

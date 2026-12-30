import {useState} from 'react'
import {t} from '../settings/text'
import {Details} from '../tabs/TabRecoveryNotice'
import type {ActionReport} from '../tabs/tabRecovery'
import {Button,Notice,Recovery} from '../ui'
import type {BlockIntent} from './blockRecovery'

function hint({operation,outcome,cause}:ActionReport,mode?:BlockIntent){
  if(operation==='markdown.math')return 'blockMath'
  if(operation==='markdown.html')return 'blockHtml'
  if(operation==='markdown.diagram')return 'blockDiagram'
  if(operation==='clipboard.writeText')return 'timelineCopyFailed'
  if(operation==='terminal.languages')return 'blockLanguages'
  if(outcome==='unknown')return mode==='execute'?'blockExecutionUnknown':'blockReviewUnknown'
  if(outcome==='unavailable')return mode==='execute'?'blockExecutionCheck':'blockReviewCheck'
  if(cause==='invalidTerminalAction'&&mode==='review')return 'blockInvalidReview'
  if(cause==='theTerminalIsStillRunning')return 'terminalCreateRunning'
  if(cause==='EACCES'||cause==='ENOENT'||cause==='activityFolderUnavailable')return 'blockAccess'
  if(cause==='activityArchived')return 'newTabArchived'
  return 'blockUnavailable'
}
export function BlockIssue({issue,recover,busy=false,mode,dismiss}:{
  issue:ActionReport;recover:()=>void;busy?:boolean;mode?:BlockIntent;dismiss?:()=>void
}){
  const [details,show]=useState(false)
  const terminal=issue.operation==='terminal.create'
  const action=!terminal?'tryAgain':issue.outcome==='unknown'?'creationCheck':issue.outcome==='unavailable'?'close':'blockReview'
  return <Recovery><div className="block-issue" data-density="compact" data-operation={issue.operation} data-cause={issue.cause} data-outcome={issue.outcome}>
    <Notice tone="warn" actions={<>
      <Button size="sm" aria-busy={busy} aria-disabled={busy} onClick={()=>{if(!busy)recover()}}>{t(busy?'loading':action)}</Button>
      <Button variant="ghost" size="sm" onClick={()=>show(true)}>{t('tabDetails')}</Button>
      {dismiss&&<Button size="sm" variant="ghost" disabled={busy} onClick={dismiss}>{t('close')}</Button>}
    </>}>
      <p role="status" aria-atomic="true">{t(hint(issue,mode))}</p>
    </Notice>
    {details&&<Details issue={issue} close={()=>show(false)}/>}
  </div></Recovery>
}

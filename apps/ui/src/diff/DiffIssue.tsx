import {useState} from 'react'
import {t} from '../settings/text'
import {Details} from '../tabs/TabRecoveryNotice'
import type {ActionReport} from '../tabs/tabRecovery'
import {Button,Notice,Recovery} from '../ui'

function hint({operation,cause}:ActionReport){
  if(operation==='diff.mode.read')return 'diffModeRead'
  if(operation==='diff.mode.save')return 'diffModeSave'
  if(operation==='diff.editor')return 'diffEditorFailed'
  if(cause==='invalidResponse')return 'diffInvalid'
  if(cause==='fileTooLargeForTheEditorMb'||cause==='fileTooLargeToPreviewMb')return 'diffTooLarge'
  if(cause==='EACCES')return 'diffDenied'
  if(['checkoutDoesNotBelongToTheProject','checkoutUnavailable','checkoutUnavailableInThisActivity','activityFolderUnavailable',
    'worktreeUnavailableInThisActivity','theWorktreeBranchChanged','notAGitRepository','invalidFile','invalidPath',
    'pathOutsideTheSelectedArea','ENOENT'].includes(cause))return 'diffLocation'
  return 'diffReadFailed'
}

export function DiffIssue({local=false,issue,recover,stale=false,busy=false,missing}:{
  local?:boolean;issue:ActionReport;recover:()=>void;stale?:boolean;busy?:boolean;missing?:string
}){
  const [details,show]=useState(false)
  const partial=issue.cause==='partial'||issue.operation==='diff.editor'
  return <Recovery local={local}><div className="diff-issue" data-operation={issue.operation} data-stale={stale} data-partial={partial} data-density="compact">
    <Notice tone="warn" actions={<>
      <Button size="sm" aria-disabled={busy} aria-busy={busy} onClick={()=>{if(!busy)recover()}}>{t(busy?'loading':'tryAgain')}</Button>
      <Button variant="ghost" size="sm" onClick={()=>show(true)}>{t('tabDetails')}</Button>
    </>}>
      <p role="status" aria-atomic="true">
        {issue.cause==='partial'?(missing?t('diffPartial',missing):t('gitPatchFallback')):t(hint(issue))}
        {stale&&<> {t('diffStale')}</>}
      </p>
    </Notice>
    {details&&<Details issue={issue} close={()=>show(false)}/>}
  </div></Recovery>
}

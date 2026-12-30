import {useState} from 'react'
import {t} from '../settings/text'
import {Details} from '../tabs/TabRecoveryNotice'
import type {ActionReport} from '../tabs/tabRecovery'
import {Recovery,Button,Notice} from '../ui'

function hint({cause,operation,outcome}:ActionReport){
  if(outcome==='unknown')return 'baseStartUnknown'
  if(cause==='treeDraftPending')return 'baseSaveDraft'
  if(cause==='baseInProgress'||cause==='operationInProgress')return 'baseReviewPending'
  if(cause==='baseStale'||cause==='treeItemChanged')return 'basePreviewChanged'
  if(cause==='detachedHeadNoBranchToPush')return 'baseBranchRequired'
  if(cause==='baseWithoutRemote'||cause==='chooseBaseRemote'||cause==='refUnavailable')return 'baseReviewRemote'
  if(['baseFetchFailed','remoteGitFailed','gitRemoteAccess','gitRemoteUnavailable'].includes(cause))return 'baseRemoteUnavailable'
  if(cause==='EACCES')return 'changesDenied'
  if(cause==='ENOSPC')return 'nameStorageFull'
  if(cause==='activityArchived')return 'changesArchived'
  if(cause==='invalidResponse')return 'baseInvalidResponse'
  if(operation==='base.start')return outcome==='changed'?'basePreviewChanged':'baseStartReview'
  return operation==='base.preview'?'basePreviewFailed':'baseFailed'
}

export function BaseIssue({issue,recover,busy=false,running=false,review}:{
  issue:ActionReport;recover:()=>void|Promise<void>;busy?:boolean;running?:boolean;review?:()=>void
}){
  const [details,show]=useState(false)
  async function resume(action:()=>void|Promise<void>){
    const root=document.activeElement?.closest('.tree-root')
    await action()
    requestAnimationFrame(()=>{
      if(document.activeElement===document.body)root?.querySelector<HTMLButtonElement>('.tree-head-toggle')?.focus()
    })
  }
  const check=issue.outcome==='unknown'
  return <Recovery><div className="base-issue" data-operation={issue.operation} data-outcome={issue.outcome} data-density="compact">
    <Notice tone="warn" actions={<>
      <Button size="sm" aria-disabled={busy} aria-busy={busy} onClick={()=>{if(!busy)void resume(recover)}}>
        {t(busy?'loading':check?'creationCheck':issue.operation==='base.start'?'baseRefreshPreview':'tryAgain')}
      </Button>
      <Button variant="ghost" size="sm" onClick={()=>show(true)}>{t('tabDetails')}</Button>
      {review&&<Button size="sm" variant="ghost" disabled={busy} onClick={()=>void resume(review)}>{t('changesReview')}</Button>}
    </>}>
      <p role="status" aria-atomic="true">{t(running?'baseRunning':hint(issue))}</p>
    </Notice>
    {details&&<Details issue={issue} close={()=>show(false)}/>}
  </div></Recovery>
}

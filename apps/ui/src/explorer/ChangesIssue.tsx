import {useState} from 'react'
import {t} from '../settings/text'
import {Details} from '../tabs/TabRecoveryNotice'
import type {ActionReport} from '../tabs/tabRecovery'
import {Button,Notice,Recovery} from '../ui'

function actionMessage(operation:string,unknown:boolean){
  switch(operation){
    case 'git.pull':return unknown?'syncPullFailed':'syncPullRejected'
    case 'git.push':return unknown?'syncPushFailed':'syncPushRejected'
    case 'git.commit':return unknown?'commitUnconfirmed':'commitFailed'
    case 'git.stage':return unknown?'changesStage':'changesStageFailed'
    case 'git.unstage':return unknown?'changesUnstage':'changesUnstageFailed'
    case 'git.discard':return unknown?'changesDiscard':'changesDiscardFailed'
    default:return 'changesOther'
  }
}

function syncHint(cause:string,unknown:boolean){
  if(cause==='gitRemoteAccess')return 'syncAccess'
  if(cause==='gitRemoteDiverged')return 'syncDiverged'
  if(cause==='gitRemoteUnavailable')return 'syncUnavailable'
  if(cause==='gitRemoteTarget'||cause==='treeItemChanged'||cause==='theWorktreeBranchChanged')return 'syncTarget'
  if(cause==='detachedHeadNoBranchToPush')return 'syncDetached'
  if(cause==='treeDraftPending')return 'syncDraft'
  if(cause==='remoteConflicts')return 'syncConflicts'
  if(unknown)return 'syncVerify'
  if(['gitPush','gitPull','remoteGitFailed','unknown'].includes(cause))return 'syncCheck'
  return hint(cause)
}

function hint(cause:string){
  if(cause==='enterACommitMessage')return 'commitRequired'
  if(cause==='gitCommitIdentity')return 'commitIdentityHelp'
  if(cause==='nothingToCommit')return 'commitEmpty'
  if(cause==='commitEdited')return 'commitMessageChanged'
  if(cause==='commitConflicts')return 'commitBlocked'
  if(cause==='gitCommit')return 'commitRefused'
  if(cause==='activityArchived')return 'changesArchived'
  if(cause==='treeDraftPending')return 'changesDraft'
  if(cause==='operationInProgress'||cause==='baseInProgress')return 'changesBusy'
  if(cause==='treeItemChanged'||cause==='theWorktreeBranchChanged')return 'changesVersion'
  if(cause==='invalidResponse')return 'changesInvalid'
  if(cause==='EACCES')return 'changesDenied'
  if(cause==='ENOSPC')return 'nameStorageFull'
  if(cause==='systemTrashIsUnavailableGio'||cause==='couldNotMoveToTrash')return 'changesTrash'
  if(['unknownActivity','activityFolderUnavailable','checkoutUnavailableInThisActivity','checkoutUnavailable',
    'worktreeUnavailableInThisActivity','notAGitRepository','worktreeLocationChanged','checkoutDoesNotBelongToTheProject',
    'worktreeBelongsToAnotherProject','worktreeDirectoryPointsOutsideTheActivity','worktreeOutsideTheAssignment',
    'pathOutsideTheSelectedArea','invalidPaths','invalidPath','ENOENT'].includes(cause))return 'changesLocation'
  if(['gitStage','gitUnstage','gitDiscard'].includes(cause))return 'changesUnchanged'
  return 'changesRetry'
}

export function ChangesIssue({issue,recover,busy=false,stale=false,partial=false,processing=false,review}:{
  issue:ActionReport;recover:()=>void;busy?:boolean;stale?:boolean;partial?:boolean;processing?:boolean;review?:()=>void
}){
  const [details,show]=useState(false)
  const {operation,cause,outcome}=issue
  const reading=operation==='git.status'
  const check=outcome==='unknown'
  const commit=operation==='git.commit'
  const remote=operation==='git.pull'||operation==='git.push'
  return <Recovery><div className="changes-issue" data-operation={operation} data-outcome={outcome} data-stale={stale} data-partial={partial} data-density="compact">
    <Notice tone="warn" actions={<>
      <Button size="sm" aria-disabled={busy} aria-busy={busy} onClick={()=>{if(!busy)recover()}}>
        {t(busy?'loading':reading?'tryAgain':check?'creationCheck':'changesReview')}
      </Button>
      <Button variant="ghost" size="sm" onClick={()=>show(true)}>{t('tabDetails')}</Button>
      {review&&<Button size="sm" variant="ghost" disabled={busy} onClick={review}>{t('changesReview')}</Button>}
    </>}>
      <p role="status" aria-atomic="true">
        {!reading&&t(actionMessage(operation,check))+' '}
        {reading&&!partial&&cause!=='operationInProgress'&&t('changesReadFailed')+' '}
        {processing?t('changesBusy'):partial?t('changesPartial'):remote?t(syncHint(cause,check)):check?t(commit?'commitVerify':'changesUnknown'):
          commit&&outcome==='changed'&&cause==='gitCommit'?t('commitPrepared'):
          commit&&cause==='gitCommitIdentity'?t('commitIdentityHelp'):
          outcome==='changed'&&(!commit&&cause!=='treeDraftPending'||commit&&cause==='treeItemChanged')?t('changesVersion'):t(hint(cause))}
        {stale&&!(remote&&check)&&<> {t('changesStale')}</>}
      </p>
    </Notice>
    {details&&<Details issue={issue} close={()=>show(false)}/>}
  </div></Recovery>
}

import {useState,useSyncExternalStore} from 'react'
import type {Target} from '@mirai/contracts'
import {Button,Notice,Recovery} from '../ui'
import {t} from '../settings/text'
import type {ActionReport} from '../tabs/tabRecovery'
import {Details} from '../tabs/TabRecoveryNotice'
import {deletionKey,deletions} from './deletionRecovery'

function guidance({cause,outcome}:ActionReport){
  if(cause==='deletionScheduleFailed'&&outcome!=='unknown')return 'deletionScheduleFailed'
  if(outcome==='unknown')return cause==='deletionInProgress'?'deletionProcessing':'deletionCheckResult'
  if(outcome==='changed'||['archiveStateChanged','deletionBelongsToADifferentArchive','selectTheArchiveToDelete'].includes(cause))return 'deletionReviewArchive'
  if(['independentVolume','independentRepository','couldNotVerifyTheActivityMounts','removalWouldAffectAnotherCloneOrActivity'].includes(cause))return 'deletionOtherData'
  if(['theActivityFolderIdentityChanged','invalidWorktreeIdentity','worktreeLocationChanged','theOriginalFolderWasReplaced','theActivityPathChanged','folderOriginUnavailable','folderIdentityUnavailable'].includes(cause))return 'deletionIdentity'
  if(cause==='theActivityStillHasRunningProcesses')return 'deletionProcesses'
  if(['EBUSY','theRemovalTargetIsBusy','operationInProgress'].includes(cause))return 'deletionBusy'
  return 'deletionRefused'
}

export function DeletionIssue({outcome,cause,recover,issue,busy,title}:Pick<ActionReport,'cause'|'outcome'>&{
  recover:()=>void;busy?:boolean;issue?:ActionReport;title?:string
}){
  const [details,show]=useState(false)
  const operation=cause==='deletionScheduleFailed'?'archive.state':'workspace.delete'
  const report:ActionReport=issue??{intent:'activityDeletion',operation,outcome,cause,attempts:[{operation,result:'failed'}]}
  return <Recovery><div className="deletion-issue" data-outcome={outcome} data-operation={report.operation}>
    <Notice tone="warn" title={title} actions={<>
      <Button size="sm" aria-disabled={busy} aria-busy={busy} onClick={()=>{if(!busy)recover()}}>
        {t(busy?'loading':outcome==='unknown'||!issue&&cause==='deletionScheduleFailed'?'creationCheck':'deletionReview')}
      </Button>
      <Button variant="ghost" size="sm" onClick={()=>show(true)}>{t('tabDetails')}</Button>
    </>}>
      <p role="status" aria-atomic="true">{t(guidance(report))}</p>
    </Notice>
    {details&&<Details issue={report} close={()=>show(false)}/>}
  </div></Recovery>
}

export function PendingDeletions({active}:{active?:Target}){
  const entries=useSyncExternalStore(deletions.subscribe,deletions.get,deletions.get)
  const other=[...entries].filter(([key,entry])=>entry.issue&&(!active||key!==deletionKey(active)))
  return <>
    {other.map(([key,{busy,issue,title}])=>issue&&<DeletionIssue key={key} {...issue} issue={issue} title={title}
      busy={busy} recover={()=>void deletions.recover(key)}/>)}
  </>
}

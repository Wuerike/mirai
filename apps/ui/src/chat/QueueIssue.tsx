import {useState,type Ref} from 'react'
import {t} from '../settings/text'
import {Details} from '../tabs/TabRecoveryNotice'
import type {ActionReport} from '../tabs/tabRecovery'
import {Notice,Button,Recovery} from '../ui'

function hint({operation,cause,outcome}:ActionReport,gone:boolean){
  if(outcome==='unknown')return operation==='chat.queue.sendNow'?'queueSendUnknown':
    operation==='chat.queue.remove'?'queueRemoveUnknown':operation==='chat.queue.edit'?'queueEditUnknown':'queueCheckResult'
  if(gone)return operation==='chat.queue.edit'?'queueEditGone':'queueItemGone'
  if(outcome==='changed')return operation==='chat.queue.edit'?'queueEditChanged':'queueListChanged'
  switch(cause){
    case 'theMessageCannotBeEmpty':return 'queueEmptyText'
    case 'sessionMessagesFollowQueueOrder':case 'sessionMessagesCannotBeEdited':return 'queuePeerMessage'
    case 'turnInProgress':case 'immediateSendUnavailableWhileRunning':case 'agentSwitchInProgress':return 'queueWait'
    case 'invalidMessage':case 'agentNativeCommandUnavailable':return 'queueInvalidCommand'
    case 'queueDrainFailed':return 'queueDrainFailed'
    case 'imageNotFound':case 'invalidImages':return 'queueMissingImage'
    case 'EACCES':return 'queueDenied'
    case 'ENOSPC':return 'tabDiskFull'
    default:return operation==='chat.queue.sendNow'?'queueSendRefused':operation==='chat.queue.resume'?'queueResumeRefused':
      operation==='chat.queue.remove'?'queueRemoveRefused':'queueEditRefused'
  }
}

export function QueueIssue({issue,recover,gone=false,busy=false,actionRef}:{
  actionRef?:Ref<HTMLButtonElement>;issue:ActionReport;recover:()=>void;gone?:boolean;busy?:boolean}){
  const [details,show]=useState(false)
  return <Recovery><div className="queue-issue" data-operation={issue.operation} data-cause={issue.cause} data-outcome={issue.outcome} data-density="compact">
    <Notice tone="warn" actions={<>
      <Button ref={actionRef} size="sm" aria-disabled={busy} aria-busy={busy} onClick={()=>{if(!busy)recover()}}>
        {t(busy?'loading':issue.outcome==='unknown'?'composerCheck':gone&&issue.operation==='chat.queue.edit'?'queueSelectText':'queueReview')}
      </Button>
      <Button variant="ghost" size="sm" data-queue-details onClick={()=>show(true)}>{t('tabDetails')}</Button>
    </>}>
      <p role="status" aria-atomic="true">{t(hint(issue,gone))}</p>
    </Notice>
    {details&&<Details issue={issue} close={()=>show(false)}/>}
  </div></Recovery>
}

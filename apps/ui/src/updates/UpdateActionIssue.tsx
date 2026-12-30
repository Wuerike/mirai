import {useState} from 'react'
import {Button,Notice} from '../ui'
import {Details} from '../tabs/TabRecoveryNotice'
import type {ActionReport} from '../tabs/tabRecovery'
import {t} from '../settings/text'

function unknownAction(operation:ActionReport['operation']){
 switch(operation){
  case 'mirai:updates:notes':return 'updateNotesUnknown'
  case 'mirai:updates:install':return 'updateInstallUnknown'
  case 'mirai:updates:cancel':return 'updateCancelUnknown'
  case 'mirai:updates:defer':return 'updateDeferUnknown'
  case 'mirai:updates:retry':
  case 'mirai:updates:download':return 'updateDownloadUnknown'
  default:return 'updateActionUnknown'
 }
}

export function UpdateActionIssue({actionRef,issue,recover,review,busy=false,message}:{actionRef?:React.Ref<HTMLButtonElement>;
 issue:ActionReport;recover:()=>void;review?:()=>void;busy?:boolean;message?:string
}){
 const [details,show]=useState(false)
 const verify=issue.outcome==='unknown'
 const pending=issue.cause==='operationInProgress'
 const text=message??t(pending?'updateActionPending':verify?unknownAction(issue.operation):issue.outcome==='changed'?'updateActionChanged':
  issue.operation==='mirai:updates:snapshot'?'updateSnapshotError':'updateActionRejected')
 return <div className="update-action-issue save-failure settings-issue" data-operation={issue.operation} data-cause={issue.cause} data-outcome={issue.outcome}>
  <Notice tone="warn" actions={<>
    <Button ref={actionRef} size="sm" aria-disabled={busy} onClick={()=>{if(!busy)recover()}}>
     {t(busy?'loading':verify?'composerCheck':'updateActionReview')}
    </Button>
    <Button variant="ghost" size="sm" onClick={()=>show(true)}>{t('tabDetails')}</Button>
    {verify&&!pending&&review&&<Button size="sm" disabled={busy} onClick={review}>{t('updateFinishReview')}</Button>}
  </>}>
   <span role="alert">{text}</span>
  </Notice>
  {details&&<Details issue={issue} close={()=>show(false)}/>}
 </div>
}

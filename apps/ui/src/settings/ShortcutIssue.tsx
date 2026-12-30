import {useState} from 'react'
import {Recovery,Button,Notice} from '../ui'
import type {ActionReport} from '../tabs/tabRecovery'
import {Details} from '../tabs/TabRecoveryNotice'
import {t} from './text'

export function ShortcutIssue({issue,recover,dismiss,busy=false,label,editing=false,restore=false,pending=false}:{
 issue:ActionReport;recover:()=>void;dismiss?:()=>void;busy?:boolean;label?:string;editing?:boolean;restore?:boolean;pending?:boolean
}){
 const [details,show]=useState(false)
 const verify=issue.outcome==='unknown',changed=issue.outcome==='changed'
 return <Recovery><div className={pending?'settings-issue save-failure pending-shortcut-issue':restore?'settings-issue save-failure restore-issue':'save-failure shortcut-issue'} data-place={editing?'editor':'list'} data-operation={issue.operation} data-outcome={issue.outcome}>
  <Notice tone="warn" actions={<>
    <Button size="sm" aria-disabled={busy} onClick={()=>{if(!busy)recover()}}>{t(busy?'loading':verify?'composerCheck':changed?'shortcutReview':'tryAgain')}</Button>
    <Button variant="ghost" size="sm" onClick={()=>show(true)}>{t('tabDetails')}</Button>
    {dismiss&&!verify&&!changed&&<Button size="sm" disabled={busy} onClick={dismiss}>{t(editing?'shortcutContinueEdit':'cancel')}</Button>}
  </>}>
   <span role="alert">{label&&<strong>{label} · </strong>}{t(verify?'shortcutCheckPair':changed?'shortcutReviewPair':
   issue.cause==='EACCES'?'settingsSaveDenied':issue.cause==='ENOSPC'?'settingsSaveFull':'shortcutRetryPair')}</span>
  </Notice>
  {details&&<Details stage={pending?'switchShortcut':restore?'restoreShortcut':'shortcut'} issue={issue} close={()=>show(false)}/>}
 </div></Recovery>
}

export function RestoreIssue(props:{issue:ActionReport;recover:()=>void;busy?:boolean}){
 return <ShortcutIssue {...props} restore/>
}

export function PendingShortcutIssue(props:{issue:ActionReport;recover:()=>void;busy?:boolean}){
 return <ShortcutIssue {...props} pending/>
}

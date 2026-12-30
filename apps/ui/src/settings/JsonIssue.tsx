import {useState} from 'react'
import {Details} from '../tabs/TabRecoveryNotice'
import type {ActionReport} from '../tabs/tabRecovery'
import {Button,Notice,Recovery} from '../ui'
import {t} from './text'

export function JsonIssue({actionRef,issue,recover,busy=false}:{actionRef?:React.Ref<HTMLButtonElement>;issue:ActionReport;recover:()=>void;busy?:boolean}){
 const [details,show]=useState(false)
 const verify=issue.outcome==='unknown'
 const hint=issue.operation==='preferences:defaults'?'jsonDefaultsFailed':
   issue.operation==='preferences:open'?'jsonOpenFailed':verify?'jsonCheckSave':issue.outcome==='changed'?'settingsSaveChanged':
   issue.cause==='EACCES'?'settingsSaveDenied':issue.cause==='ENOSPC'?'settingsSaveFull':'jsonSaveRetry'
 return <Recovery><div className="json-issue save-failure settings-issue" data-operation={issue.operation} data-outcome={issue.outcome}>
  <Notice tone="warn" actions={<>
    <Button ref={actionRef} size="sm" aria-disabled={busy} onClick={()=>{if(!busy)recover()}}>{t(busy?'loading':verify?'composerCheck':'tryAgain')}</Button>
    <Button variant="ghost" size="sm" onClick={()=>show(true)}>{t('tabDetails')}</Button>
  </>}>
   <span role="alert">{t(hint)}</span>
  </Notice>
  {details&&<Details stage="json" issue={issue} close={()=>show(false)}/>}
 </div></Recovery>
}

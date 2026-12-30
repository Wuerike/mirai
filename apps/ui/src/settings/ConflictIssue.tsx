import {useState} from 'react'
import type {ActionReport} from '../tabs/tabRecovery'
import {Details} from '../tabs/TabRecoveryNotice'
import {Recovery,Button,Notice} from '../ui'
import {t} from './text'

export function ConflictIssue({issue,recover,busy=false}:{issue:ActionReport;recover:()=>void;busy?:boolean}){
 const [details,show]=useState(false)
 const verify=issue.outcome==='unknown',review=issue.outcome==='changed'||issue.outcome==='unavailable'
 const hint=verify?'simultaneousUnconfirmed':issue.outcome==='changed'?'simultaneousChanged':review?'simultaneousUnreadable':
  issue.cause==='ENOSPC'?'settingsSaveFull':issue.cause==='EACCES'?'settingsSaveDenied':'simultaneousRetry'
 return <Recovery><div className="conflict-issue save-failure settings-issue" data-outcome={issue.outcome} data-operation={issue.operation}>
  <Notice tone="warn" actions={<>
    <Button size="sm" aria-disabled={busy} onClick={()=>{if(!busy)recover()}}>
     {t(busy?'loading':verify?'composerCheck':review?'refresh':'tryAgain')}
    </Button>
    <Button variant="ghost" size="sm" onClick={()=>show(true)}>{t('tabDetails')}</Button>
  </>}>
   <span role="alert">{t(hint)}</span>
  </Notice>
  {details&&<Details stage="conflict" issue={issue} close={()=>show(false)}/>}
 </div></Recovery>
}

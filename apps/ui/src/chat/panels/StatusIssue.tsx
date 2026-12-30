import {useState} from 'react'
import {t} from '../../settings/text'
import {Details} from '../../tabs/TabRecoveryNotice'
import type {ActionReport} from '../../tabs/tabRecovery'
import {Button,Notice,Recovery} from '../../ui'

function hint({operation,cause}:ActionReport,stale:boolean){
  if(operation==='clipboard.writeText')return 'statusCopyFailed'
  if(operation==='usage.read')return stale?'usageStaleHint':'usageUnavailableHint'
  if(stale)return 'statusSessionOld'
  if(cause==='statusAccountUnavailable')return 'statusAccountMissing'
  if(cause==='agentNativeCommandContextChanged'||cause==='invalidResponse')return 'statusSessionInvalid'
  if(cause==='codexSessionUnavailable'||cause==='sessionUnavailable'||cause==='codexComposerUnavailable')return 'statusSessionUnavailable'
  return 'statusSessionFailed'
}
export function StatusIssue({issue,recover,stale=false,busy=false}:{issue:ActionReport;recover:()=>void;stale?:boolean;busy?:boolean}){
  const [details,show]=useState(false)
  return <Recovery><div className="status-issue" data-stale={stale} data-operation={issue.operation} data-cause={issue.cause}>
    <Notice tone="warn" actions={<>
      <Button size="sm" aria-disabled={busy} aria-busy={busy} onClick={()=>{if(!busy)recover()}}>
        {t(busy?'loading':'tryAgain')}
      </Button>
      <Button variant="ghost" size="sm" onClick={()=>show(true)}>{t('tabDetails')}</Button>
    </>}>
     <span role="status" aria-atomic="true">{t(hint(issue,stale))}</span>
    </Notice>
    {details&&<Details issue={issue} close={()=>show(false)}/>}
  </div></Recovery>
}

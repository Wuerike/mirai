import {useState} from 'react'
import {t} from '../../settings/text'
import {Details} from '../../tabs/TabRecoveryNotice'
import type {ActionReport} from '../../tabs/tabRecovery'
import {Button,Notice} from '../../ui'
import type {ToolState} from '../labels'

function hint({operation,cause}:ActionReport,state?:ToolState){
  if(operation==='tool.diff')return 'toolCompareFailed'
  if(operation==='chat.item'){
    if(state==='denied')return 'toolDeniedHint'
    if(state==='interrupted')return 'toolInterruptedHint'
    if(state==='unfinished')return 'toolUnfinishedHint'
    return 'toolFailedHint'
  }
  if(cause==='invalidResponse')return 'toolOutputInvalid'
  if(cause==='outputNotFound'||cause==='invalidItem'||cause==='invalidConversationTarget')return 'toolOutputMissing'
  if(cause==='EACCES')return 'toolOutputDenied'
  return 'toolOutputRetry'
}

export function ToolIssue({issue,recover,busy=false,state}:{
  issue:ActionReport;recover?:()=>void;busy?:boolean;state?:ToolState
}){
  const [details,show]=useState(false)
  return <div className="tool-issue" data-density="compact" data-operation={issue.operation} data-cause={issue.cause}>
    <Notice tone={state==='interrupted'?'info':'warn'} actions={<>
      {recover&&<Button size="sm" aria-busy={busy} aria-disabled={busy} onClick={()=>{if(!busy)recover()}}>{t(busy?'loading':'tryAgain')}</Button>}
      <Button variant="ghost" size="sm" onClick={()=>show(true)}>{t('tabDetails')}</Button>
    </>}>
      <p role="status" aria-atomic="true">{t(hint(issue,state))}</p>
    </Notice>
    {details&&<Details issue={issue} close={()=>show(false)}/>}
  </div>
}

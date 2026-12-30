import {useState} from 'react'
import {t} from '../settings/text'
import {Details} from '../tabs/TabRecoveryNotice'
import type {ActionReport} from '../tabs/tabRecovery'
import {Notice,Button} from '../ui'

function hint({operation,outcome,cause}:ActionReport,pending:boolean){
  if(outcome==='unknown')return pending?'handoffStillRunning':operation==='handoff.cancel'?'handoffCancelUnknown':
    operation==='handoff.prepare'?'handoffPrepareUnknown':'handoffConfirmationUnknown'
  if(outcome==='unavailable')return 'modeGone'
  if(outcome==='changed')return 'handoffChanged'
  if(operation==='handoff.check')return 'handoffCheckFailed'
  if(operation==='handoff.cancel')return 'handoffCancelFailed'
  if(operation==='handoff.confirm')return 'handoffConfirmFailed'
  if(cause==='cannotSwitch'||cause==='agentSwitchInProgress')return 'modeWait'
  return 'handoffPrepareFailed'
}
export function HandoffIssue({issue,recover,busy=false,pending=false}:{
  issue:ActionReport;recover:()=>void;busy?:boolean;pending?:boolean
}){
  const [details,show]=useState(false)
  const check=issue.outcome==='unknown'||issue.outcome==='unchanged'&&issue.operation==='handoff.check'
  return <div className="handoff-issue" data-operation={issue.operation} data-outcome={issue.outcome} data-cause={issue.cause}>
    <Notice tone="warn" actions={<>
      <Button size="sm" aria-disabled={busy} aria-busy={busy} onClick={()=>{if(!busy)recover()}}>
      {t(busy?'loading':check?'composerCheck':issue.operation==='handoff.cancel'&&issue.outcome==='unchanged'?'handoffRetryCancel':'queueReview')}
    </Button>
    <Button variant="ghost" size="sm" onClick={()=>show(true)}>{t('tabDetails')}</Button>
    </>}>
      <span role="status" aria-atomic="true">{t(hint(issue,pending))}</span>
    </Notice>
    {details&&<Details issue={issue} close={()=>show(false)}/>}
  </div>
}

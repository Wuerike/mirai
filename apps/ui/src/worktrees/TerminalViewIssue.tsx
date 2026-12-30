import {useState} from 'react'
import {t} from '../settings/text'
import {Details} from '../tabs/TabRecoveryNotice'
import type {ActionReport} from '../tabs/tabRecovery'
import {Button,CopyAction,Notice,Recovery} from '../ui'
import {terminalFailure,type ViewOperation,type ViewState} from './terminalViewRecovery'

function guidance(operation:ViewOperation,state:ViewState,cause:string,consumed?:boolean){
  if(state==='ended')return 'shellProcessEnded'
  if(state==='closing')return 'terminalClosing'
  if(state==='truncated')return 'shellPartial'
  if(operation==='clipboard.writeText')return 'shellCopyFailed'
  if(operation==='terminal.open'){
    if(state==='unknown')return 'newTerminalUnknown'
    if(cause==='checkoutUnavailableInThisActivity'||cause==='activityFolderUnavailable')return 'shellOpenFolder'
    return 'shellOpenFailed'
  }
  if(state==='unknown')return operation==='terminal.write'||operation==='terminal.submitReview'?'shellDeliveryUnknown':'shellStatusUnknown'
  if(operation==='terminal.submitReview')return consumed?'shellAlreadyReviewed':cause==='invalidTerminalInput'?'shellInvalidReview':'shellReviewFailed'
  if(operation==='terminal.write')return 'shellInputFailed'
  if(operation==='terminal.resize')return 'shellResizeFailed'
  if(cause==='invalidCursor')return 'shellReadCursor'
  return 'shellReadFailed'
}

export function TerminalViewIssue({operation,cause,state,recover,busy,issue,consumed,text}:{text?:string;
  operation:ViewOperation;cause:string;state:ViewState;recover:()=>void;busy?:boolean;issue?:ActionReport;consumed?:boolean
}){
  const [details,show]=useState(false)
  const label=consumed?'closeReview':state==='ended'||state==='truncated'?'shellAcknowledge':
    state==='unknown'||state==='closing'?'creationCheck':operation==='terminal.submitReview'?'terminalReviewClose':
    operation==='terminal.write'?'shellEnableInput':operation==='terminal.read'?'shellResumeRead':'tryAgain'
  return <Recovery><div className="terminal-view-issue" data-operation={operation} data-state={state} data-cause={cause} data-consumed={!!consumed} data-density="compact">
    <Notice tone="warn" actions={<>
      <Button size="sm" aria-disabled={busy} aria-busy={busy} onClick={()=>{if(!busy)recover()}}>{t(busy?'loading':label)}</Button>
      <Button variant="ghost" size="sm" onClick={()=>show(true)}>{t('tabDetails')}</Button>
      {consumed&&text!==undefined&&<CopyAction text={text} label={t('copyEdit')}/>}
    </>}>
      <p role="status" aria-atomic="true">{t(guidance(operation,state,cause,consumed))}</p>
    </Notice>
    {details&&<Details issue={issue??terminalFailure(operation,cause,state).issue} close={()=>show(false)}/>}
  </div></Recovery>
}

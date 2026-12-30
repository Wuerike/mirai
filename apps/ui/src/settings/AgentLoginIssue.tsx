import {providerNames} from '@mirai/contracts'
import {useState} from 'react'
import {Details} from '../tabs/TabRecoveryNotice'
import type {ActionReport} from '../tabs/tabRecovery'
import {Notice,Recovery,Button} from '../ui'
import {t} from './text'

function reason({cause,outcome,operation}:ActionReport){
  if(operation==='providers.loginClose')return t(outcome==='unknown'?'loginCloseUnknown':'loginClosePending')
  if(outcome==='unknown')return t('agentLoginUnknown')
  if(outcome==='unavailable')return t('agentLoginBusy')
  switch(cause){
    case 'invalidAccess':return t('agentLoginAccess')
    case 'agentAcpIncompatible':case 'unknownProvider':return t('agentLoginVersion')
    case 'agentUnavailableDetail':case 'providerUnavailable':case 'agentExited':return t('agentLoginClient')
    default:return t('agentLoginAbsent')
  }
}

export function AgentLoginIssue({issue,recover,dismiss,busy=false}:{
  issue:ActionReport;recover:()=>void;dismiss:()=>void;busy?:boolean
}){
  const [details,show]=useState(false)
  return <Recovery><div className="agent-login-issue" data-provider={issue.provider} data-outcome={issue.outcome}>
    <Notice tone="warn" actions={<>
      <Button size="sm" loading={busy} onClick={recover}>{t(issue.operation==='providers.loginClose'?(issue.outcome==='unknown'?'loginVerifyClose':'loginRetryClose'):issue.outcome==='unchanged'?'tryAgain':'agentLoginVerify')}</Button>
      <Button variant="ghost" size="sm" onClick={()=>show(true)}>{t('tabDetails')}</Button>
      {issue.operation!=='providers.loginClose'&&issue.outcome!=='unknown'&&<Button size="sm" variant="ghost" disabled={busy} onClick={dismiss}>{t('close')}</Button>}
    </>}>
      <p role="status" aria-atomic="true">{issue.provider&&<strong>{providerNames[issue.provider]} · </strong>}{reason(issue)}</p>
    </Notice>
    {details&&<Details issue={issue} close={()=>show(false)}/>}
  </div></Recovery>
}

export function AgentDetectionIssue({issue,partial,settings=false}:{issue:ActionReport;partial:boolean;settings?:boolean}){
  const [details,show]=useState(false)
  const message=issue.operation==='providers.status'&&!issue.provider?t('guideStatusHint'):
    partial&&issue.provider?t('guidePartialHint',providerNames[issue.provider]):t(settings?'sessionDetectAgain':'guideDetectionHint')
  return <Recovery><div className="agent-detection-issue" data-agent-detection-error data-operation={issue.operation} data-partial={partial}>
    <Notice tone="warn" actions={<>
      <Button variant="ghost" size="sm" onClick={()=>show(true)}>{t('tabDetails')}</Button>
    </>}>
      <p role="status">{message}</p>
    </Notice>
    {details&&<Details issue={{...issue,intent:'agentDetection'}} close={()=>show(false)}/>}
  </div></Recovery>
}

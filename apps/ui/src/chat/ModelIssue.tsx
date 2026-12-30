import {useState} from 'react'
import {providerNames} from '@mirai/contracts'
import {t} from '../settings/text'
import {Details} from '../tabs/TabRecoveryNotice'
import type {ActionReport} from '../tabs/tabRecovery'
import {Notice,Button} from '../ui'

function hint({operation,cause,outcome}:ActionReport,effort:boolean){
  if(operation==='picker.favorites')return cause==='invalidResponse'?'modelFavoriteInvalid':'modelFavoriteError'
  if(outcome==='unknown')return 'modelConfigUnknown'
  if(outcome==='changed')return 'modelConfigChanged'
  switch(cause){
    case 'codexCatalogAuth':case 'codexRequiresSignInRunCodexLoginIn':case 'githubCopilotRequiresSignInAuthenticateTheCopilot':return 'catalogLoginHint'
    case 'providerUnavailable':case 'invalidAgent':case 'unknownProvider':case 'agentAcpIncompatible':return 'modelAgentHint'
    case 'invalidModel':case 'invalidEffort':case 'deliveryStateChanged':return 'modelRefreshHint'
    case 'turnInProgress':case 'waitForTheTurnToFinish':case 'agentSwitchInProgress':return 'modeWait'
    case 'sessionUnavailable':case 'sessionEnded':case 'activityArchived':return 'modeGone'
    case 'ENOSPC':return 'tabDiskFull'
    case 'EACCES':return 'modelDenied'
  }
  return effort?'pickerEffortUnavailable':operation==='chat.models'?'defaultModelCatalogError':
    operation==='handoff.prepare'?'modelPrepareHint':'modelConfigRefused'
}

export function ModelIssue({issue,recover,stale=false,busy=false,effort=false,retryId}:{
  issue:ActionReport;recover:()=>void;stale?:boolean;busy?:boolean;effort?:boolean;retryId?:string
}){
  const [details,show]=useState(false)
  const retry=issue.operation==='chat.models'
  return <div className="model-issue" data-operation={issue.operation} data-outcome={issue.outcome} data-cause={issue.cause} data-stale={stale}>
    <Notice tone="warn" actions={<>
      <Button size="sm" data-retry={retryId} data-effort-retry={effort||undefined} aria-disabled={busy} aria-busy={busy}
      onClick={()=>{if(!busy)recover()}}>{t(busy?'loading':retry?'pickerRetryCatalog':issue.operation==='picker.favorites'?'tryAgain':
        issue.outcome==='unknown'?'composerCheck':'queueReview')}</Button>
    <Button variant="ghost" size="sm" onClick={()=>show(true)}>{t('tabDetails')}</Button>
    </>}>
      <span role="status" aria-atomic="true">{issue.provider&&providerNames[issue.provider]+' · '}{t(hint(issue,effort))} {stale&&t('modelCached')}</span>
    </Notice>
    {details&&<Details issue={issue} close={()=>show(false)}/>}
  </div>
}

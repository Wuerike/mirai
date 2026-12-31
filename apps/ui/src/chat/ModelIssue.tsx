import {useState} from 'react'
import {providerNames} from '@mirai/contracts'
import {t} from '../settings/text'
import {Details} from '../tabs/TabRecoveryNotice'
import type {ActionReport} from '../tabs/tabRecovery'
import {Notice,Button} from '../ui'
import {formats} from '../ui/format'

function causeHint({cause}:ActionReport){
  switch(cause){
    case 'codexCatalogAuth':case 'codexRequiresSignInRunCodexLoginIn':case 'githubCopilotRequiresSignInAuthenticateTheCopilot':return 'catalogLoginHint'
    case 'providerUnavailable':case 'invalidAgent':case 'unknownProvider':case 'agentAcpIncompatible':return 'modelAgentHint'
    case 'invalidModel':case 'invalidEffort':case 'deliveryStateChanged':return 'modelRefreshHint'
    case 'turnInProgress':case 'waitForTheTurnToFinish':case 'agentSwitchInProgress':return 'modeWait'
    case 'sessionUnavailable':case 'sessionEnded':case 'activityArchived':return 'modeGone'
    case 'ENOSPC':return 'tabDiskFull'
    case 'EACCES':return 'modelDenied'
  }
}

function hint(issue:ActionReport,effort:boolean){
  const {operation,cause,outcome}=issue
  if(operation==='picker.favorites')return cause==='invalidResponse'?'modelFavoriteInvalid':'modelFavoriteError'
  if(outcome==='unknown')return 'modelConfigUnknown'
  if(outcome==='changed')return 'modelConfigChanged'
  return causeHint(issue)??(effort?'pickerEffortUnavailable':operation==='chat.models'?'defaultModelCatalogError':
    operation==='handoff.prepare'?'modelPrepareHint':'modelConfigRefused')
}

export function combinedCatalogFailure(agents:string[],effortAgent:string|undefined,reports:ActionReport[]){
  const summary=agents.length===1&&agents[0]===effortAgent
    ? t('pickerModelsAndEffortFailed',effortAgent)
    : [t('pickerCatalogFailedFor',formats().list.format(agents)),effortAgent&&t('pickerEffortFailedFor',effortAgent)].filter(Boolean).join(' ')
  const hints=new Set(reports.map(causeHint))
  return [summary,...Array.from(hints,key=>key&&t(key))].filter(Boolean).join(' ')
}

export function ModelIssue({issue,related,message,recover,stale=false,busy=false,effort=false,retryId}:{
  related?:ActionReport[];message?:string
  issue:ActionReport;recover:()=>void;stale?:boolean;busy?:boolean;effort?:boolean;retryId?:string
}){
  const [details,show]=useState(false)
  const retry=issue.operation==='chat.models'
  return <div className="model-issue" data-operation={issue.operation} data-outcome={issue.outcome}
    data-grouped={!!related?.length||undefined} data-cause={related?.length?undefined:issue.cause} data-stale={stale}>
    <Notice tone="warn" actions={<>
      <Button size="sm" data-retry={retryId} data-effort-retry={effort||undefined} aria-disabled={busy} aria-busy={busy}
      onClick={()=>{if(!busy)recover()}}>{t(busy?'loading':retry?'pickerRetryCatalog':issue.operation==='picker.favorites'?'tryAgain':
        issue.outcome==='unknown'?'composerCheck':'queueReview')}</Button>
    <Button variant="ghost" size="sm" onClick={()=>show(true)}>{t('tabDetails')}</Button>
    </>}>
      <span role="status" aria-atomic="true">{message??<>{issue.provider&&providerNames[issue.provider]+' · '}{t(hint(issue,effort))}</>} {stale&&t('modelCached')}</span>
    </Notice>
    {details&&<Details issue={issue} related={related} close={()=>show(false)}/>}
  </div>
}

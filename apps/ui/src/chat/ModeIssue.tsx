import type {AccessMode} from '@mirai/contracts'
import {useState} from 'react'
import {modeLabels} from '../sessions/AccessModePicker'
import {t} from '../settings/text'
import {Details} from '../tabs/TabRecoveryNotice'
import type {ActionReport} from '../tabs/tabRecovery'
import {Notice,Button,Recovery} from '../ui'

function hint({cause,outcome}:ActionReport,reconnect:boolean){
  if(outcome==='unknown')return 'modeUnverified'
  if(reconnect)return 'modeReconnect'
  if(outcome==='unavailable')return 'modeGone'
  if(outcome==='changed')return 'modeChangedElsewhere'
  switch(cause){
    case 'agentSwitchInProgress':case 'turnInProgress':case 'waitForTheTurnToFinish':return 'modeWait'
    case 'limitedByTheOriginatingSessionSAccessMode':return 'modeLimited'
    case 'chooseThisAccessModeWhenCreatingTheSession':return 'modeCreation'
    case 'claudeControlOperationFailed':case 'claudeDidNotConfirmTheRequestedAccessMode':case 'claudeProcessDisconnected':
    case 'connectionClosed':case 'codexSessionUnavailable':case 'serviceDisconnected':return 'modeAgent'
    case 'EACCES':case 'invalidAccess':return 'modeDenied'
    case 'ENOSPC':return 'tabDiskFull'
    default:return 'modeRefused'
  }
}
export function activeMode(current:AccessMode,next?:AccessMode|null){
  return next?t('modeScheduled',modeLabels[current],modeLabels[next]):t('modeCurrent',modeLabels[current])
}

export function ModeIssue({issue,recover,current,next,requested,reconnect=false,busy=false}:{
  issue:ActionReport;recover:()=>void;current:AccessMode;next?:AccessMode|null;requested:AccessMode;reconnect?:boolean;busy?:boolean
}){
  const [details,show]=useState(false)
  const unknown=issue.outcome==='unknown'
  return <Recovery><div className="mode-issue" data-density="compact" data-operation={issue.operation} data-cause={issue.cause} data-outcome={issue.outcome}>
    <Notice tone="warn" actions={<>
      <Button size="sm" aria-disabled={busy} aria-busy={busy} onClick={()=>{if(!busy)recover()}}>
        {t(busy?'loading':unknown?'composerCheck':'queueReview')}
      </Button>
      <Button variant="ghost" size="sm" onClick={()=>show(true)}>{t('tabDetails')}</Button>
    </>}>
      <p role="status" aria-atomic="true">{!unknown&&(issue.outcome!=='unavailable'||reconnect)&&activeMode(current,next)+' '}
        {t('modeRequested',modeLabels[requested])} {t(hint(issue,reconnect))}</p>
    </Notice>
    {details&&<Details issue={issue} close={()=>show(false)}/>}
  </div></Recovery>
}

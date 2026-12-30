import {useState} from 'react'
import {t} from '../settings/text'
import {Details} from '../tabs/TabRecoveryNotice'
import type {ActionReport} from '../tabs/tabRecovery'
import {Button,Notice,Recovery} from '../ui'
import {connectionHint} from './connectionRecovery'

function hint({operation,cause,outcome}:ActionReport){
  if(operation==='composer.draft.write')return cause==='ENOSPC'?'draftLocalFull':'draftLocalDenied'
  if(operation==='composer.draft.read')return outcome==='unknown'?'composerRecordedDraft':'composerDraftUnavailable'
  if(operation==='chat.stop')return outcome==='changed'?'composerTurnChanged':outcome==='unknown'?'composerStopCheck':'composerStopDenied'
  if(outcome==='unknown')return 'composerSendCheck'
  if(outcome==='changed')return 'composerSendGone'
  switch(cause){
    case 'EACCES':return 'composerSendAccess'
    case 'ENOSPC':return 'tabDiskFull'
    case 'sessionReadOnly':case 'invalidAccessMode':return 'composerSendMode'
    case 'theMessageCannotBeEmpty':case 'invalidMessage':case 'invalidContent':return 'composerSendEdit'
    case 'invalidImages':case 'largerThanMb':case 'imagesExceedMb':case 'imageNotFound':case 'unsupportedFormat':
    case 'upToImagesPerMessage':return 'composerSendImages'
    case 'agentNativeCommandImagesUnavailable':return 'attachmentCommandDenied'
    case 'opencodeImagesUnavailable':case 'agentAcpImagesUnavailable':return 'attachmentAgentDenied'
    case 'invalidModel':case 'invalidEffort':case 'invalidAgent':case 'unknownProvider':return 'composerSendModel'
    case 'agentSwitchInProgress':case 'turnInProgress':case 'waitForTheTurnToFinish':case 'invalidTurn':
    case 'codexTurnInProgress':case 'invalidCodexTurn':case 'copilotTurnInProgress':return 'composerSendBusy'
    case 'authorizeReadingEarlierConversationsInThisSession':return 'composerSendHistory'
    case 'codexSkillUnavailable':return 'skillsSendFailed'
    case 'agentNativeCommandUnavailable':case 'agentNativeCommandContextChanged':return 'composerSendCommand'
    default:{
      const guidance=connectionHint(cause)
      return guidance==='connectionRetry'?'composerSendDenied':guidance
    }
  }
}

export function ComposerIssue({issue,recover,busy=false}:{issue:ActionReport;recover:()=>void;busy?:boolean}){
  const [details,show]=useState(false)
  const send=issue.operation==='chat.send'
  const label=issue.operation.startsWith('composer.')?'tryAgain':issue.outcome==='unknown'?'composerCheck':
    send?'timelineReview':'composerReviewTurn'
  return <Recovery><div className={send?'message-send-issue':'composer-issue'} data-density="compact"
    data-operation={issue.operation} data-cause={issue.cause} data-outcome={issue.outcome}>
    <Notice tone="warn" actions={<>
      <Button size="sm" data-message-review={send||undefined} aria-disabled={busy} aria-busy={busy} onClick={()=>{if(!busy)recover()}}>
        {t(busy?'loading':label)}
      </Button>
      <Button variant="ghost" size="sm" onClick={()=>show(true)}>{t('tabDetails')}</Button>
    </>}>
      <p role="status" aria-atomic="true">{t(hint(issue))}</p>
    </Notice>
    {details&&<Details issue={issue} close={()=>show(false)}/>}
  </div></Recovery>
}

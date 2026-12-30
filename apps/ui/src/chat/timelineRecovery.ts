import {isRecord,type Data} from '@mirai/contracts'
import {classify,type ActionReport} from '../tabs/tabRecovery'
import {connectionHint} from './connectionRecovery'

export function timelineCause(issue:unknown){
  const code=isRecord(issue)?issue.code:undefined
  return classify(Object.assign(Error(),{code}))
}

export function turnResult(payload:Data){
  if(payload.status==='interrupted')return {status:'interrupted' as const,cause:'interrupted'}
  const reset=payload.resetsAt
  const resetsAt=typeof reset==='number'&&Number.isFinite(reset)&&reset>0&&reset<=8.64e15?reset:undefined
  return {status:'failed' as const,cause:resetsAt?'turnQuotaExhausted':timelineCause(payload.issue),resetsAt}
}

export function turnGuidance(cause:string){
  switch(cause){
    case 'turnQuotaExhausted':return 'timelineQuota'
    case 'turnContextExceeded':return 'timelineContext'
    case 'codexCompactionUnconfirmed':return 'timelineCompaction'
    case 'interrupted':return 'timelineInterrupted'
    case 'sessionMessageDenied':case 'sessionToolDenied':return 'timelineDenied'
    case 'sessionMessageUncertain':return 'timelineDelivery'
    case 'resourceHumanTurnRequired':case 'resourceMentionRequired':return 'timelineMention'
    case 'invalidSessionDestination':case 'sessionDestinationNotFound':case 'sessionDestinationUnavailable':
    case 'sessionCommunicationActivityOnly':return 'timelineDestination'
    case 'codexTurnInProgress':case 'copilotTurnInProgress':return 'connectionBusy'
    case 'invalidCodexTurn':case 'invalidCopilotConversation':case 'invalidOpencodeConversation':
    case 'opencodeDoesNotSupportResume':return 'connectionMismatch'
    case 'agentUnavailableDetail':return 'connectionSetup'
    case 'serviceDisconnected':case 'agentDisconnected':case 'claudeConnectionClosed':case 'claudeProcessDisconnected':
    case 'agentExited':case 'opencodeDisconnected':case 'connectionClosed':return 'timelineDisconnected'
    default:{
      const hint=connectionHint(cause)
      return hint==='connectionRetry'?'timelineCheck':hint
    }
  }
}

type Operation='turn.completed'|'chat.send'|'chat.messageDelivery'|'clipboard.writeText'
export function timelineReport(operation:Operation,cause:string,previous?:ActionReport):ActionReport{
  return {intent:'timeline',operation,cause,outcome:operation==='chat.send'||operation==='chat.messageDelivery'?'unknown':'unavailable',
    attempts:[...previous?.attempts.slice(-8)??[],{operation,result:'failed'}]}
}

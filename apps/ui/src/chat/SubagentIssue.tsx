import {useState} from 'react'
import {t} from '../settings/text'
import {Details} from '../tabs/TabRecoveryNotice'
import type {ActionReport} from '../tabs/tabRecovery'
import {Button,Notice} from '../ui'
import {timelineCause} from './timelineRecovery'

const hints={
  failed:'agentTaskFailedHint',
  stopped:'agentTaskStoppedHint',
  unfinished:'agentTaskUnfinishedHint',
  missing:'agentTaskMissingHint',
  denied:'toolDeniedHint'
} as const

export function SubagentIssue({state,review,issue}:{state:keyof typeof hints;review?:()=>void;issue?:unknown}){
  const [details,show]=useState(false)
  const report:ActionReport={intent:'subagent',operation:'chat.task',outcome:'unavailable',
    cause:state==='missing'?'invalidSubagentTab':issue?timelineCause(issue):state,
    attempts:[{operation:'chat.task',result:'failed'}]}
  return <div className="subagent-issue" data-density="compact" data-state={state}>
    <Notice tone={state==='stopped'?'info':'warn'} actions={<>
      {review&&<Button size="sm" data-review-session onClick={review}>{t('agentTaskReview')}</Button>}
      <Button variant="ghost" size="sm" data-task-details onClick={()=>show(true)}>{t('tabDetails')}</Button>
    </>}>
      <p role="status" aria-atomic="true">{t(hints[state])}</p>
    </Notice>
    {details&&<Details issue={report} close={()=>show(false)}/>}
  </div>
}

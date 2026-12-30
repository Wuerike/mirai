import {useState} from 'react'
import {t} from '../settings/text'
import {Details} from '../tabs/TabRecoveryNotice'
import type {ActionReport} from '../tabs/tabRecovery'
import {Button,Notice} from '../ui'

type Outcome='unknown'|'unchanged'|'closing'
function guidance(cause:string,outcome?:Outcome){
  if(outcome==='closing')return 'terminalClosing'
  if(outcome==='unchanged')return 'terminalRunning'
  if(outcome==='unknown')return 'terminalCloseUnknown'
  if(cause==='invalidResponse')return 'terminalListInvalid'
  if(['unknownActivity','activityUnavailable'].includes(cause))return 'terminalActivityGone'
  if(['activityFolderUnavailable','checkoutUnavailableInThisActivity','EACCES','ENOENT'].includes(cause))return 'terminalListFolder'
  return 'terminalListUnavailable'
}

export function TerminalIssue({cause,stale,outcome,recover,busy,issue}:{
  cause:string;stale?:boolean;outcome?:Outcome;recover:()=>void;busy?:boolean;issue?:ActionReport
}){
  const [details,show]=useState(false)
  const operation=outcome?'terminal.close':'terminal.list'
  const report:ActionReport=issue??{intent:outcome?'terminalClose':'terminalList',operation,cause,
    outcome:outcome==='closing'?'unknown':outcome??'unavailable',attempts:[{operation,result:'failed'}]}
  return <div className={outcome?'terminal-close-issue':'terminal-list-issue'} data-stale={!!stale} data-outcome={outcome} data-density="compact">
    <Notice tone="warn" actions={<>
      <Button size="sm" aria-disabled={busy} aria-busy={busy} onClick={()=>{if(!busy)recover()}}>
        {t(busy?'loading':outcome==='unchanged'?'terminalReviewClose':outcome?'creationCheck':'tryAgain')}
      </Button>
      <Button variant="ghost" size="sm" onClick={()=>show(true)}>{t('tabDetails')}</Button>
    </>}>
      <p role="status" aria-atomic="true">{t(guidance(cause,outcome))}{stale&&<> {t('treeLastRead')}</>}</p>
    </Notice>
    {details&&<Details issue={report} close={()=>show(false)}/>}
  </div>
}

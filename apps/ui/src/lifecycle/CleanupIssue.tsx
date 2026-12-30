import {useState} from 'react'
import {Button,Notice,Recovery} from '../ui'
import {t} from '../settings/text'
import type {ActionReport} from '../tabs/tabRecovery'
import {Details} from '../tabs/TabRecoveryNotice'

function guidance({operation,cause,outcome}:ActionReport){
  if(cause==='cleanupInspectionFailed')return 'cleanupInspectionFailed'
  if(operation==='cleanup.policy')return 'cleanupPolicyRead'
  if(operation==='cleanup.setPolicy')return outcome==='unknown'?'cleanupPolicyUnknown':outcome==='changed'?'cleanupPolicyChanged':'cleanupPolicyFailed'
  if(outcome==='unknown')return cause==='operationInProgress'?'cleanupProcessing':'cleanupUncertain'
  if(cause==='cleanupPreserved')return 'cleanupKept'
  if(cause==='archiveStateChanged'||cause==='operationIncompatibleWithActivityState')return 'cleanupArchiveChanged'
  if(cause==='theRemovalTargetIsBusy'||cause==='theTerminalIsStillRunning'||cause==='theActivityStillHasRunningProcesses')return 'cleanupInUse'
  if(cause==='theSelectionChangedReviewThePreview')return 'cleanupSelectionChanged'
  if(operation==='cleanup.preview')return 'cleanupPreviewFailed'
  return 'cleanupNotConfirmed'
}

export function CleanupIssue({operation,cause,outcome,issue,recover,busy,current}:Pick<ActionReport,'operation'|'cause'|'outcome'>&{
  issue?:ActionReport;recover:()=>void;busy?:boolean;current?:number|null
}){
  const [details,show]=useState(false)
  const report:ActionReport=issue??{operation,cause,outcome,intent:'worktreeCleanup',attempts:[{operation,result:'failed'}]}
  return <Recovery><div className="cleanup-issue" data-operation={operation} data-outcome={outcome}>
    <Notice tone="warn" actions={<>
      <Button size="sm" aria-disabled={busy} aria-busy={busy} onClick={()=>{if(!busy)recover()}}>
        {t(busy?'loading':outcome==='unknown'||operation==='cleanup.policy'?'creationCheck':
          operation==='cleanup.setPolicy'?'cleanupReviewPolicy':'cleanupReviewFolders')}
      </Button>
      <Button variant="ghost" size="sm" onClick={()=>show(true)}>{t('tabDetails')}</Button>
    </>}>
      <p role="status" aria-atomic="true">{t(guidance(report))}
        {operation==='cleanup.setPolicy'&&outcome!=='unknown'&&current!==undefined&&<> {current===null?t('cleanupCurrentOff'):t('cleanupCurrentDays',current)}</>}
      </p>
    </Notice>
    {details&&<Details issue={report} close={()=>show(false)}/>}
  </div></Recovery>
}

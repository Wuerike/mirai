import {useState} from 'react'
import {Button,Notice,Recovery} from '../ui'
import {t} from '../settings/text'
import type {ActionReport} from '../tabs/tabRecovery'
import {Details} from '../tabs/TabRecoveryNotice'

function guidance({operation,cause,outcome}:ActionReport,dirty:boolean){
  if(outcome==='unknown')return operation==='memory.approve'?'memoryApproveUnknown':operation==='memory.dismiss'?'memoryDismissUnknown':'memoryGenerateUnknown'
  if(outcome==='changed')return dirty?'memoryConflictEdited':'memoryConflict'
  if(operation==='memory.read')return 'memoryReadUnavailable'
  if(outcome==='unavailable'){
    if(cause==='memoryLoginRequired')return 'memoryLoginHelp'
    if(cause==='memoryInterrupted')return 'memoryInterruptedHelp'
    if(cause==='memoryEmpty')return 'memoryEmptyHelp'
    if(cause==='theProviderTimedOutDuringGeneration')return 'memoryTimeoutHelp'
    return 'memoryGenerationHelp'
  }
  if(cause==='archiveStateChanged')return 'memoryArchiveChanged'
  if(operation==='memory.approve')return 'memoryApproveRefused'
  if(operation==='memory.dismiss')return 'memoryDismissRefused'
  return 'memoryGenerateRefused'
}

export function MemoryIssue({operation,cause,outcome,issue,busy,recover,dirty=false}:Pick<ActionReport,'operation'|'cause'|'outcome'>&{
  issue?:ActionReport;busy?:boolean;recover:()=>void;dirty?:boolean
}){
  const [details,show]=useState(false)
  const report:ActionReport=issue??{intent:'activityMemory',operation,cause,outcome,attempts:[{operation,result:'failed'}]}
  return <Recovery><div className="memory-issue" data-operation={operation} data-outcome={outcome}>
    <Notice tone="warn" label={t('activityMemory')} actions={<>
      <Button size="sm" aria-disabled={busy} aria-busy={busy} onClick={()=>{if(!busy)recover()}}>
        {t(busy?'loading':outcome==='changed'?dirty?'memoryReleaseEdit':'tabAccept':outcome==='unchanged'?'memoryReviewChoice':'creationCheck')}
      </Button>
      <Button variant="ghost" size="sm" onClick={()=>show(true)}>{t('tabDetails')}</Button>
    </>}>
      <p role="status" aria-atomic="true">{t(guidance(report,dirty))}</p>
    </Notice>
    {details&&<Details issue={report} close={()=>show(false)}/>}
  </div></Recovery>
}

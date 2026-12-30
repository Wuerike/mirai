import {useState} from 'react'
import {t} from '../settings/text'
import {Details} from '../tabs/TabRecoveryNotice'
import type {ActionReport} from '../tabs/tabRecovery'
import {Button,Notice,Recovery} from '../ui'

function guidance({operation,cause,outcome}:ActionReport){
  if(cause==='theActivityStillHasRunningProcesses')return 'archiveWaitProcesses'
  if(operation==='archive.state')return 'archiveStateUnavailable'
  if(operation==='archive.preview')return 'archivePreviewUnavailable'
  if(outcome==='changed')return 'archiveGenerationChanged'
  if(operation==='workspace.restore')return outcome==='unknown'?'archiveRestoreUnknown':'archiveRestoreDenied'
  if(outcome==='unknown')return 'archiveWriteUnknown'
  if(cause==='reviewTheCurrentPendingItemsAndConfirmArchiving')return 'archiveRisksChanged'
  return 'archiveWriteDenied'
}

export function ArchiveRecovery({operation,cause,outcome,recover,cancel,busy,issue}:Pick<ActionReport,'operation'|'cause'|'outcome'>&{
  recover:()=>void;cancel?:()=>void;busy?:boolean;issue?:ActionReport
}){
  const [details,show]=useState(false)
  const report:ActionReport=issue??{intent:'activityArchive',operation,cause,outcome,attempts:[{operation,result:'failed'}]}
  const retry=operation==='archive.state'||outcome==='unknown'
  const preview=operation==='archive.preview'||outcome==='unchanged'&&operation!=='workspace.restore'
  return <Recovery><div className="archive-recovery" data-operation={operation} data-outcome={outcome}>
    <Notice tone="warn" actions={<>
      <Button size="sm" aria-disabled={busy} aria-busy={busy} onClick={()=>{if(!busy)recover()}}>
        {t(busy?'loading':retry?'creationCheck':preview?'archivePreviewAgain':'tabAccept')}
      </Button>
      <Button variant="ghost" size="sm" onClick={()=>show(true)}>{t('tabDetails')}</Button>
      {preview&&cancel&&<Button size="sm" variant="ghost" disabled={busy} onClick={cancel}>{t('cancel')}</Button>}
    </>}>
      <p role="status" aria-atomic="true">{t(guidance(report))}</p>
    </Notice>
    {details&&<Details issue={report} close={()=>show(false)}/>}
  </div></Recovery>
}

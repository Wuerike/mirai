import {useState} from 'react'
import {t} from '../settings/text'
import {Details} from '../tabs/TabRecoveryNotice'
import type {ActionReport} from '../tabs/tabRecovery'
import {Button,Notice,Recovery} from '../ui'

type Props=Pick<ActionReport,'operation'|'outcome'|'cause'>&{
  recover:()=>void;busy?:boolean;stale?:boolean;issue?:ActionReport
}
function guidance({operation,outcome,cause,stale}:Props){
  const add=operation==='workspace.addProjects'
  if(outcome==='unknown')return add?'manageAddUnknown':'manageOrderUnknown'
  if(cause==='activityArchived')return 'manageArchived'
  if(cause==='unknownActivity'||cause==='activityUnavailable')return 'manageGone'
  if(operation==='workspace.projects')return stale?'manageStale':'manageRead'
  if(outcome==='changed')return add?'manageAddConflict':'manageOrderConflict'
  if(['EACCES','ENOSPC','activityFolderUnavailable'].includes(cause))return add?'manageAddDenied':'manageOrderDenied'
  return add?'manageAddFailed':'manageOrderFailed'
}

export function ManagementIssue(props:Props){
  const {operation,outcome,cause,recover,busy,issue}=props
  const [details,show]=useState(false)
  const report:ActionReport=issue??{operation,outcome,cause,intent:'projectManagement',attempts:[{operation,result:'failed'}]}
  const read=operation==='workspace.projects'
  return <Recovery><div className="management-issue" data-operation={operation} data-outcome={outcome}>
    <Notice tone="warn" actions={<>
      <Button size="sm" aria-disabled={busy} aria-busy={busy} onClick={()=>{if(!busy)recover()}}>
        {t(busy?'loadingProjects':read?'tryAgain':outcome==='unknown'?'creationCheck':'manageReview')}
      </Button>
      <Button variant="ghost" size="sm" onClick={()=>show(true)}>{t('tabDetails')}</Button>
    </>}>
      <p role="status" aria-atomic="true">{t(guidance(props))}</p>
    </Notice>
    {details&&<Details issue={report} close={()=>show(false)}/>}
  </div></Recovery>
}

import {useState} from 'react'
import {t} from '../settings/text'
import {Details} from '../tabs/TabRecoveryNotice'
import type {ActionReport} from '../tabs/tabRecovery'
import {Recovery,Button,Notice} from '../ui'
import {returnToDraft} from './saveAsRecovery'

function guidance({operation,cause,outcome}:ActionReport){
  if(outcome==='unknown')return 'saveAsUnknown'
  if(cause==='activityArchived')return 'saveAsArchived'
  if(cause==='unknownActivity')return 'saveAsActivityGone'
  if(operation==='workspace.projects')return 'saveAsAreas'
  if(cause==='treeItemChanged')return 'saveAsChangedFolder'
  if(['worktreeUnavailableInThisActivity','checkoutUnavailableInThisActivity','activityFolderUnavailable','ENOENT','ENOTDIR'].includes(cause))
    return 'saveAsFolderGone'
  if(['invalidPath','invalidFile','pathOutsideTheSelectedArea','linkOutsideTheFileTree','fileOutsideTheActivity'].includes(cause))
    return 'nameOutside'
  if(operation==='files.list')return 'closeListFailed'
  switch(cause){
    case 'draftDestinationCreated':return 'saveAsPartial'
    case 'theDraftRevisionChanged':return 'saveAsNewer'
    case 'invalidDraft':case 'theEditHasNotBeenSavedToThe':return 'saveAsDraft'
    case 'EACCES':return 'saveAsDenied'
    case 'ENOSPC':return 'nameStorageFull'
    default:return 'closeSaveAsFailed'
  }
}

export function SaveAsIssue({issue,recover,busy=false}:{issue:ActionReport;recover:()=>void;busy?:boolean}){
  const [details,show]=useState(false)
  return <Recovery><div className="save-as-issue" data-operation={issue.operation} data-outcome={issue.outcome} data-density="compact">
    <Notice tone="warn" actions={<>
      <Button size="sm" variant={issue.outcome==='unknown'?'primary':undefined} aria-disabled={busy} aria-busy={busy} onClick={()=>{if(!busy)recover()}}>
        {t(busy?'loading':issue.outcome==='unknown'?'saveAsCheck':returnToDraft(issue.cause)?'saveAsBack':
          issue.operation==='draft.saveUntitled'?'saveAsRefresh':'tryAgain')}
      </Button>
      <Button variant="ghost" size="sm" onClick={()=>show(true)}>{t('tabDetails')}</Button>
    </>}>
      <p role="alert">{t(guidance(issue))}</p>
    </Notice>
    {details&&<Details issue={issue} close={()=>show(false)}/>}
  </div></Recovery>
}

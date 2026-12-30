import {useState} from 'react'
import {t} from '../settings/text'
import {Details} from '../tabs/TabRecoveryNotice'
import type {ActionReport} from '../tabs/tabRecovery'
import {Notice,Recovery,Button} from '../ui'

function guidance({cause,outcome,operation}:ActionReport){
  if(outcome==='unknown')return cause==='operationInProgress'?'nameProcessing':'nameUnconfirmed'
  if(outcome==='changed')return 'nameItemChanged'
  if(cause==='anItemWithThatNameAlreadyExists'||cause==='EEXIST')return 'nameOccupied'
  if(cause==='invalidName')return 'nameInvalid'
  if(cause==='reservedFileName')return 'nameReserved'
  if(cause==='ENOSPC')return 'nameStorageFull'
  if(cause==='ENOENT'||cause==='ENOTDIR')return 'nameFolderGone'
  if(cause==='treeDraftPending')return 'nameHasDraft'
  if(cause==='activityArchived')return 'nameArchived'
  if(['pathOutsideTheSelectedArea','invalidPath','linkOutsideTheFileTree'].includes(cause))return 'nameOutside'
  return operation==='files.rename'?'nameRenameFailed':'nameCreateFailed'
}

export function NameIssue({operation,cause,outcome,issue,recover,cancel,busy,id,review}:Pick<ActionReport,'operation'|'cause'|'outcome'>&{
  issue?:ActionReport;recover:()=>void;cancel:()=>void;busy?:boolean;id?:string;review?:boolean
}){
  const [details,show]=useState(false)
  const report:ActionReport=issue??{operation,cause,outcome,intent:'treeName',attempts:[{operation,result:'failed'}]}
  return <Recovery><div className="tree-name-issue" data-operation={operation} data-outcome={outcome} data-density="compact">
    <Notice tone="warn" actions={<>
      <Button size="sm" aria-disabled={busy} aria-busy={busy} onClick={()=>{if(!busy)recover()}}>
        {t(busy?'loading':outcome==='unknown'?'creationCheck':outcome==='changed'?'nameReview':'nameCorrect')}
      </Button>
      <Button variant="ghost" size="sm" onClick={()=>show(true)}>{t('tabDetails')}</Button>
      {review&&outcome==='unknown'&&<Button size="sm" variant="ghost" disabled={busy} onClick={cancel}>{t('nameReview')}</Button>}
      {outcome==='unchanged'&&<Button size="sm" variant="ghost" disabled={busy} onClick={cancel}>{t('cancel')}</Button>}
    </>}>
      <p id={id} role="status" aria-atomic="true">{t(guidance(report))}</p>
    </Notice>
    {details&&<Details issue={report} close={()=>show(false)}/>}
  </div></Recovery>
}

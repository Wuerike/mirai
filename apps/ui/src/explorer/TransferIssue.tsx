import type {Target} from '@mirai/contracts'
import {useState} from 'react'
import {pendingInFolder} from '../files/editorDrafts'
import {t} from '../settings/text'
import {Details} from '../tabs/TabRecoveryNotice'
import type {ActionReport} from '../tabs/tabRecovery'
import {Button,Notice,Recovery} from '../ui'
import {transferController} from './transferRecovery'

const managers=new Map<string,ReturnType<typeof transferController>>()
export function transfersFor(target:Target){
  const key=JSON.stringify([target.environmentId,target.workspaceId])
  let manager=managers.get(key)
  if(!manager){
    manager=transferController(request=>window.mirai!.command(request),pendingInFolder)
    managers.set(key,manager)
  }
  return manager
}

function guidance({operation,cause,outcome}:ActionReport){
  if(operation==='mirai:clipboardFiles')return 'transferClipboard'
  if(operation==='clipboard.writeText')return 'transferCopyPath'
  if(operation==='editor.open')return outcome==='unknown'?'projectEditorUnknown':cause==='vsCodeWasNotFoundInTheActivity'?'projectEditorMissing':'rootEditorFailed'
  if(operation==='files.reveal')return outcome==='unknown'?'rootRevealUnknown':'rootRevealFailed'
  if(outcome==='unknown')return 'transferUnknown'
  if(cause==='theCopyChangedAfterCreationUndoWasCancelled')return 'trashChangedCopy'
  if(cause==='theFileChangedAfterCreationUndoWasCancelled')return 'trashChangedFile'
  if(cause==='theFolderChangedAfterCreationUndoWasCancelled')return 'trashChangedFolder'
  if(cause==='systemTrashIsUnavailableGio')return 'trashSystem'
  if(cause==='couldNotMoveToTrash')return 'trashNotMoved'
  if(cause==='treeDraftPending')return 'transferDraft'
  if(outcome==='changed')return 'transferChanged'
  if(cause==='EACCES')return 'transferAccess'
  if(cause==='ENOSPC')return 'transferFull'
  if(cause==='transferScope')return 'crossRootMoveHint'
  if(cause==='cannotCopyAFolderIntoItself'||cause==='cannotMoveAFolderIntoItself')return 'transferInside'
  if(cause==='isALinkAndCannotBePasted'||cause==='linkOutsideTheFileTree')return 'transferLink'
  if(cause==='anItemWithThatNameAlreadyExists'||cause==='EEXIST')return 'transferOccupied'
  if(cause==='activityArchived')return 'transferArchived'
  if(operation==='tree.undo'||operation==='tree.redo')return 'transferHistory'
  if(operation==='files.duplicate')return 'transferDuplicate'
  return operation==='files.move'?'transferMove':'transferCopy'
}
export function TransferIssue({operation,cause,outcome,done,total,recover,cancel,issue,busy,verify,review}:Pick<ActionReport,'operation'|'cause'|'outcome'>&{
  done?:number;total?:number;issue?:ActionReport;busy?:boolean;recover:()=>void;cancel:()=>void;verify?:()=>void;review?:()=>void
}){
  const [details,show]=useState(false)
  const report:ActionReport=issue??{operation,cause,outcome,intent:'treeTransfer',attempts:[{operation,result:'failed'}]}
  const check=!!verify||!issue&&outcome==='unknown'
  return <Recovery><div className="transfer-issue" data-operation={operation} data-outcome={outcome} data-density="compact">
    <Notice tone="warn" actions={<>
      <Button size="sm" aria-busy={busy} aria-disabled={busy} onClick={()=>{if(!busy)recover()}}>
        {t(busy?'loading':check?'creationCheck':operation==='editor.open'||operation==='files.reveal'?'projectEditorChecked':'transferReview')}
      </Button>
      <Button variant="ghost" size="sm" onClick={()=>show(true)}>{t('tabDetails')}</Button>
      {review&&<Button size="sm" variant="ghost" disabled={busy} onClick={cancel}>{t('transferReview')}</Button>}
    </>}>
      <p role="status" aria-atomic="true">{done&&total?<>{t(operation==='tree.undo'?'transferPartialUndo':'transferPartial',done,total)} {cause==='ENOSPC'&&t('transferFreeSpace')}</>:t(guidance(report))}</p>
    </Notice>
    {details&&<Details issue={report} close={()=>show(false)}/>}
  </div></Recovery>
}

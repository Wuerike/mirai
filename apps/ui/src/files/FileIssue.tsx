import {useState} from 'react'
import {t} from '../settings/text'
import {Details} from '../tabs/TabRecoveryNotice'
import type {ActionReport} from '../tabs/tabRecovery'
import {Button,Notice,Recovery} from '../ui'
import type {FileOperation,FileProblem} from './fileRecovery'

function guidance(operation:FileOperation,cause:string,state:FileProblem['state'],hasText:boolean,untitled:boolean){
  if(operation==='editor.load')return 'codeStartupFailed'
  if(operation==='editor.language')return 'codeGrammarFailed'
  if(untitled){
    if(cause==='activityArchived')return 'documentArchived'
    if(cause==='ENOSPC')return 'documentStorage'
    if(cause==='theDraftRevisionChanged')return 'codeUntitledChanged'
    if(operation==='draft.read')return 'codeUntitledRead'
    return 'codeUntitledWrite'
  }
  if(operation==='files.hold')return 'documentReserve'
  if(operation==='files.release')return 'documentRelease'
  if(operation==='files.watch')return 'documentWatch'
  if(operation==='files.reveal')return state==='unknown'?'rootRevealUnknown':'rootRevealFailed'
  if(state==='missing')return hasText?'fileMissingOpen':'fileMissing'
  if(cause==='theDraftRevisionChanged')return 'documentRevision'
  if(state==='conflict')return cause==='binaryFile'?'documentBinaryConflict':'documentConflict'
  if(cause==='activityArchived')return 'documentArchived'
  if(cause==='ENOSPC')return 'documentStorage'
  if(operation==='draft.save')return 'documentSave'
  if(operation==='draft.put')return 'documentDraft'
  if(cause==='fileTooLargeForTheEditorMb'||cause==='fileTooLargeToPreviewMb')return 'documentLarge'
  if(['pathOutsideTheSelectedArea','linkOutsideTheFileTree','fileOutsideTheActivity','invalidFile','invalidPath','selectARegularFile'].includes(cause))return 'documentPath'
  if(['worktreeUnavailableInThisActivity','checkoutUnavailableInThisActivity','activityFolderUnavailable'].includes(cause))return 'documentFolder'
  if(['serviceDisconnected','ETIMEDOUT','environmentUnavailable','ECONNRESET'].includes(cause))return 'documentConnection'
  return 'documentRead'
}

export function FileIssue({local=false,actionRef,operation,cause,state='failed',recover,busy,hasText=false,issue,untitled=false}:{actionRef?:React.Ref<HTMLButtonElement>;local?:boolean;
  operation:FileOperation;cause:string;untitled?:boolean;recover:()=>void;busy?:boolean;hasText?:boolean;state?:FileProblem['state'];issue?:ActionReport
}){
  const [details,show]=useState(false)
  const report:ActionReport=issue??{intent:'fileDocument',operation,cause,
    outcome:state==='unknown'?'unknown':state==='conflict'?'changed':'unavailable',attempts:[{operation,result:'failed'}]}
  const label=operation==='files.reveal'&&state==='unknown'?'projectEditorChecked':
    state==='unknown'||state==='missing'||state==='conflict'?'creationCheck':'tryAgain'
  return <Recovery local={local}><div className="file-error file-issue" data-operation={operation} data-untitled={untitled} data-state={state} data-has-text={hasText} data-density="compact">
    <Notice tone="warn" actions={<>
      <Button ref={actionRef} size="sm" aria-busy={busy} aria-disabled={busy} onClick={()=>{if(!busy)recover()}}>{t(busy?'loading':label)}</Button>
      <Button variant="ghost" size="sm" onClick={()=>show(true)}>{t('tabDetails')}</Button>
    </>}>
      <p role="status" aria-atomic="true">{t(guidance(operation,cause,state,hasText,untitled))}
        {state==='missing'&&<> {t(hasText?'documentMissingCopy':'documentMissingCheck')}</>}
        {untitled&&cause==='EACCES'&&<> {t('codeDraftAccess')}</>}
        {untitled&&['serviceDisconnected','ETIMEDOUT','environmentUnavailable','ECONNRESET'].includes(cause)&&<> {t('codeDraftOffline')}</>}
        {!untitled&&cause==='EACCES'&&(operation==='draft.put'||operation==='draft.save')&&<> {t('documentAccess')}</>}
      </p>
    </Notice>
    {details&&<Details issue={report} close={()=>show(false)}/>}
  </div></Recovery>
}

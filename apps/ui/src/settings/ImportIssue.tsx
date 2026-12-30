import {useState} from 'react'
import {Details} from '../tabs/TabRecoveryNotice'
import type {ActionReport} from '../tabs/tabRecovery'
import {Recovery,Button,Notice} from '../ui'
import {t} from './text'
import type {ImportKind} from './importRecovery'

export function ImportIssue({actionRef,issue,recover,kind='apply',busy=false,position}:{actionRef?:React.Ref<HTMLButtonElement>;issue:ActionReport;recover:()=>void;kind?:ImportKind;busy?:boolean;position?:[number,number]}){
 const [details,show]=useState(false)
 const verify=issue.outcome==='unknown'
 const choose=kind==='syntax'||kind==='shape'
 const hint=kind==='syntax'?t('importSyntax',...(position??[1,1])):kind==='shape'?t('importShape'):
  kind==='read'?t('importRead'):kind==='preview'?t('importPreviewFailed'):
   t(verify?'importVerify':issue.outcome==='changed'?'settingsSaveChanged':issue.cause==='EACCES'?'settingsSaveDenied':
   issue.cause==='ENOSPC'?'settingsSaveFull':kind==='undo'?'importUndoFailed':'importApplyFailed')
 return <Recovery><div className="import-issue save-failure settings-issue" data-kind={kind} data-operation={issue.operation} data-outcome={issue.outcome}>
  <Notice tone="warn" actions={<>
    <Button ref={actionRef} size="sm" aria-disabled={busy} onClick={()=>{if(!busy)recover()}}>{t(busy?'loading':choose?'importChoose':verify?'composerCheck':'tryAgain')}</Button>
    <Button variant="ghost" size="sm" onClick={()=>show(true)}>{t('tabDetails')}</Button>
  </>}>
   <span role="alert">{hint}</span>
  </Notice>
  {details&&<Details stage="import" issue={issue} close={()=>show(false)}/>}
 </div></Recovery>
}

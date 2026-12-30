import {useState} from 'react'
import {Details} from '../tabs/TabRecoveryNotice'
import type {ActionReport} from '../tabs/tabRecovery'
import {Button,Notice,Recovery} from '../ui'
import {t} from './text'
import type {ExportKind} from './exportRecovery'

export function ExportIssue({issue,recover,kind='save',busy=false,dismiss}:{
 issue:ActionReport;recover:()=>void;kind?:ExportKind;busy?:boolean;dismiss?:()=>void
}){
 const [details,show]=useState(false)
 const verify=issue.outcome==='unknown',changed=issue.outcome==='changed',review=changed&&kind==='save'
 const hint=kind==='read'?(changed?'exportSourceChanged':'exportReadFailed'):kind==='preview'?'exportPreviewFailed':
  verify?'exportVerify':changed?'exportFileChanged':issue.cause==='ENOSPC'?'exportFull':issue.cause==='EACCES'?'exportDenied':
  issue.cause==='invalidContent'?'exportInvalid':'exportFailed'
 return <Recovery><div className="export-issue save-failure settings-issue" data-kind={kind} data-operation={issue.operation} data-outcome={issue.outcome}>
  <Notice tone="warn" actions={<>
    <Button size="sm" aria-disabled={busy} onClick={()=>{if(!busy)recover()}}>{t(busy?'loading':verify?'composerCheck':review?'close':kind==='save'?'tryAgain':'refresh')}</Button>
    <Button variant="ghost" size="sm" onClick={()=>show(true)}>{t('tabDetails')}</Button>
    {dismiss&&!review&&<Button size="sm" disabled={busy} onClick={dismiss}>{t('close')}</Button>}
  </>}>
   <span role="alert">{t(hint)}</span>
  </Notice>
  {details&&<Details issue={issue} close={()=>show(false)}/>}
 </div></Recovery>
}

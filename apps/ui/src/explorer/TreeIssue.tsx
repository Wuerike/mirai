import {useState} from 'react'
import {t} from '../settings/text'
import {Details} from '../tabs/TabRecoveryNotice'
import type {ActionReport} from '../tabs/tabRecovery'
import {Button,Notice,Recovery} from '../ui'

function guidance({operation,cause}:ActionReport){
  if(operation==='draft.read')return 'treeCheckDraft'
  if(operation==='git.status')return 'treeCheckDeletion'
  if(operation==='files.watch')return 'treeWatchLost'
  if(['pathOutsideTheSelectedArea','linkOutsideTheFileTree','theActivityFolderIdentityChanged','theActivityPathChanged','invalidPath'].includes(cause))return 'treeCheckLocation'
  if(['checkoutUnavailableInThisActivity','checkoutUnavailable','worktreeUnavailableInThisActivity'].includes(cause))return 'treeCheckWorktree'
  if(['environmentUnavailable','serviceDisconnected','ETIMEDOUT','ECONNRESET'].includes(cause))return 'treeCheckConnection'
  if(['ENOENT','noLongerExists','ENOTDIR'].includes(cause))return 'treeFolderGone'
  return 'treeCheckAccess'
}

export function TreeIssue({operation,cause,issue,folder,recover,busy,stale,cancel}:Pick<ActionReport,'operation'|'cause'>&{
  issue?:ActionReport;folder?:string;recover:()=>void;busy?:boolean;stale?:boolean;cancel?:()=>void
}){
  const [details,show]=useState(false)
  const report:ActionReport=issue??{operation,cause,intent:'treeRead',outcome:'unavailable',attempts:[{operation,result:'failed'}]}
  return <Recovery><div className="tree-issue" data-operation={operation} data-scope={folder?'folder':'root'} data-stale={!!stale} data-density="compact">
    <Notice tone="warn" actions={<>
      <Button size="sm" aria-disabled={busy} aria-busy={busy} onClick={()=>{if(!busy)recover()}}>{t(busy?'loading':'tryAgain')}</Button>
      <Button variant="ghost" size="sm" onClick={()=>show(true)}>{t('tabDetails')}</Button>
      {cancel&&<Button size="sm" variant="ghost" disabled={busy} onClick={cancel}>{t('cancel')}</Button>}
    </>}>
      <p role="status" aria-atomic="true">{folder&&<strong>{folder} · </strong>}{t(guidance(report))}{stale&&<> {t('treeLastRead')}</>}</p>
    </Notice>
    {details&&<Details issue={report} close={()=>show(false)}/>}
  </div></Recovery>
}

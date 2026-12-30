import {useState} from 'react'
import {t} from '../settings/text'
import {Details} from '../tabs/TabRecoveryNotice'
import {Button,Notice,Recovery} from '../ui'

function guidance(cause:string){
  if(['ENOENT','noLongerExists','ENOTDIR'].includes(cause))return 'treeFolderGone'
  if(['environmentUnavailable','serviceDisconnected','ETIMEDOUT','ECONNRESET'].includes(cause))return 'treeCheckConnection'
  if(['checkoutUnavailableInThisActivity','checkoutUnavailable','worktreeUnavailableInThisActivity'].includes(cause))return 'treeCheckWorktree'
  if(['pathOutsideTheSelectedArea','linkOutsideTheFileTree','theActivityFolderIdentityChanged','theActivityPathChanged','invalidPath'].includes(cause))return 'treeCheckLocation'
  if(cause==='invalidResponse')return 'searchInvalid'
  return 'searchDenied'
}

export function SearchIssue({cause,recover,inaccessible,busy,stale}:{
  cause:string;recover:()=>void;inaccessible?:number;busy?:boolean;stale?:boolean
}){
  const [details,show]=useState(false)
  return <Recovery><div className="tree-issue search-issue" data-state={inaccessible?'partial':'failed'} data-partial={!!inaccessible} data-stale={!!stale} data-density="compact">
    <Notice tone="warn" actions={<>
      <Button size="sm" aria-disabled={busy} aria-busy={busy} onClick={()=>{if(!busy)recover()}}>{t(busy?'searching':'tryAgain')}</Button>
      <Button variant="ghost" size="sm" onClick={()=>show(true)}>{t('tabDetails')}</Button>
    </>}>
      <p role="status" aria-atomic="true">{stale&&<>{t('treeLastRead')} </>}{inaccessible?t(inaccessible===1?'searchPartialOne':'searchPartial',inaccessible):t(guidance(cause))}</p>
    </Notice>
    {details&&<Details issue={{operation:'files.list',cause,intent:'treeSearch',outcome:'unavailable',attempts:[{operation:'files.list',result:'failed'}]}} close={()=>show(false)}/>}
  </div></Recovery>
}

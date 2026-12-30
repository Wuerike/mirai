import {useState} from 'react'
import {t} from '../settings/text'
import {Details} from '../tabs/TabRecoveryNotice'
import type {ActionReport} from '../tabs/tabRecovery'
import {Recovery,Button,Notice} from '../ui'
import type {Missing} from './checksRecovery'

function hint(cause:string){
  switch(cause){
    case 'githubSignIn':return 'checksLogin'
    case 'installTheGithubCliGhToSeePull':return 'checksCli'
    case 'theOriginRemoteIsNotOnGithub':return 'checksRemote'
    case 'githubOriginMissing':return 'checksOrigin'
    case 'githubRateLimit':return 'checksRate'
    case 'projectPullsDenied':return 'checksPermission'
    case 'treeItemChanged':return 'checksChanged'
    case 'invalidResponse':return 'checksInvalid'
    case 'checkoutUnavailable':
    case 'checkoutUnavailableInThisActivity':
    case 'ENOENT':
    case 'EACCES':return 'checksCheckout'
    default:return 'checksRetry'
  }
}

export function ChecksIssue({issue,recover,project,busy=false,stale=false,missing=[]}:{
  issue:ActionReport;recover:()=>void;project:()=>void;busy?:boolean;stale?:boolean;missing?:Missing[]
}){
  const [details,show]=useState(false)
  const {operation,cause}=issue
  const setup=cause==='theOriginRemoteIsNotOnGithub'||cause==='githubOriginMissing'
  return <Recovery><div className="checks-issue" data-operation={operation} data-cause={cause} data-stale={stale} data-partial={!!missing.length} data-density="compact">
    <Notice tone="warn" actions={<>
      <Button size="sm" aria-disabled={busy} aria-busy={busy} onClick={()=>{if(!busy)recover()}}>{t(busy?'loading':'tryAgain')}</Button>
      <Button variant="ghost" size="sm" onClick={()=>show(true)}>{t('tabDetails')}</Button>
      {setup&&<Button size="sm" onClick={project}>{t('viewProjectSetup')}</Button>}
    </>}>
      <p role="status" aria-atomic="true">
        {stale&&t('checksStale')+' '}
        {missing.includes('checks')&&t('checksIncomplete')+' '}
        {missing.includes('reviews')&&t('checksNoReviews')+' '}
        {missing.includes('comments')&&t('checksNoComments')+' '}
        {t(hint(cause))}
      </p>
    </Notice>
    {details&&<Details issue={issue} close={()=>show(false)}/>}
  </div></Recovery>
}

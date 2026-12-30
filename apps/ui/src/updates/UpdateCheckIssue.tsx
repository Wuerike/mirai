import {useState} from 'react'
import {Details} from '../tabs/TabRecoveryNotice'
import type {ActionReport} from '../tabs/tabRecovery'
import {Button,Notice} from '../ui'
import {t} from '../settings/text'
import {locale} from '../settings/locale'
import {updateCheckError} from './model'

export function UpdateCheckIssue({actionRef,issue,recover,busy=false,limited=false,retryAt}:{actionRef?:React.Ref<HTMLButtonElement>;
 issue:ActionReport;recover:()=>void;busy?:boolean;limited?:boolean;retryAt?:number
}){
 const [details,show]=useState(false)
 const {cause,operation}=issue
 const kind=operation==='mirai:updates:snapshot'?'snapshot':operation==='mirai:updates:subscribe'?'subscribe':'check'
 const hint=kind==='snapshot'?t('updateSnapshotError'):kind==='subscribe'?t('updateSubscriptionError'):
  cause==='unavailable'?t('updateNoPackage'):
   cause==='certificate'||cause==='rate-limit'||cause==='network'||cause==='response'?
    updateCheckError({checkFailure:cause,retryAt},locale()):t('updateCheckUnconfirmed')
 return <div className="update-check-issue save-failure settings-issue" data-kind={kind} data-operation={operation} data-cause={cause}>
  <Notice tone="warn" actions={<>
    <Button ref={actionRef} data-panel-focus size="sm" disabled={limited||busy} onClick={recover}>{t(busy?'loading':'tryAgain')}</Button>
    <Button variant="ghost" size="sm" onClick={()=>show(true)}>{t('tabDetails')}</Button>
  </>}>
   <span role="alert">{hint}</span>
  </Notice>
  {details&&<Details issue={issue} close={()=>show(false)}/>}
 </div>
}

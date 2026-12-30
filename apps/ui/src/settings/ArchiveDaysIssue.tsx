import {maxArchiveDays} from '@mirai/contracts'
import {Button,Notice} from '../ui'
import {t} from './text'

export function ArchiveDaysIssue({kind,days,restore,review,tooLong=false,busy=false}:{
 kind:'invalid'|'changed'|'repair';days:number;tooLong?:boolean;restore:()=>void;review?:()=>void;busy?:boolean
}){
 return <div className="archive-days-issue save-failure settings-issue" data-kind={kind}>
  <Notice tone="warn" actions={<>
    <Button size="sm" disabled={busy} data-repair-preference={kind==='repair'||undefined} onClick={restore}>
     {t(kind==='repair'?'archiveDaysApply':'archiveDaysRestore',String(days))}
    </Button>
    {kind==='changed'&&review&&<Button size="sm" onClick={review}>{t('archiveDaysReview')}</Button>}
  </>}>
   <span role="alert">{kind==='changed'?t('archiveDaysChanged'):kind==='repair'?t('archiveDaysRepair'):tooLong?t('archiveDaysTooLong',maxArchiveDays()):t('invalidDeletionPeriod')}</span>
  </Notice>
  </div>
}

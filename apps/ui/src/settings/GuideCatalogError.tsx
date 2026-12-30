import {useState} from 'react'
import {Details} from '../tabs/TabRecoveryNotice'
import type {ActionReport} from '../tabs/tabRecovery'
import {Notice,Recovery,Button} from '../ui'
import {t} from './text'

export function GuideCatalogError({issue,retry,busy=false}:{issue:ActionReport;retry:()=>void;busy?:boolean}){
  const [details,show]=useState(false)
  return <Recovery><div className="save-failure guide-catalog-error">
    <Notice tone="warn" actions={<>
      <Button size="sm" loading={busy} onClick={retry}>{t('tryAgain')}</Button>
    <Button variant="ghost" size="sm" onClick={()=>show(true)}>{t('tabDetails')}</Button>
    </>}>
      <span role="status">{t('guideCatalogFailure')}</span>
    </Notice>
    {details&&<Details issue={issue} close={()=>show(false)}/>}
  </div></Recovery>
}

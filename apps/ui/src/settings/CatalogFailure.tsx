import {useState} from 'react'
import {Details} from '../tabs/TabRecoveryNotice'
import type {ActionReport} from '../tabs/tabRecovery'
import {Notice,Recovery,Button} from '../ui'
import {t} from './text'

export function CatalogFailure({issue,retry,effort=false,busy=false,settings=false}:{settings?:boolean;issue:ActionReport;retry:()=>void;effort?:boolean;busy?:boolean}){
  const [details,show]=useState(false)
  return <Recovery><div className={'save-failure guide-'+(effort?'effort':'model')+'-error'}>
    <Notice tone="warn" actions={<>
      <Button size="sm" loading={busy} onClick={retry}>{t('tryAgain')}</Button>
    <Button variant="ghost" size="sm" onClick={()=>show(true)}>{t('tabDetails')}</Button>
    </>}>
      <span role="status">{t(effort?'pickerEffortUnavailable':'defaultModelCatalogError')} {t(issue.cause==='signIn'?'catalogLoginHint':'catalogPreservedHint')}</span>
    </Notice>
    {details&&<Details issue={settings?{...issue,intent:'settings'}:issue} close={()=>show(false)}/>}
  </div></Recovery>
}

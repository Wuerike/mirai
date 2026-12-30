import {useLayoutEffect,useRef,useState} from 'react'
import {serviceHint} from './serviceRecovery'
import {t} from './settings/text'
import {Details} from './tabs/TabRecoveryNotice'
import type {ActionReport} from './tabs/tabRecovery'
import {Button,Notice,Recovery} from './ui'

export function ServiceRecoveryNotice({issue,retry,busy=false,current=false,environment}:{environment:string;
  issue:ActionReport;retry:()=>void;busy?:boolean;current?:boolean
}){
  const [details,show]=useState(false)
  const check=useRef<HTMLButtonElement>(null)
  const restore=useRef<ActionReport|null>(null)
  useLayoutEffect(()=>{
    if(!busy&&restore.current&&restore.current!==issue){
      restore.current=null
      if(document.activeElement===document.body)check.current?.focus({preventScroll:true})
    }
  },[busy,issue])
  return <Recovery><div className="service-recovery" data-current={current}>
    <Notice tone="warn" title={t(current?'serviceCurrentOffline':'serviceOtherOffline',environment)} actions={<>
      <Button ref={check} loading={busy} onClick={()=>{
        restore.current=document.activeElement===check.current?issue:null
        retry()
      }}>{t('serviceCheck')}</Button>
      <Button variant="ghost" onClick={()=>show(true)}>{t('tabDetails')}</Button>
    </>}>
      <p role="status" aria-atomic="true">{t(serviceHint(issue.cause))}</p>
    </Notice>
    {details&&<Details issue={issue} close={()=>show(false)}/>}
  </div></Recovery>
}

import {serviceHint} from './serviceRecovery'
import {useState} from 'react'
import type {ActionReport} from './tabs/tabRecovery'
import {Details} from './tabs/TabRecoveryNotice'
import { MiraiMark, Button,EmptyState,Notice } from './ui'
import { t } from './settings/text'

export function Home({onActivity,onProjects}:{onActivity:()=>void;onProjects:()=>void}) {
  return <section className="home" aria-labelledby="home-title">
    <h1 id="home-title"><MiraiMark size={48}/>Mirai</h1>
    <p className="home-lede">{t('activityDescription')}</p>
    <div className="actions">
      <Button variant="primary" onClick={onActivity}>{t('startAnActivity')}</Button>
      <Button variant="ghost" onClick={onProjects}>{t('registerProjects')}</Button>
    </div>
  </section>
}

export function StartupOffline({retry,busy=false,guide=false,issue}:{
  retry:()=>void;busy?:boolean;guide?:boolean;issue?:ActionReport
}){
  const [details,show]=useState(false)
  const actions=<>
    <Button variant="primary" loading={busy} onClick={retry}>{t('tryAgain')}</Button>
    {issue&&<Button variant="ghost" onClick={()=>show(true)}>{t('tabDetails')}</Button>}
  </>
  return <>
    {guide?<div className="startup-guide-offline">
      <Notice tone="warn" actions={actions}><p role="status">{t('firstUseEnvironmentUnavailable')}</p></Notice>
    </div>:<div className="startup-offline">
      <EmptyState title={t('serviceDisconnected')} actions={actions}>
        <p role="status">{t(issue?.operation==='desktop.subscribe'?serviceHint(issue.cause):'startupServiceHint')}</p>
      </EmptyState>
    </div>}
    {details&&issue&&<Details issue={issue} close={()=>show(false)}/>}
  </>
}

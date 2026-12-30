import {useState} from 'react'
import {t} from '../settings/text'
import {Details} from '../tabs/TabRecoveryNotice'
import type {ActionReport} from '../tabs/tabRecovery'
import {Button,Notice,Recovery} from '../ui'

export function ProjectCatalogIssue({issue,stage,retry,busy}:{
  issue:ActionReport;stage:'initial'|'stale'|'registered';retry:()=>void;busy?:boolean
}){
  const [details,show]=useState(false)
  return <Recovery local={stage==='initial'}><div className="project-catalog-issue" data-stage={stage}>
    <Notice tone={stage==='initial'?'error':'warn'} label={t('projects')} actions={<>
      <Button size="sm" aria-disabled={busy} aria-busy={busy} onClick={()=>{if(!busy)retry()}}>
        {t(busy?'loadingProjects':'tryAgain')}
      </Button>
      <Button variant="ghost" size="sm" onClick={()=>show(true)}>{t('tabDetails')}</Button>
    </>}>
      <p role="status" aria-atomic="true">{t(stage==='registered'?'projectCatalogRegistered':stage==='stale'?'projectCatalogStale':'projectCatalogInitial')}</p>
    </Notice>
    {details&&<Details issue={issue} close={()=>show(false)}/>}
  </div></Recovery>
}

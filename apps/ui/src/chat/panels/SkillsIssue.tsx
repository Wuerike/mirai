import {useState} from 'react'
import {t} from '../../settings/text'
import {Details} from '../../tabs/TabRecoveryNotice'
import type {ActionReport} from '../../tabs/tabRecovery'
import {Button,Notice,Recovery} from '../../ui'

function hint({operation,cause}:ActionReport,stale:boolean,partial:number){
  if(operation==='clipboard.writeText')return t('skillsCopyFailed')
  if(stale)return t('skillsListOld')
  if(partial)return t(partial===1?'skillsPartialOne':'skillsPartialMany',partial)
  if(cause==='agentNativeCommandContextChanged'||cause==='invalidResponse')return t('skillsInvalid')
  if(cause==='codexSessionUnavailable'||cause==='sessionUnavailable'||cause==='codexComposerUnavailable')return t('skillsUnavailable')
  if(cause==='EACCES')return t('skillsAccess')
  return t(operation==='chat.commands'?'skillsCommandsFailed':'suggestSkillsFailed')
}
export function SkillsIssue({issue,recover,stale=false,busy=false,partial=0}:{
  issue:ActionReport;recover:()=>void;stale?:boolean;busy?:boolean;partial?:number
}){
  const [details,show]=useState(false)
  return <Recovery><div className="skills-issue" data-stale={stale} data-partial={partial>0} data-operation={issue.operation} data-cause={issue.cause}>
    <Notice tone="warn" actions={<>
      <Button size="sm" aria-disabled={busy} aria-busy={busy} onClick={()=>{if(!busy)recover()}}>
        {t(busy?'loading':'tryAgain')}
      </Button>
      <Button variant="ghost" size="sm" onClick={()=>show(true)}>{t('tabDetails')}</Button>
    </>}>
     <span role="status" aria-atomic="true">{hint(issue,stale,partial)}</span>
    </Notice>
    {details&&<Details issue={issue} close={()=>show(false)}/>}
  </div></Recovery>
}

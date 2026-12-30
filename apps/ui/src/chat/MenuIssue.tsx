import {useState} from 'react'
import {t} from '../settings/text'
import {Details} from '../tabs/TabRecoveryNotice'
import type {ActionReport} from '../tabs/tabRecovery'
import {Button,Notice} from '../ui'
import type {MenuOperation} from './suggestionRecovery'

function hint(operation:MenuOperation,cause:string,partial:boolean){
  if(operation==='workspace.projects')return 'suggestProjectsFailed'
  if(operation==='terminal.list')return 'suggestTerminalsFailed'
  if(operation==='chat.commands')return cause==='agentNativeCommandContextChanged'?'suggestCommandsChanged':'suggestCommandsFailed'
  if(operation==='chat.codexComposer')return partial?'suggestSkillsPartial':'suggestSkillsFailed'
  if(partial)return 'suggestFilesPartial'
  return cause==='EACCES'?'suggestFilesDenied':'suggestFilesFailed'
}

export function MenuIssue({operation,cause,partial=false,recover,attempts=1,project}:{
  operation:MenuOperation;cause:string;partial?:boolean;recover:()=>void;attempts?:number;project?:string
}){
  const [details,show]=useState(false)
  const issue:ActionReport={intent:'suggestions',operation,cause,outcome:'unavailable',
    attempts:Array.from({length:Math.min(9,attempts)},()=>({operation,result:'failed'}))}
  return <div className="suggestion-issue" data-density="compact" data-operation={operation} data-cause={cause} data-partial={partial}>
    <Notice tone="warn" actions={<>
      <Button size="sm" onClick={recover}>{t('tryAgain')}</Button>
      <Button variant="ghost" size="sm" data-suggestion-details onClick={()=>show(true)}>{t('tabDetails')}</Button>
    </>}>
      <p role="status" aria-atomic="true">{project&&<b>{project}. </b>}{t(hint(operation,cause,partial))}</p>
    </Notice>
    {details&&<Details issue={issue} close={()=>show(false)}/>}
  </div>
}

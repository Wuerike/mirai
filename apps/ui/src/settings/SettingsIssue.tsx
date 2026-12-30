import {useState} from 'react'
import {Button,Notice,Recovery} from '../ui'
import {Details} from '../tabs/TabRecoveryNotice'
import type {ActionReport} from '../tabs/tabRecovery'
import {t} from './text'
import {archiveField} from './archiveField'

type Place='field'|'page'|'reset'|'diagnostic'
function preferenceStage(place:Place,field?:string){
  if(place==='reset')return place
  if(field===archiveField)return 'archiveDays'
  if(field==='editor.fontSize'||field==='editor.fontFamily')return 'editorFont'
  if(field==='terminal.integrated.fontSize'||field==='terminal.integrated.fontFamily')return 'terminalFont'
  return place
}

function hint({operation,cause,outcome}:ActionReport,place:Place){
  if(place==='reset')return outcome==='unknown'?'settingsResetCheck':outcome==='changed'?'settingsResetChanged':'settingsResetDenied'
  if(operation==='preferences:open')return 'settingsReadInvalid'
  if(outcome==='unknown')return 'settingsSaveCheck'
  if(outcome==='changed')return 'settingsSaveChanged'
  if(cause==='EACCES')return 'settingsSaveDenied'
  if(cause==='ENOSPC')return 'settingsSaveFull'
  return 'settingsSaveRetry'
}

export function SettingsIssue({issue,recover,place='page',field,busy=false,title,review=false,dismiss,stage}:{
  issue:ActionReport;recover:()=>void;place?:Place;stage?:'appearance';field?:string;busy?:boolean;title?:string;review?:boolean;dismiss?:()=>void
}){
  const [details,show]=useState(false)
  const verify=issue.outcome==='unknown'&&issue.operation!=='preferences:open'
  return <Recovery><div className="save-failure settings-issue" data-place={place} data-operation={issue.operation}
    data-outcome={issue.outcome} data-cause={issue.cause} data-reset-failure={place==='reset'||undefined}>
    <Notice tone="warn" actions={<>
      <Button size="sm" aria-disabled={busy} aria-busy={busy} onClick={event=>{
        if(busy)return
        const page=event.currentTarget.closest('.settings-detail')??document.querySelector('.settings-detail')
        recover()
        requestAnimationFrame(()=>{
          if(document.activeElement!==document.body)return
          const control=field&&document.getElementById(field)
          if(control)control.focus()
          else page?.querySelector<HTMLElement>('.settings-issue button, .settings-row :is(input,select,button):enabled')?.focus()
        })
      }}>{t(busy?'loading':verify?'composerCheck':review?'settingsResetReview':'tryAgain')}</Button>
      <Button variant="ghost" size="sm" onClick={()=>show(true)}>{t('tabDetails')}</Button>
      {dismiss&&<Button size="sm" disabled={busy} onClick={dismiss}>{t('cancel')}</Button>}
    </>}>
     <span role="alert" aria-atomic="true">{title&&<strong>{title} · </strong>}{t(hint(issue,place))}</span>
    </Notice>
    {details&&<Details stage={stage??preferenceStage(place,field)} issue={issue} close={()=>show(false)}/>}
  </div></Recovery>
}

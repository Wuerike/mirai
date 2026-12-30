import {useState} from 'react'
import {Details} from '../tabs/TabRecoveryNotice'
import type {ActionReport} from '../tabs/tabRecovery'
import {Button,Notice,Textarea} from '../ui'
import {t} from '../settings/text'

function hint({cause,outcome}:ActionReport,gone:boolean,question:boolean){
  if(question){
    if(outcome==='unknown')return 'answerUnknown'
    if(cause==='thisRequestExpired')return 'answerExpired'
    if(cause==='thisRequestWasAlreadyAnswered')return 'answerChanged'
    if(gone)return 'answerGone'
    if(cause==='answerAllQuestions')return 'questionRequired'
    if(cause==='invalidAnswer'||cause==='invalidChoice')return 'answerInvalid'
    if(cause==='ENOSPC')return 'tabDiskFull'
    return 'answerRefused'
  }
  if(outcome==='unknown')return 'responseUnknown'
  if(cause==='thisRequestExpired')return 'responseExpired'
  if(cause==='thisRequestWasAlreadyAnswered')return 'responseChanged'
  if(gone)return 'responseGone'
  if(cause==='invalidDecision'||cause==='invalidChoice')return 'responseInvalidDecision'
  if(cause==='EACCES')return 'responseDenied'
  if(cause==='ENOSPC')return 'tabDiskFull'
  return 'responseRefused'
}

export function ResponseIssue({issue,recover,busy=false,removed=false,question=false,retained}:{
  issue:ActionReport;recover:()=>void;busy?:boolean;removed?:boolean;question?:boolean;retained?:string
}){
  const [details,show]=useState(false)
  const gone=removed||issue.outcome==='changed'
  return <div className="response-issue" data-question={question} data-operation={issue.operation} data-cause={issue.cause} data-outcome={issue.outcome} data-density="compact">
    <Notice tone="warn" actions={<>
      <Button size="sm" aria-disabled={busy} aria-busy={busy} onClick={()=>{if(!busy)recover()}}>
        {t(busy?'loading':issue.outcome==='unknown'?'composerCheck':gone?'dismiss':'queueReview')}
      </Button>
      <Button variant="ghost" size="sm" onClick={()=>show(true)}>{t('tabDetails')}</Button>
    </>}>
      <p role="status" aria-atomic="true">{t(hint(issue,gone,question))}</p>
    </Notice>
    {retained&&<label className="response-draft" onFocus={e=>{if(e.target instanceof HTMLTextAreaElement)e.target.select()}}>{t('answerRetained')}
      <Textarea wrapped readOnly rows={2} value={retained}/>
    </label>}
    {details&&<Details stage={question?'question':'approval'} issue={issue} close={()=>show(false)}/>}
  </div>
}

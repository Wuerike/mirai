import {useState} from 'react'
import {t} from '../settings/text'
import {Details} from '../tabs/TabRecoveryNotice'
import type {ActionReport} from '../tabs/tabRecovery'
import {Button,Notice,Recovery} from '../ui'

type Operation='files.readBinary'|'image.decode'|'files.reveal'
function guidance(operation:Operation,cause:string,unknown:boolean){
  if(operation==='files.reveal')return unknown?'rootRevealUnknown':'rootRevealFailed'
  if(operation==='image.decode')return 'imageDecodeFailed'
  if(cause==='treeItemChanged')return 'imageReadChanged'
  if(cause==='ENOENT'||cause==='noLongerExists')return 'imageReadMissing'
  if(cause==='EACCES'||cause==='invalidAccess')return 'imageReadDenied'
  if(cause==='fileTooLargeToPreviewMb')return 'imageReadLarge'
  if(cause==='invalidResponse')return 'imageReadInvalid'
  if(['invalidPath','invalidFile','linkOutsideTheFileTree','pathOutsideTheSelectedArea','fileOutsideTheActivity','selectARegularFile'].includes(cause))
    return 'imageReadPath'
  if(['activityUnavailable','activityFolderUnavailable','unknownActivity','checkoutUnavailableInThisActivity','checkoutUnavailable','worktreeUnavailableInThisActivity'].includes(cause))
    return 'imageReadFolder'
  return 'imageReadFailed'
}

export function ImageIssue({operation,cause,recover,busy,unknown=false,reveal,revealDisabled}:{
  operation:Operation;cause:string;recover:()=>void;busy?:boolean;unknown?:boolean;reveal?:()=>void;revealDisabled?:boolean
}){
  const [details,show]=useState(false)
  const attempts:ActionReport['attempts']=[]
  if(operation==='image.decode')attempts.push({operation:'files.readBinary',result:'ok'})
  attempts.push({operation,result:'failed'})
  const report:ActionReport={intent:'imagePreview',operation,cause,outcome:unknown?'unknown':'unavailable',attempts}
  return <Recovery local><div className="image-issue" data-state={unknown?'unknown':'failed'} data-operation={operation} data-density="compact">
    <Notice tone="warn" actions={<>
      <Button size="sm" aria-busy={busy} aria-disabled={busy} onClick={()=>{if(!busy)recover()}}>
        {t(busy?'loading':unknown?'projectEditorChecked':'tryAgain')}
      </Button>
      <Button variant="ghost" size="sm" onClick={()=>show(true)}>{t('tabDetails')}</Button>
      {reveal&&<Button size="sm" variant="ghost" disabled={revealDisabled||busy} onClick={reveal}>{t('revealInFileManager')}</Button>}
    </>}>
      <p role="status" aria-atomic="true">{t(guidance(operation,cause,unknown))}</p>
    </Notice>
    {details&&<Details issue={report} close={()=>show(false)}/>}
  </div></Recovery>
}

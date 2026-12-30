import {useState} from 'react'
import {t} from '../settings/text'
import {Details} from '../tabs/TabRecoveryNotice'
import type {ActionReport} from '../tabs/tabRecovery'
import {Button,Notice,Recovery} from '../ui'

type Operation='chat.attachment'|'attachment.add'|'attachment.preview'
function hint(operation:Operation,cause:string){
  if(operation==='attachment.preview')return 'attachmentPreviewFailed'
  if(operation==='attachment.add'){
    switch(cause){
      case 'unsupportedFormat':return 'attachmentWrongFormat'
      case 'largerThanMb':return 'attachmentTooLarge'
      case 'imagesExceedMb':return 'attachmentTotal'
      case 'upToImagesPerMessage':return 'attachmentCount'
      default:return 'attachmentAddFailed'
    }
  }
  switch(cause){
    case 'EACCES':return 'imageReadDenied'
    case 'imageNotFound':case 'ENOENT':return 'attachmentNotFound'
    case 'invalidImages':return 'attachmentCorrupt'
    case 'invalidResponse':return 'imageReadInvalid'
    case 'invalidConversationTarget':case 'sessionUnavailable':return 'attachmentUnavailable'
    default:return 'imageReadFailed'
  }
}

export function AttachmentIssue({operation,cause,recover,busy=false,attempts=1,index}:{
  operation:Operation;cause:string;recover?:()=>void;busy?:boolean;attempts?:number;index?:number
}){
  const [details,show]=useState(false)
  const issue:ActionReport={intent:'attachment',operation,cause,outcome:'unavailable',
    attempts:Array.from({length:Math.min(attempts,9)},()=>({operation,result:'failed'}))}
  if(operation==='chat.attachment'&&recover){
    const missing=cause==='imageNotFound'||cause==='ENOENT'
    const label=index===undefined?t('thumbnailUnnumbered'):t(missing?'thumbnailMissing':cause==='invalidImages'?'thumbnailCorrupt':cause==='EACCES'?'thumbnailDenied':'thumbnailUnavailable',index)
    return <div className="attachment-issue thumbnail-issue" data-operation={operation} data-cause={cause} data-density="compact">
      <span role="status" title={t(hint(operation,cause))}>{label}</span>
      <Button size="xs" aria-disabled={busy} aria-busy={busy} onClick={()=>{if(!busy)recover()}}>{t(busy?'loading':'tryAgain')}</Button>
      <Button variant="ghost" size="xs" data-attachment-details onClick={()=>show(true)}>{t('tabDetails')}</Button>
      {details&&<Details issue={issue} close={()=>show(false)}/>}
    </div>
  }
  return <Recovery local={operation==='chat.attachment'}><div className="attachment-issue" data-density="compact" data-operation={operation} data-cause={cause}>
    <Notice tone="warn" actions={<>
      {recover&&<Button size="sm" aria-disabled={busy} aria-busy={busy} onClick={()=>{if(!busy)recover()}}>
        {t(operation==='attachment.add'?'close':operation==='attachment.preview'?'remove':busy?'loading':'tryAgain')}
      </Button>}
      <Button variant="ghost" size="sm" data-attachment-details onClick={()=>show(true)}>{t('tabDetails')}</Button>
    </>}>
      <p role="status" aria-atomic="true">{index&&<strong>{t('attachmentNumber',index)}. </strong>}{t(operation==='chat.attachment'&&!recover?'attachmentUnavailable':hint(operation,cause))}</p>
    </Notice>
    {details&&<Details issue={issue} close={()=>show(false)}/>}
  </div></Recovery>
}

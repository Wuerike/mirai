import {useId,useState} from 'react'
import {t} from '../settings/text'
import {Details} from '../tabs/TabRecoveryNotice'
import type {ActionReport} from '../tabs/tabRecovery'
import {Recovery,Button,Notice} from '../ui'

type Operation='markdown.block'|'markdown.load'|'files.readBinary'|'markdown.diagram'
function guidance(operation:Operation,cause:string){
  if(operation==='markdown.block')return cause==='treeItemChanged'?'markdownBlockChanged':
    cause==='unconfirmed'?'markdownBlockUncertain':'markdownBlockFailed'
  if(operation==='markdown.load')return 'markdownLoadFailed'
  if(operation==='markdown.diagram')return 'markdownDiagramFailed'
  if(cause==='invalidPath'||cause==='linkOutsideTheFileTree'||cause==='pathOutsideTheSelectedArea')return 'markdownImageOutside'
  if(cause==='ENOENT'||cause==='noLongerExists')return 'markdownImageMissing'
  if(cause==='fileTooLargeToPreviewMb')return 'markdownImageLarge'
  if(cause==='invalidResponse')return 'markdownImageInvalid'
  if(cause==='EACCES')return 'markdownImageDenied'
  return 'markdownImageFailed'
}

export function MarkdownIssue({operation,cause,recover,source,busy}:{
  operation:Operation;cause:string;recover:()=>void;source:()=>void;busy?:boolean
}){
  const [details,show]=useState(false)
  const description=useId()
  const report:ActionReport={operation,cause,intent:'markdown',outcome:cause==='treeItemChanged'?'changed':cause==='unconfirmed'?'unknown':'unavailable',
    attempts:cause==='invalidPath'?[]:[{operation,result:'failed'}]}
  const message=guidance(operation,cause)
  return <Recovery local={operation!=='markdown.block'}><div className="markdown-issue" data-operation={operation} data-cause={cause} data-density="compact" contentEditable={false}>
    <Notice tone="warn" actions={<>
      {message!=='markdownImageOutside'&&<Button size="sm" aria-describedby={description} aria-disabled={busy} aria-busy={busy} onClick={()=>{if(!busy)recover()}}>
        {t(busy?'loading':operation!=='markdown.block'?'tryAgain':cause==='unknown'?'markdownBlockOpen':'markdownBlockReview')}
      </Button>}
      <Button variant="ghost" size="sm" onClick={()=>show(true)}>{t('tabDetails')}</Button>
      <Button size="sm" variant="ghost" onClick={source}>{t('viewCode')}</Button>
    </>}>
      <p id={description} role={operation==='markdown.block'?'alert':'status'} aria-atomic="true">{t(message)}</p>
    </Notice>
    {details&&<Details issue={report} close={()=>show(false)}/>}
  </div></Recovery>
}

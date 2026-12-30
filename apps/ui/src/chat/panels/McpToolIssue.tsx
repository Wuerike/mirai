import {useState,type Ref} from 'react'
import {t} from '../../settings/text'
import {Details} from '../../tabs/TabRecoveryNotice'
import type {ActionReport} from '../../tabs/tabRecovery'
import {Button,Notice,Recovery} from '../../ui'

function hint({cause,outcome}:ActionReport){
  if(outcome==='changed')return 'mcpToolChanged'
  if(cause==='invalidResponse')return 'mcpToolInvalid'
  if(outcome==='unknown')return 'mcpToolUnconfirmed'
  return cause==='EACCES'?'mcpToolDenied':'mcpToolFailed'
}
export function McpToolIssue({tool,review,issue,recover}:{tool:string;review?:Ref<HTMLButtonElement>;issue:ActionReport;recover:()=>void}){
  const [details,show]=useState(false)
  return <Recovery><div className="mcp-tool-issue" data-outcome={issue.outcome} data-operation={issue.operation} data-cause={issue.cause}>
    <Notice tone="warn" title={tool} actions={<>
      <Button ref={review} size="sm" onClick={recover}>{t('mcpAccessReview')}</Button>
      <Button variant="ghost" size="sm" onClick={()=>show(true)}>{t('tabDetails')}</Button>
    </>}>
     <span role="status" aria-atomic="true">{t(hint(issue))}</span>
    </Notice>
    {details&&<Details issue={issue} close={()=>show(false)}/>}
  </div></Recovery>
}

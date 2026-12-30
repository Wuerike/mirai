import {useState} from 'react'
import {t} from '../../settings/text'
import {Details} from '../../tabs/TabRecoveryNotice'
import type {ActionReport} from '../../tabs/tabRecovery'
import {Button,Notice,Recovery} from '../../ui'

function hint({operation,cause,outcome}:ActionReport){
  if(operation==='mcp.resource')return cause==='invalidResponse'?'mcpResourceInvalid':'mcpResourceFailed'
  if(operation==='mcp.login'){
    if(outcome==='unknown')return cause==='invalidResponse'?'mcpLinkInvalid':'mcpLoginCheck'
    if(outcome==='changed')return 'mcpLoginChanged'
    return 'mcpAuthFailed'
  }
  if(outcome==='unknown')return 'mcpToggleCheck'
  if(cause==='mcpReloadRequired')return 'mcpToggleReload'
  return outcome==='changed'?'mcpToggleChanged':'mcpToggleRefused'
}
export function McpAccessIssue({issue,recover,busy=false}:{issue:ActionReport;recover:()=>void;busy?:boolean}){
  const [details,show]=useState(false)
  return <Recovery><div className="mcp-access-issue" data-outcome={issue.outcome} data-operation={issue.operation} data-cause={issue.cause}>
    <Notice tone="warn" actions={<>
      <Button size="sm" aria-disabled={busy} aria-busy={busy} onClick={()=>{if(!busy)recover()}}>
        {t(busy?'loading':issue.operation==='mcp.resource'?'tryAgain':issue.outcome==='unknown'?'composerCheck':'mcpAccessReview')}
      </Button>
      <Button variant="ghost" size="sm" onClick={()=>show(true)}>{t('tabDetails')}</Button>
    </>}>
     <span role="status" aria-atomic="true">{t(hint(issue))}</span>
    </Notice>
    {details&&<Details issue={issue} close={()=>show(false)}/>}
  </div></Recovery>
}

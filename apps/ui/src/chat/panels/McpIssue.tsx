import {useState} from 'react'
import {t} from '../../settings/text'
import {Details} from '../../tabs/TabRecoveryNotice'
import type {ActionReport} from '../../tabs/tabRecovery'
import {Button,Notice,Recovery} from '../../ui'

function hint({operation,cause}:ActionReport,stale:boolean,partial:boolean,server:boolean){
  if(operation==='mcp.reload')return 'mcpReloadCheck'
  if(server)return cause==='mcpServerUnknown'?'mcpStateCheck':cause==='mcpServerTools'?'mcpServerLimited':'mcpCheckServer'
  if(stale)return 'mcpListOld'
  if(partial)return operation==='mcp.list'?'mcpListPartial':'mcpCommandsPartial'
  if(cause==='agentNativeCommandContextChanged'||cause==='invalidResponse'||cause==='agentInvalidReply')return 'mcpListInvalid'
  if(cause==='agentMcpReadFailed'||cause==='EACCES')return 'mcpConfigDenied'
  return 'mcpReadDenied'
}

export function McpIssue({issue,recover,stale=false,busy=false,partial=false,server=false}:{
  issue:ActionReport;recover:()=>void;stale?:boolean;busy?:boolean;partial?:boolean;server?:boolean
}){
  const [details,show]=useState(false)
  return <Recovery><div className="mcp-issue" data-stale={stale} data-partial={partial} data-operation={issue.operation} data-cause={issue.cause}>
    <Notice tone="warn" actions={<>
      <Button size="sm" aria-disabled={busy} aria-busy={busy} onClick={()=>{if(!busy)recover()}}>
        {t(busy?'loading':server?'projectSyncVerify':issue.operation==='mcp.reload'?'composerCheck':'tryAgain')}
      </Button>
      <Button variant="ghost" size="sm" onClick={()=>show(true)}>{t('tabDetails')}</Button>
    </>}>
     <span role="status" aria-atomic="true">{t(hint(issue,stale,partial,server))}</span>
    </Notice>
    {details&&<Details issue={issue} close={()=>show(false)}/>}
  </div></Recovery>
}

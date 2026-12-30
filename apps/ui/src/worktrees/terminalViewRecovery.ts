import {appError,command,isRecord,isTarget,type Target,type Command,type Data} from '@mirai/contracts'
import {detailCall} from '../projects/projectDetails'
import {classify,type ActionReport} from '../tabs/tabRecovery'

export type ViewOperation='terminal.read'|'terminal.open'|'terminal.write'|'terminal.submitReview'|'terminal.resize'|'clipboard.writeText'
export type ViewState='unknown'|'review'|'running'|'closing'|'ended'|'truncated'
export type ViewFailure={operation:ViewOperation;state:ViewState;cause:string;issue:ActionReport;operationId?:string;consumed?:boolean}
type Send=(cmd:Command)=>Promise<Data>

export function terminalFailure(operation:ViewOperation,cause:string,state:ViewState='unknown',operationId?:string):ViewFailure{
  return {operation,cause,state,operationId,issue:{
    intent:'terminalView',operation,cause,outcome:state==='unknown'?'unknown':'unavailable',
    attempts:[{operation,result:state==='truncated'?'ok':'failed'}]
  }}
}

export function checkedPage(reply:Data,after:number){
  const {output,end,exitCode,review}=reply
  if(typeof output!=='string'||typeof end!=='number'||!Number.isSafeInteger(end)||end<after+output.length||
    exitCode!==undefined&&(typeof exitCode!=='number'||!Number.isSafeInteger(exitCode))||
    review!==undefined&&typeof review!=='string')throw appError('invalidResponse')
  return {output,end,exitCode,review,truncated:end>after+output.length}
}

export function checkedSubmission(reply:Data){
  if(reply?.accepted!==true)throw appError('invalidResponse')
}

// Never include the input itself in a verification or a diagnostic.
export async function checkTerminal(send:Send,target:Target,id:string,failure:ViewFailure):Promise<ViewFailure|undefined>{
  const {operation,operationId,issue}=failure
  const attempts=issue.attempts.slice(-7)
  try{
    const reply=await detailCall(send,command('terminal.status',target,{id,...operationId&&{operationId}}))
    const {status,accepted,reviewPending}=reply
    if(status!=='running'&&status!=='closing'&&status!=='ended'||accepted!==undefined&&typeof accepted!=='boolean'||
      status==='running'&&operationId&&typeof reviewPending!=='boolean'||
      operation==='terminal.submitReview'&&accepted===true&&reviewPending===true)throw appError('invalidResponse')
    if(status==='running'&&operationId&&accepted===true)return
    const state=status!=='running'?status:operation==='terminal.submitReview'||operation==='terminal.write'?'review':'running'
    attempts.push({operation:'terminal.status',result:'ok'})
    const consumed=operation==='terminal.submitReview'&&reviewPending===false
    const outcome=state!=='review'?'unavailable':consumed?'changed':operation==='terminal.submitReview'?'unchanged':'unknown'
    return {...failure,state,consumed,issue:{...issue,outcome,attempts}}
  }catch{
    attempts.push({operation:'terminal.status',result:'failed'})
    return {...failure,state:'unknown',issue:{...issue,outcome:'unknown',attempts}}
  }
}

function opened(record:unknown,origin:Target){
  if(!isRecord(record)||typeof record.id!=='string'||!record.id||!isTarget(record.target)||
    record.target.workspaceId!==origin.workspaceId||record.target.environmentId!==origin.environmentId||
    record.target.worktreeId!==origin.worktreeId)throw appError('invalidResponse')
  return record.id
}

export async function openShell(send:Send,request:Command,previous?:ViewFailure){
  let failure=previous
  if(!failure||failure.state==='review'){
    try{return opened(await detailCall(send,request),request.target)}
    catch(error){failure=terminalFailure('terminal.open',classify(error),'unknown',request.operationId)}
  }
  try{
    const {operationId,action,payload,target}=request
    const {status,result}=await detailCall(send,command('tabs.created',target,{operationId,action,payload}))
    if(status==='created')return opened(result,target)
    if(status!=='missing'&&status!=='closed')throw appError('invalidResponse')
    failure.issue.attempts=[...failure.issue.attempts.slice(-7),{operation:'tabs.created',result:'ok'}]
    failure.issue.outcome=status==='closed'?'unavailable':'unchanged'
    failure.state=status==='closed'?'ended':'review'
  }catch{
    failure.issue.attempts=[...failure.issue.attempts.slice(-7),{operation:'tabs.created',result:'failed'}]
  }
  return failure
}

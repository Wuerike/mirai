import {appError,command,isTarget,type Command,type Data,type Target} from '@mirai/contracts'
import {insertSnippet,type SnippetAttempt} from '../chat/composerTarget'
import {sameSession,titleCall} from '../workspaces/renameRecovery'
import {classify,type ActionReport} from '../tabs/tabRecovery'

export type SnippetFailure={issue:ActionReport;attempt?:SnippetAttempt;review?:boolean}
const read='session.lifecycle'

export function snippetFailure(operation:ActionReport['operation'],cause:string,outcome:ActionReport['outcome'],previous?:ActionReport):ActionReport{
  return {intent:'sendSelection',operation,cause,outcome,
    attempts:[...previous?.attempts.slice(-7)??[],{operation,result:'failed'}]}
}

export async function placeSnippet(target:Target,block:string,send:(request:Command)=>Promise<Data>,
  current:()=>boolean,previous?:SnippetFailure,insert=insertSnippet):Promise<SnippetFailure|undefined>{
  const pending=previous?.attempt
  const attempts=previous?.issue.attempts.slice(-6)??[]
  try{
    const result=await titleCall(send,command(read,target,{snippet:true}))
    if(!isTarget(result.target)||typeof result.ended!=='boolean'||typeof result.archived!=='boolean')throw appError('invalidResponse')
    if(result.archived)throw appError('activityArchived')
    if(result.ended)throw appError('sessionEnded')
    if(!sameSession(result.target,target)||!current())throw appError('invalidConversationTarget')
    attempts.push({operation:read,result:'ok'})
  }catch(error){
    const cause=classify(error)
    const gone=['sessionEnded','activityArchived','invalidConversationTarget','sessionUnavailable','unknownActivity','activityUnavailable'].includes(cause)
    return {issue:snippetFailure(read,cause,gone&&!pending&&!previous?.review?'changed':'unavailable',previous?.issue),
      attempt:pending,review:previous?.review}
  }
  // Once the draft changed concurrently, opening it for review must never insert the block.
  if(previous?.review)return
  const result=insert(target,block,pending)
  if(result.status==='confirmed')return
  const {cause,status}=result
  const operation=status==='unknown'||status==='changed'?'composer.draft.write':result.operation
  attempts.push({operation,result:'failed'})
  if(result.operation!==operation)attempts.push({operation:result.operation,result:status==='changed'?'ok':'failed'})
  const outcome=status==='failed'?(operation==='composer.draft.read'?'unavailable':'unchanged'):status
  return {review:status==='changed',attempt:status==='unknown'?result.attempt:undefined,
    issue:{intent:'sendSelection',operation,cause,outcome,attempts}}
}

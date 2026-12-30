import {appError,command,type Event,type Data,type Command} from '@mirai/contracts'
import {detailCall} from '../projects/projectDetails'
import {classify,type ActionReport} from '../tabs/tabRecovery'

type Operation='chat.send'|'chat.stop'
type Call=(request:Command)=>Promise<Data>

export function submissionIssue(operation:Operation,cause:string,outcome:ActionReport['outcome']='unknown'):ActionReport{
  return {operation,intent:'composer',cause,outcome,attempts:[{operation,result:'failed'}]}
}

export function activeTurn(events:Event[]){
  const turn=events.findLast(e=>e.kind==='turn.started'||e.kind==='turn.completed')
  return turn?.kind==='turn.started'?turn.target.turnId:undefined
}

export async function verifySubmission(call:Call,request:Command,previous:ActionReport):Promise<ActionReport|undefined>{
  const stopping=request.action==='chat.stop'
  const operation=stopping?'chat.stopStatus':'chat.sendStatus'
  const payload={operationId:request.operationId,...(stopping?{expectedTurnId:request.payload.expectedTurnId}:{})}
  const attempts=previous.attempts.slice(-8)
  try{
    const {status}=await detailCall(call,command(operation,request.target,payload))
    if(stopping?status==='stopped':status==='accepted'||status==='queued')return
    if(!['pending','unknown','changed',stopping?'running':'missing'].some(value=>status===value))throw appError('invalidResponse')
    return {...previous,outcome:status==='changed'?'changed':status==='running'||status==='missing'?'unchanged':'unknown',
      attempts:[...attempts,{operation,result:'ok'}]}
  }catch(error){
    const cause=classify(error)
    const gone=['sessionEnded','activityArchived','sessionUnavailable','invalidConversationTarget','unknownActivity'].includes(cause)
    return {...previous,outcome:gone?'changed':'unknown',cause:gone?cause:previous.cause,attempts:[...attempts,{operation,result:'failed'}]}
  }
}

export async function submitCommand(call:Call,request:Command){
  const operation=request.action==='chat.stop'?'chat.stop':'chat.send'
  try{
    const result=await detailCall(call,request)
    if(operation==='chat.stop'?result.stopped!==true:
      result.accepted!==true||(result.queued!==undefined&&typeof result.queued!=='boolean'))throw appError('invalidResponse')
  }catch(error){
    return verifySubmission(call,request,submissionIssue(operation,classify(error)))
  }
}

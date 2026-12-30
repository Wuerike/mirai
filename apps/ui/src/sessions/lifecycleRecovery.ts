import {appError,command,type Command,type Data,type Target} from '@mirai/contracts'
import {classify,type ActionReport} from '../tabs/tabRecovery'
import {sameSession,titleCall} from '../workspaces/renameRecovery'

type Send=(request:Command)=>Promise<Data>
export type Operation='session.end'|'session.resume'
type Status={issue:ActionReport;blockers:string[]}
export type Attempt={operation:Operation;request:Command;busy:boolean;failure?:Status}
const allowed=['activeTurnBlocker','agentTaskRunning','queuedMessage','pendingApproval','pendingQuestion',
  'pendingAssignmentNamed','unconfirmedDelivery','agentSwitchInProgress','turnInProgress','theTerminalIsStillRunning']

export async function checkLifecycle(send:Send,attempt:Attempt):Promise<Status|undefined>{
  const {operation,request,failure}=attempt
  const {target,operationId}=request
  const issue:ActionReport={intent:'sessionLifecycle',operation,cause:failure?.issue.cause??'unknown',outcome:'unknown',
    attempts:failure?.issue.attempts.slice(-7)??[]}
  if(!failure){
    try{
      const result=await titleCall(send,request)
      if(!sameSession(result.target,target))throw appError('invalidResponse')
      return
    }catch(error){
      issue.cause=classify(error)
      issue.attempts.push({operation,result:'failed'})
    }
  }
  try{
    const result=await titleCall(send,command('session.lifecycle',target,{action:operation,operationId}))
    const {ended,archived,applied,blockers}=result
    if(!sameSession(result.target,target)||typeof ended!=='boolean'||typeof archived!=='boolean'||typeof applied!=='boolean'||
      !Array.isArray(blockers)||!blockers.every(b=>typeof b==='string'))throw appError('invalidResponse')
    if(ended===(operation==='session.end')&&(!archived||ended))return
    issue.attempts.push({operation:'session.lifecycle',result:'ok'})
    issue.outcome=applied||archived?'changed':'unchanged'
    if(archived)issue.cause='activityArchived'
    const reasons=operation==='session.end'&&!archived&&!applied?[...new Set<string>(blockers.filter(b=>allowed.includes(b)))]:[]
    if(reasons.length)issue.cause='cannotEnd'
    return {issue,blockers:reasons}
  }catch(error){
    issue.cause=classify(error)
    if(['invalidConversationTarget','sessionUnavailable','activityUnavailable','unknownActivity','sessionEnded','activityArchived'].includes(issue.cause))
      issue.outcome='unavailable'
    issue.attempts.push({operation:'session.lifecycle',result:'failed'})
    return {issue,blockers:[]}
  }
}

export function lifecycleKey(target:Target){
  return JSON.stringify([target.environmentId,target.workspaceId,target.sessionId,target.conversationId])
}

// Both entry points must share the same request even if an event moved the
// session to the other list before the original command returned.
export function sessionLifecycle(send:Send){
  let entries=new Map<string,Attempt>()
  const listeners=new Set<()=>void>()
  function update(key:string,attempt?:Attempt){
    entries=new Map(entries)
    if(attempt)entries.set(key,attempt)
    else entries.delete(key)
    for(const listener of listeners)listener()
  }
  async function run(target:Target,operation:Operation,verify=false){
    const key=lifecycleKey(target)
    const old=entries.get(key)
    if(old?.busy||verify&&(!old||old.operation!==operation||old.failure?.issue.outcome!=='unknown')||!verify&&old)return false
    const attempt={operation,request:old?.request??command(operation,target),busy:true,failure:old?.failure}
    update(key,attempt)
    const failure=await checkLifecycle(send,attempt)
    update(key,failure?{...attempt,busy:false,failure}:undefined)
    return !failure
  }
  return {
    subscribe:(notify:()=>void)=>{listeners.add(notify);return ()=>{listeners.delete(notify)}},
    get:()=>entries,
    run,
    review(target:Target){
      const key=lifecycleKey(target)
      const attempt=entries.get(key)
      if(attempt?.failure&&!attempt.busy&&attempt.failure.issue.outcome!=='unknown')update(key)
    }
  }
}
export const lifecycle=sessionLifecycle(request=>window.mirai!.command(request))

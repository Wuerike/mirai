import {appError,command,type Command,type Data} from '@mirai/contracts'
import {classify,type ActionReport} from '../tabs/tabRecovery'
import {checkedDetails,detailCall,type Details} from './projectDetails'
import type {Project} from './Catalog'

export type SyncOperation='project.fetch'|'project.pull'
export type SyncFailure={operation:SyncOperation;request:Command;issue:ActionReport;reviewed:boolean;previousChanges:number}
type Call=(request:Command)=>Promise<Data>
type SyncResult={info?:Details;failure?:SyncFailure}

export function syncChanged(request:Command,info:Details){
  const {expectedCurrent,expectedUpstream,expectedHead}=request.payload
  return expectedCurrent!==info.current||expectedUpstream!==info.upstream||expectedHead!==info.head
}

export async function verifySync(call:Call,project:Project,pending:SyncFailure):Promise<SyncResult>{
  const {request,operation,issue}=pending
  const attempts=issue.attempts.slice(-8)
  const read='project.details'
  const next=(cause:string,outcome:ActionReport['outcome'],info?:Details,reviewed=false):SyncResult=>({
    info,failure:{operation,request,reviewed,previousChanges:pending.previousChanges,issue:{...issue,cause,outcome,attempts}},
  })
  try{
    const reply=await detailCall(call,command(read,{environmentId:project.environmentId},{
      projectId:project.id,path:project.path,reference:project.reference,syncOperationId:request.operationId,
    }))
    const info=checkedDetails(reply,project)
    const state=reply.syncState
    if(state!=='completed'&&state!=='running'&&state!=='failed'&&state!=='unknown')throw appError('invalidResponse')
    attempts.push({operation:read,result:'ok'})
    if(state==='completed')return {info}
    if(state==='running'||info.busy)return next('operationInProgress','unknown',info)
    if(info.unavailable?.some(key=>['changes','upstream','remote'].includes(key)))return next('partial','unknown',info)
    if(operation==='project.pull'&&info.ahead&&info.behind)return next('diverged','changed',info,true)
    if(syncChanged(request,info))return next('revisionChanged','changed',info,true)
    if(state==='unknown')return next('noReceipt','unknown',info,true)
    if(operation==='project.pull'&&info.changes!==pending.previousChanges)return next('localChanges','changed',info,true)
    return next(issue.cause,'unchanged',info,true)
  }catch(error){
    attempts.push({operation:read,result:'failed'})
    return next(classify(error),'unknown')
  }
}

// Only a direct user gesture may launch Git. Verification above cannot
// dispatch fetch/pull, even on timeout or a missing operation receipt.
export async function synchronize(call:Call,project:Project,info:Details,operation:SyncOperation,previous?:SyncFailure):Promise<SyncResult>{
  if(previous&&(previous.issue.outcome!=='unchanged'||!previous.reviewed||previous.operation!==operation||info.busy||
    (operation==='project.pull'&&info.changes!==previous.previousChanges)||
    syncChanged(previous.request,info)))return verifySync(call,project,previous)
  const request=command(operation,{environmentId:project.environmentId},{
    projectId:project.id,path:project.path,reference:project.reference,
    expectedCurrent:info.current,expectedHead:info.head,expectedUpstream:info.upstream,
  })
  try{
    const reply=await detailCall(call,request)
    if(reply.syncState!=='completed')throw appError('invalidResponse')
    return {info:checkedDetails(reply,project)}
  }catch(error){
    const issue:ActionReport={intent:'projectSync',operation,cause:classify(error),outcome:'unknown',
      attempts:[...previous?.issue.attempts.slice(-7)??[],{operation,result:'failed'}]}
    return verifySync(call,project,{operation,request,issue,reviewed:false,previousChanges:info.changes})
  }
}

import {appError,command,isRecord,type Change,type Command,type Data,type Status,type Target} from '@mirai/contracts'
import {detailCall} from '../projects/projectDetails'
import {classify,type ActionReport} from '../tabs/tabRecovery'

type Send=(request:Command)=>Promise<Data>
export type IndexAction='git.stage'|'git.unstage'|'git.discard'
type RemoteAction='git.pull'|'git.push'
type Result='confirmed'|'pending'|'unknown'|'changed'|'unchanged'
export type IndexStatus=Status&{version:string;partial?:boolean;busy?:boolean;result?:Result}
export type StatusEntry={remote?:RemoteAction;status?:IndexStatus;issue?:ActionReport;stale?:boolean;busy?:boolean;review?:boolean}
type Pending={operation:IndexAction|RemoteAction|'git.commit';request:Command;revision?:number}
const read='git.status'
const validPath=(value:unknown)=>typeof value==='string'&&!!value&&!value.includes('\0')&&!/^(?:[a-z]:[\\/]|\\)/i.test(value)&&
  value.split('/').every(part=>part&&part!=='.'&&part!=='..')
const count=(value:unknown)=>typeof value==='number'&&Number.isSafeInteger(value)&&value>=0
function group(value:unknown):value is Change[]{
  return Array.isArray(value)&&value.every(row=>isRecord(row)&&validPath(row.path)&&
    ['A','M','D','R','C','U'].some(letter=>letter===row.letter)&&(row.letter==='R'?validPath(row.from):row.from===undefined))&&
    new Set(value.map(row=>row.path)).size===value.length
}
export function checkedIndex(value:unknown,verification=false):IndexStatus{
  if(!isRecord(value)||typeof value.version!=='string'||!value.version||
    ![value.branch,value.upstream].every(item=>item===null||typeof item==='string'&&item)||
    !count(value.ahead)||!count(value.behind)||!group(value.changes)||!group(value.staged)||!group(value.conflicts)||
    [value.partial,value.busy].some(flag=>flag!==undefined&&typeof flag!=='boolean')||
    (verification||value.result!==undefined)&&!['confirmed','pending','changed','unchanged','unknown'].some(result=>result===value.result))
    throw appError('invalidResponse')
  return value as unknown as IndexStatus
}

function readIssue(status:IndexStatus):ActionReport|undefined{
  if(status.busy||status.partial)return {intent:'changes',operation:read,cause:status.busy?'operationInProgress':'partial',
    outcome:'unavailable',attempts:[{operation:read,result:'ok'}]}
}

export function indexController(target:Target,send:Send){
  const listeners=new Set<()=>void>()
  let state:StatusEntry={},pending:Pending|undefined
  let sequence=0
  const editors=new Set<()=>void>()
  let message='',revision=0
  function edit(text:string){
    message=text
    revision++
    for(const notify of editors)notify()
  }
  function confirmed(status:IndexStatus,action:Pending){
    if(action.operation==='git.commit'&&revision===action.revision)edit('')
    settle(status)
  }
  function publish(next:StatusEntry){
    state=next
    for(const notify of listeners)notify()
  }
  function settle(status:IndexStatus){
    pending=undefined
    publish({status,issue:readIssue(status)})
  }
  async function refresh(explicit=false){
    if(state.busy||pending||state.issue&&state.issue.operation!==read)return
    const id=++sequence
    if(explicit)publish({...state,busy:true})
    try{
      const status=checkedIndex(await detailCall(send,command(read,target,{inspectIndex:true})))
      if(sequence===id)settle(status)
    }catch(error){
      if(sequence!==id)return
      publish({status:state.status,stale:!!state.status,issue:{intent:'changes',operation:read,cause:classify(error),
        attempts:[{operation:read,result:'failed'}],outcome:'unavailable'}})
    }
  }
  async function verify(action:Pending,problem:ActionReport){
    const {operationId,payload:{paths,expectedVersion,message,all}}=action.request
    const payload=action.operation==='git.commit'?{message,all,expectedVersion}:
      action.operation==='git.pull'||action.operation==='git.push'?{expectedVersion}:{paths,expectedVersion}
    const attempts=problem.attempts.slice(-7)
    try{
      const status=checkedIndex(await detailCall(send,command(read,target,{inspectIndex:true,operationId,
        action:action.operation,payload})),true)
      attempts.push({operation:read,result:'ok'})
      if(status.result==='confirmed'){confirmed(status,action);return}
      const processing=status.result==='pending'||status.busy
      const changed=status.result==='changed'||status.version!==expectedVersion
      // Identity validation runs before staging and before invoking git
      // commit. A direct refusal is evidence even when no receipt exists.
      const refused=action.operation==='git.commit'&&problem.cause==='gitCommitIdentity'
      const unknown=processing||status.partial||status.result==='unknown'&&!refused
      const outcome=unknown?'unknown':changed?'changed':'unchanged'
      if(!unknown)pending=undefined
      publish({status,review:!!unknown&&!processing&&!status.partial,
        issue:{...problem,outcome,attempts}})
    }catch{
      attempts.push({operation:read,result:'failed'})
      publish({status:state.status,stale:!!state.status,issue:{...problem,outcome:'unknown',attempts}})
    }
  }
  function mutate(operation:IndexAction,paths:string[],expectedVersion:string,dirty=false){
    return execute(operation,{paths:[...new Set(paths)]},expectedVersion,dirty?'treeDraftPending':undefined)
  }
  function commit(all:boolean,expectedVersion:string,expectedRevision=revision){
    const status=state.status
    const blocked=expectedRevision!==revision?'commitEdited':!message.trim()?'enterACommitMessage':
      status?.conflicts.length?'commitConflicts':all&&status?.staged.length?'treeItemChanged':
      !(all?status?.changes.length:status?.staged.length)?'nothingToCommit':undefined
    return execute('git.commit',{message,all},expectedVersion,blocked)
  }
  function sync(operation:RemoteAction,expectedVersion:string,dirty=false){
    const status=state.status
    const pull=operation==='git.pull'
    const blocked=!status?.branch?'detachedHeadNoBranchToPush':status.conflicts.length?'remoteConflicts':
      pull&&!status.upstream?'gitRemoteTarget':pull&&dirty?'treeDraftPending':undefined
    return execute(operation,{},expectedVersion,blocked)
  }
  async function execute(operation:Pending['operation'],payload:Data,expectedVersion:string,blocked?:string){
    if(state.busy||state.issue||!state.status||pending)return
    const issue:ActionReport={operation,intent:'changes',cause:'unknown',outcome:'unknown',attempts:[]}
    sequence++
    if(blocked||state.status.version!==expectedVersion){
      publish({...state,issue:{...issue,cause:blocked??'treeItemChanged',outcome:'changed'}})
      return
    }
    const operationId=crypto.randomUUID()
    const request=command(operation,target,{...payload,expectedVersion,operationId},operationId)
    const action={operation,request,revision}
    pending=action
    const remote=operation==='git.pull'||operation==='git.push'?operation:undefined
    publish({...state,busy:true,remote})
    try{
      const status=checkedIndex(await detailCall(send,request))
      if(status.result!=='confirmed')throw appError('invalidResponse')
      confirmed(status,action)
    }catch(error){
      issue.attempts.push({operation,result:'failed'})
      issue.cause=classify(error)
      await verify(action,issue)
    }
  }
  function review(){
    if(!state.busy&&state.status&&(!pending||state.review))settle(state.status)
  }
  async function recover(){
    const {issue}=state
    if(!issue||state.busy)return
    if(issue.operation===read)return refresh(true)
    if(!pending){review();return}
    publish({...state,busy:true})
    await verify(pending,issue)
  }
  return {
    refresh,mutate,commit,sync,recover,review,get:()=>state,
    edit,message:()=>message,revision:()=>revision,
    watchMessage(notify:()=>void){editors.add(notify);return ()=>{editors.delete(notify)}},
    subscribe(notify:()=>void){listeners.add(notify);return ()=>{listeners.delete(notify)}},
    idle:()=>!message&&!editors.size&&!listeners.size&&!pending&&!state.busy&&(!state.issue||state.issue.operation===read),
  }
}

export type IndexController=ReturnType<typeof indexController>
const controllers=new Map<string,IndexController>()
export function indexFor(target:Target){
  const key=JSON.stringify([target.environmentId,target.workspaceId,target.projectId,target.worktreeId])
  let controller=controllers.get(key)
  if(!controller){
    controller=indexController(target,request=>window.mirai!.command(request))
    controllers.set(key,controller)
  }
  return controller
}

export function releaseIndexes(){
  queueMicrotask(()=>{for(const [key,controller] of controllers)if(controller.idle())controllers.delete(key)})
}

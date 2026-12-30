import {appError,command,isRecord,type BaseOperation,type BasePreviewData,type Command,type Data,type Target} from '@mirai/contracts'
import {detailCall} from '../projects/projectDetails'
import {classify,type ActionReport} from '../tabs/tabRecovery'

type Send=(request:Command)=>Promise<Data>
type State={data?:BasePreviewData;busy?:boolean;issue?:ActionReport;review?:boolean;running?:boolean;result?:'completed'|'pending'}
const text=(item:unknown)=>typeof item==='string'&&!!item&&!item.includes('\0')
const list=(items:unknown)=>Array.isArray(items)&&items.every(text)&&new Set(items).size===items.length
export function checkedPreview(value:unknown):BasePreviewData{
  if(!isRecord(value)||![value.label,value.branch,value.commit,value.head,value.revision].every(text)||
    typeof value.dirty!=='boolean'||!list(value.files)||!list(value.commits)||value.conflicts!==null&&!list(value.conflicts))
    throw appError('invalidResponse')
  return value as unknown as BasePreviewData
}

export function validOperation(op:unknown):op is BaseOperation{
  return isRecord(op)&&[op.id,op.head,op.commit,op.label,op.branch].every(text)&&
    (op.stash===undefined||text(op.stash))&&(op.integrated===undefined||text(op.integrated))&&
    (op.collisions===undefined||list(op.collisions))&&
    ['protect','integrate','merge','aborting','restore','applying','restoreConflict','release','recovery'].some(stage=>op.stage===stage)
}

export function baseController(target:Target,send:Send){
  let state:State={},pending:Command|undefined
  const listeners=new Set<()=>void>()
  function publish(next:State){
    state=next
    for(const notify of listeners)notify()
  }
  async function preview(){
    if(state.busy||pending)return
    const operation='base.preview'
    const attempts=state.issue?.attempts.slice(-6)??[]
    publish({...state,busy:true})
    try{
      const data=checkedPreview(await detailCall(send,command(operation,target)))
      publish({data})
    }catch(error){
      attempts.push({operation,result:'failed'})
      publish({data:state.data,issue:{intent:'base',operation,cause:classify(error),outcome:'unavailable',attempts}})
    }
  }
  function finish(result:'completed'|'pending'){
    pending=undefined
    publish({result})
  }
  async function verify(request:Command,issue:ActionReport){
    const attempts=issue.attempts.slice(-7)
    const operation='base.pending'
    try{
      const {status,op}=await detailCall(send,command(operation,target,request.payload))
      if(status==='pending'&&validOperation(op)){finish('pending');return}
      if(op!==null)throw appError('invalidResponse')
      if(status==='completed'){finish('completed');return}
      if(status!=='unchanged'&&status!=='changed'&&status!=='unknown'&&status!=='running')throw appError('invalidResponse')
      attempts.push({operation,result:'ok'})
      const outcome=status==='running'?'unknown':status
      if(outcome!=='unknown')pending=undefined
      publish({data:state.data,issue:{...issue,outcome,attempts},review:status==='unknown',running:status==='running'})
    }catch{
      attempts.push({operation,result:'failed'})
      publish({data:state.data,issue:{...issue,outcome:'unknown',attempts}})
    }
  }
  async function submit(dirty=false){
    const {data}=state
    if(!data?.commits.length||state.busy||state.issue||pending)return
    const operation='base.start'
    const issue:ActionReport={intent:'base',operation,cause:'treeDraftPending',outcome:'changed',attempts:[]}
    if(dirty){publish({data,issue});return}
    const operationId=crypto.randomUUID()
    const request=command(operation,target,{preview:data,operationId},operationId)
    pending=request
    publish({data,busy:true})
    try{
      const {op}=await detailCall(send,request)
      if(op!==null&&!validOperation(op))throw appError('invalidResponse')
      finish(op?'pending':'completed')
    }catch(error){
      issue.cause=classify(error)
      issue.attempts.push({operation,result:'failed'})
      await verify(request,issue)
    }
  }
  async function recover(){
    if(state.busy||!state.issue)return
    if(!pending)return preview()
    publish({...state,busy:true})
    await verify(pending,state.issue!)
  }
  function close(){
    if(!state.busy)publish(pending?{...state,data:undefined}:{})
  }
  function review(){
    if(state.review&&!state.busy){pending=undefined;publish({})}
  }
  return {preview,submit,recover,close,review,get:()=>state,
    subscribe(notify:()=>void){listeners.add(notify);return ()=>{listeners.delete(notify)}},
    retained:()=>!!pending||!!state.busy||!!listeners.size||!!state.result}
}

const bases=new Map<string,ReturnType<typeof baseController>>()
export function baseFor(target:Target){
  const key=JSON.stringify([target.environmentId,target.workspaceId,target.projectId,target.worktreeId])
  let controller=bases.get(key)
  if(!controller){
    controller=baseController(target,request=>window.mirai!.command(request))
    bases.set(key,controller)
  }
  return controller
}
export function releaseBases(){
  queueMicrotask(()=>{for(const [key,value] of bases)if(!value.retained())bases.delete(key)})
}

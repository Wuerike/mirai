import {ApplicationError,appError,command,isMessage,type Command,type Data,type Target} from '@mirai/contracts'
import {detailCall} from '../projects/projectDetails'
import {classify,type ActionReport} from '../tabs/tabRecovery'
import type {MemoryGuard} from './archiveRecoveryState'

export type MemoryAction='memory.generate'|'memory.approve'|'memory.dismiss'
type Memory={
  state:'none'|'generating'|'review'|'approved'|'dismissed'|'failed'
  memoryId:string|null;draft:string|null;approved:string|null;cause?:string
}
type Snapshot={memory?:Memory;text:string;dirty:boolean;busy:boolean;issue?:ActionReport;sending?:MemoryAction}
type Send=(request:Command)=>Promise<Data>
type Intent={action:MemoryAction;request:Command;report:ActionReport;archiving:boolean}

export function checkedMemory(reply:Data):Memory{
  const {state,memoryId,draft,approved,loginRequired,issue}=reply
  if((state!=='none'&&state!=='generating'&&state!=='review'&&state!=='approved'&&state!=='dismissed'&&state!=='failed')||
    (state==='none'?memoryId!==null:typeof memoryId!=='string'||!memoryId)||
    (state==='review'?typeof draft!=='string'||!draft.trim():draft!==null&&typeof draft!=='string')||
    (state==='approved'?typeof approved!=='string'||!approved.trim():approved!==null)||
    typeof loginRequired!=='boolean')throw appError('invalidResponse')
  return {state,memoryId:memoryId as string|null,draft:draft as string|null,approved:approved as string|null,
    cause:state==='failed'?(loginRequired?'memoryLoginRequired':isMessage(issue)?classify(new ApplicationError(issue)):'unknown'):undefined}
}
export function memoryGuard(memory:Memory):MemoryGuard{
  return {expectedMemoryId:memory.memoryId,expectedState:memory.state}
}
function confirmed(intent:Intent,memory:Memory){
  if(memory.memoryId!==intent.request.operationId)return false
  if(intent.action==='memory.approve')return memory.state==='approved'&&memory.approved===intent.request.payload.text
  if(intent.action==='memory.dismiss')return memory.state==='dismissed'
  return ['generating','review','failed'].includes(memory.state)
}

export function memoryController(target:Target,send:Send){
  let value:Snapshot={busy:false,text:'',dirty:false}
  let pending:Intent|undefined
  let conflictOperation:ActionReport['operation']|undefined
  let revision=0,sequence=0
  const listeners=new Set<()=>void>()
  function publish(next:Partial<Snapshot>){
    value={...value,...next}
    for(const listener of listeners)listener()
  }
  async function refresh(nextRevision=revision){
    revision=nextRevision
    if(value.sending)return
    const ticket=++sequence
    const attempts=(pending?.report??value.issue)?.attempts.slice(-7)??[]
    const operation='memory.read'
    publish({busy:!value.memory||!!value.issue||!!pending})
    let memory:Memory
    try{
      memory=checkedMemory(await detailCall(send,command(operation,target,{revision})))
    }catch(error){
      if(ticket!==sequence)return
      const issue:ActionReport={intent:'activityMemory',operation:pending?.action??operation,cause:classify(error),
        outcome:pending?'unknown':'unavailable',attempts:[...attempts,{operation,result:'failed'}]}
      if(pending)pending.report=issue
      publish({busy:false,issue})
      return
    }
    if(ticket!==sequence)return
    const intent=pending
    pending=undefined
    const previous=value.memory
    const changed=previous&&(previous.memoryId!==memory.memoryId||previous.state!==memory.state||previous.draft!==memory.draft)
    if(!intent&&!changed&&value.issue?.outcome==='unchanged'){
      publish({memory,busy:false})
      return
    }
    const success=intent&&confirmed(intent,memory)
    const conflict=!success&&(changed&&value.dirty||!!conflictOperation)
    attempts.push({operation,result:'ok'})
    if((!success&&intent&&(!intent.archiving||changed))||conflict){
      const issue:ActionReport={intent:'activityMemory',operation:intent?.action??conflictOperation??value.issue?.operation??operation,
        cause:changed||conflict?'revisionUnavailable':intent?.report.cause??'unknown',outcome:changed||conflict?'changed':'unchanged',attempts}
      if(issue.outcome==='changed')conflictOperation=issue.operation
      publish({memory,issue,busy:false})
      return
    }
    const preserve=value.dirty&&!success&&!changed
    publish({memory,busy:false,dirty:preserve,text:preserve?value.text:memory.draft??'',issue:undefined})
  }
  async function write(request:Command,archiving=false){
    const action=request.action as MemoryAction
    const report:ActionReport={intent:'activityMemory',operation:action,cause:'unknown',outcome:'unknown',attempts:[]}
    pending={action,request,report,archiving}
    sequence++
    publish({busy:true,sending:action,issue:undefined})
    try{
      const reply=await detailCall(send,request)
      report.attempts.push({operation:action,result:'ok'})
      return reply
    }catch(error){
      report.cause=classify(error)
      report.attempts.push({operation:action,result:'failed'})
      if(archiving)throw error
      return {}
    }finally{
      publish({sending:undefined})
      await refresh()
    }
  }
  return {
    get:()=>value,
    subscribe:(listener:()=>void)=>{listeners.add(listener);return ()=>{listeners.delete(listener)}},
    refresh,
    edit(text:string){
      if(value.memory?.state==='review'&&!value.issue&&!value.sending)publish({text,dirty:text!==value.memory.draft})
    },
    archive:(request:Command)=>write(request,true),
    submit(action:MemoryAction,generation:string){
      const memory=value.memory
      if(!generation||value.busy||value.issue||!memory)return
      if(action==='memory.approve'&&(memory.state!=='review'||!value.text.trim()))return
      if(action==='memory.generate'&&!['none','failed'].includes(memory.state))return
      return write(command(action,target,{generation,...memoryGuard(memory),
        ...action==='memory.generate'&&{authorized:true},...action==='memory.approve'&&{text:value.text}}))
    },
    recover(){
      if(value.busy)return
      if(value.issue?.outcome==='changed'){
        conflictOperation=undefined
        publish({text:value.memory?.draft??'',dirty:false,issue:undefined})
      }else if(value.issue?.outcome==='unchanged')publish({issue:undefined})
      else return refresh()
    }
  }
}

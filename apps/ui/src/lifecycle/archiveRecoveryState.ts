import {validArchiveDays,appError,command,isRecord,type Command,type Data,type Target} from '@mirai/contracts'
import {classify,type ActionReport} from '../tabs/tabRecovery'
import {detailCall} from '../projects/projectDetails'

export type ArchiveAction='workspace.archive'|'memory.dismiss'|'memory.generate'|'memory.approve'
export type ArchiveIssue={kind:string;name:string;project?:string}
type Preview={token:string;issues:ArchiveIssue[];names:Record<string,string>}
export type MemoryGuard={expectedMemoryId:string|null;expectedState:string}
type Intent={action:ArchiveAction;days:number;text?:string;guard?:MemoryGuard}|{action:'workspace.archive';preserveFiles:true}
type Snapshot={busy:boolean;deleting?:boolean;deletionFailed?:boolean;generation?:string;pending?:Preview;issue?:ActionReport;retention:string;invalid?:boolean}
type Send=(request:Command)=>Promise<Data>

// Keep the original operation and its receipt across navigation or a reconnect.
// A preview that hasn't been confirmed belongs only to the current visit.
const folderWrites=new Map<string,ReturnType<typeof archiveController>>()
export function folderArchiveFor(target:Target,send:Send){
  const key=JSON.stringify([target.environmentId,target.workspaceId])
  const active=folderWrites.get(key)
  if(active)return active
  const manager=archiveController(target,'',send)
  manager.subscribe(()=>{
    if(manager.awaitingReceipt())folderWrites.set(key,manager)
    else if(folderWrites.get(key)===manager)folderWrites.delete(key)
  })
  return manager
}

export function checkedPreview(result:Data):Preview{
  const {issues,token,projectNames={}}=result
  const kinds=['file','draft','change','branch','terminal','inspection','unchecked']
  if(typeof token!=='string'||!token.trim()||!Array.isArray(issues)||!isRecord(projectNames)||
    Object.values(projectNames).some(name=>typeof name!=='string')||
    !issues.every(item=>item&&kinds.includes(item.kind)&&typeof item.name==='string'&&item.name.trim()&&
      (item.project===undefined||typeof item.project==='string')))throw appError('invalidResponse')
  return {issues,token,names:projectNames as Record<string,string>}
}

export function validRetention(value:string){
  return /^\d+$/.test(value)&&validArchiveDays(Number(value))
}

export function archiveController(target:Target,initial:string,send:Send){
  let state:Snapshot={busy:false,retention:initial}
  let intent:Intent|undefined
  let request:Command|undefined
  let report:ActionReport|undefined
  const listeners=new Set<()=>void>()
  function update(next:Partial<Snapshot>){
    state={...state,...next}
    if(next.issue)state.pending=undefined
    for(const listener of listeners)listener()
  }
  function clear(generation?:string,deleting=false,deletionFailed=false){
    intent=undefined;request=undefined;report=undefined
    update({busy:false,generation,deleting,deletionFailed,pending:undefined,issue:undefined,invalid:false})
  }
  async function inspect(){
    const operation='archive.state'
    const payload=request?{action:request.action,operationId:request.operationId,payload:request.payload}:{}
    const attempts=(report??state.issue)?.attempts.slice(-7)??[]
    update({busy:true,generation:undefined})
    try{
      const {archived,generation,applied,superseded,stopping,processes,deleting=false,deletionFailed=false}=await detailCall(send,command(operation,target,payload))
      if(typeof deleting!=='boolean'||typeof deletionFailed!=='boolean'||typeof archived!=='boolean'||typeof stopping!=='boolean'||typeof processes!=='boolean'||
        archived&&(typeof generation!=='string'||!generation)||
        request&&(typeof applied!=='boolean'||typeof superseded!=='boolean'))throw appError('invalidResponse')
      const current=archived?String(generation):undefined
      const tracking=report?.operation??operation
      attempts.push({operation,result:'ok'})
      if(current&&deleting){clear(current,true,deletionFailed);return}
      if(stopping||processes){
        const issue:ActionReport={intent:'activityArchive',operation:tracking,attempts,outcome:'unknown',cause:'theActivityStillHasRunningProcesses'}
        report=issue
        update({busy:false,issue})
        return
      }
      if(request&&report){
        const restore=request.action==='workspace.restore'
        if(applied&&!superseded&&archived!==restore){clear(current,false,deletionFailed);return}
        const changed=!!superseded||!!applied||archived!==restore||restore&&request.payload.generation!==generation
        const issue:ActionReport={...report,attempts,outcome:changed?'changed':'unchanged',
          cause:changed?'archiveStateChanged':report.cause}
        request=undefined;report=undefined
        if(changed||restore)intent=undefined
        update({busy:false,issue,generation:current})
        return
      }
      if(!archived)throw appError('archiveStateChanged')
      clear(current,false,deletionFailed)
    }catch(error){
      const issue:ActionReport={intent:'activityArchive',operation:report?.operation??operation,cause:classify(error),
        outcome:request?'unknown':'unavailable',attempts:[...attempts,{operation,result:'failed'}]}
      if(request)report=issue
      update({busy:false,issue})
    }
  }
  async function write(action:ArchiveAction|'workspace.restore',payload:Data){
    request=command(action,target,payload)
    report={intent:'activityArchive',operation:action,outcome:'unknown',cause:'unknown',attempts:[]}
    update({busy:true,pending:payload.preserveFiles?state.pending:undefined,issue:undefined})
    try{
      await detailCall(send,request)
      report.attempts.push({operation:action,result:'ok'})
    }catch(error){
      report.cause=classify(error)
      report.attempts.push({operation:action,result:'failed'})
    }
    await inspect()
  }
  function confirm(preview:Preview){
    if(!intent)return
    if('preserveFiles' in intent)return write(intent.action,{token:preview.token,preserveFiles:true})
    const {action,days,text,guard}=intent
    return write(action,{token:preview.token,days,...guard,...action==='memory.generate'&&{authorized:true},...action==='memory.approve'&&{text}})
  }
  async function preview(first=false){
    if(!intent||state.busy)return
    const operation='archive.preview'
    const preserveFiles='preserveFiles' in intent
    update({busy:true,pending:preserveFiles?state.pending:undefined})
    try{
      const data=await detailCall(send,command(operation,target,preserveFiles?{preserveFiles}:{}))
      if(preserveFiles&&data.preserveFiles!==true)throw appError('invalidResponse')
      const result=checkedPreview(data)
      if(first&&!result.issues.length){await confirm(result);return}
      update({busy:false,pending:result,issue:undefined})
    }catch(error){
      const issue:ActionReport={intent:'activityArchive',operation,cause:classify(error),outcome:'unavailable',
        attempts:[...state.issue?.attempts.slice(-7)??[],{operation,result:'failed'}]}
      update({busy:false,issue})
    }
  }
  return {
    get:()=>state,
    awaitingReceipt:()=>!!request,
    subscribe:(listener:()=>void)=>{listeners.add(listener);return ()=>{listeners.delete(listener)}},
    enter(archived:boolean){
      if(state.busy||request)return
      if(archived){intent=undefined;update({pending:undefined});void inspect()}
      else if(state.generation)clear()
    },
    retention(value:string){if(!state.busy&&!state.pending&&!state.issue)update({retention:value,invalid:false})},
    startPreserved(){
      if(state.busy||state.pending||state.issue||state.generation)return
      intent={action:'workspace.archive',preserveFiles:true}
      return preview()
    },
    start(action:ArchiveAction,text?:string,guard?:MemoryGuard){
      if(state.busy||state.pending||state.issue||state.generation)return
      if(!validRetention(state.retention)){update({invalid:true});return}
      intent={action,days:Number(state.retention),text,guard}
      return preview(true)
    },
    restore(){
      if(state.generation&&!state.busy&&!state.issue)return write('workspace.restore',{generation:state.generation})
    },
    confirm(){if(!state.busy&&state.pending)return confirm(state.pending)},
    cancel(){if(!state.busy&&!request)clear(state.generation)},
    recover(){
      if(state.busy)return
      if(request||state.issue?.operation==='archive.state')return inspect()
      if(intent)return preview()
      clear(state.generation)
    }
  }
}

import {appError,command,type Command,type Data,type Target} from '@mirai/contracts'
import {detailCall} from '../projects/projectDetails'
import {classify,type ActionReport} from '../tabs/tabRecovery'

type Send=(request:Command)=>Promise<Data>
type Item={id:string;projectId:string;name:string;path:string|null;reason:string|null;lastAutomaticReason:string|null}
type Preview={items:Item[];token:string}
type Result={removed:number;kept:Item[]}
type Snapshot={busy:boolean;preview?:Preview;result?:Result;issue?:ActionReport}

export function checkedCleanup(reply:Data,target:Target):Preview{
  const {items,token}=reply
  if(!Array.isArray(items)||typeof token!=='string'||!token.trim())throw appError('invalidResponse')
  const ids=new Set<string>()
  for(const item of items){
    if(!item||![item.id,item.projectId,item.name].every(v=>typeof v==='string'&&v.trim())||ids.has(item.id)||
      ![item.path,item.reason,item.lastAutomaticReason].every(v=>v===null||typeof v==='string'&&v.trim())||
      target.worktreeId&&(target.worktreeId!==item.id||target.projectId!==item.projectId))throw appError('invalidResponse')
    ids.add(item.id)
  }
  if(target.worktreeId&&items.length!==1)throw appError('invalidResponse')
  return {items,token}
}

function checkedResult(value:unknown,selected:Item[]):Result{
  if(!Array.isArray(value)||value.length!==selected.length)throw appError('invalidResponse')
  const remaining=new Map(selected.map(item=>[item.id,item]))
  const kept:Item[]=[]
  for(const row of value){
    const item=remaining.get(row?.id)
    if(!item)throw appError('invalidResponse')
    remaining.delete(row.id)
    if(row.state==='preserved'&&typeof row.reason==='string'&&row.reason.trim())kept.push({...item,reason:row.reason})
    else if(row.state!=='done'||row.reason!==null)throw appError('invalidResponse')
  }
  return {removed:selected.length-kept.length,kept}
}

export function cleanupController(target:Target,send:Send){
  const operation=target.worktreeId?'worktree.remove':'cleanup.confirm'
  let value:Snapshot={busy:false}
  let pending:{request:Command;selected:Item[];issue:ActionReport}|undefined
  const listeners=new Set<()=>void>()
  function publish(next:Snapshot){
    value=next
    for(const notify of listeners)notify()
  }
  async function preview(){
    if(value.busy||pending)return
    const operation='cleanup.preview'
    const previous=value.issue
    publish({busy:true,issue:previous})
    try{
      const reply=await detailCall(send,command(operation,target))
      publish({busy:false,preview:checkedCleanup(reply,target)})
    }catch(error){
      publish({busy:false,issue:{operation,intent:'worktreeCleanup',cause:classify(error),outcome:'unavailable',
        attempts:[...previous?.attempts.slice(-7)??[],{operation,result:'failed'}]}})
    }
  }
  function complete(result:Result,issue:ActionReport){
    pending=undefined
    publish({busy:false,result,issue:result.kept.length?{...issue,outcome:'changed',cause:'cleanupPreserved'}:undefined})
  }
  async function verify(){
    if(!pending)return
    const {request,issue,selected}=pending
    const {action,operationId,payload}=request
    const report:ActionReport={...issue,attempts:issue.attempts.slice(-7)}
    const read='cleanup.status'
    publish({...value,busy:true})
    try{
      const reply=await detailCall(send,command(read,target,{action,operationId,payload}))
      if(reply.status==='completed'){
        const result=checkedResult(reply.items,selected)
        report.attempts.push({operation:read,result:'ok'})
        complete(result,report)
        return
      }
      if(reply.status!=='missing'&&reply.status!=='pending')throw appError('invalidResponse')
      report.attempts.push({operation:read,result:'ok'})
      if(reply.status==='missing'){
        report.outcome=issue.cause==='theSelectionChangedReviewThePreview'||issue.cause==='archiveStateChanged'?'changed':'unchanged'
        pending=undefined
      }else report.cause='operationInProgress'
    }catch(error){
      report.attempts.push({operation:read,result:'failed'})
      report.cause=classify(error)
    }
    if(pending)pending.issue=report
    publish({busy:false,issue:report})
  }
  async function confirm(){
    const current=value.preview
    if(value.busy||pending||!current||value.issue)return
    const selected=current.items.filter(item=>item.reason===null)
    if(!selected.length)return
    const request=command(operation,target,{confirmed:true,worktreeIds:selected.map(item=>item.id),token:current.token})
    const issue:ActionReport={operation,intent:'worktreeCleanup',outcome:'unknown',cause:'unknown',attempts:[]}
    pending={request,selected,issue}
    publish({busy:true})
    try{
      const reply=await detailCall(send,request)
      const result=checkedResult(reply.items,selected)
      issue.attempts.push({operation,result:'ok'})
      complete(result,issue)
    }catch(error){
      issue.cause=classify(error)
      issue.attempts.push({operation,result:'failed'})
      await verify()
    }
  }
  return {
    target,preview,confirm,
    get:()=>value,
    subscribe:(notify:()=>void)=>{listeners.add(notify);return ()=>{listeners.delete(notify)}},
    recover:()=>{if(!value.busy)return pending?verify():preview()},
    reset:()=>{if(!pending&&!value.busy)publish({busy:false})}
  }
}

type Policy={days:string;enabled:boolean;current?:number|null;dirty:boolean;busy:boolean;issue?:ActionReport;invalid?:boolean;saved?:boolean;inspectionFailed?:boolean}
export const maxCleanupDays=Math.floor(Number.MAX_SAFE_INTEGER/86400000)
function validDays(days:unknown){
  return days===null||typeof days==='number'&&Number.isInteger(days)&&days>0&&days<=maxCleanupDays
}
export function cleanupPreferences(environmentId:string,send:Send){
  const target={environmentId}
  const read='cleanup.policy',write='cleanup.setPolicy'
  let value:Policy={days:'',enabled:false,busy:false,dirty:false}
  let pending:{days:number|null;report:ActionReport}|undefined
  const listeners=new Set<()=>void>()
  function publish(next:Partial<Policy>){
    value={...value,...next}
    for(const notify of listeners)notify()
  }
  async function refresh(){
    if(value.busy)return
    const previous=pending?.report??value.issue
    const attempts=previous?.attempts.slice(-7)??[]
    publish({busy:true})
    try{
      const {days,inspectionFailed}=await detailCall(send,command(read,target))
      if(!validDays(days)||inspectionFailed!==undefined&&typeof inspectionFailed!=='boolean')throw appError('invalidResponse')
      const current=days as number|null
      attempts.push({operation:read,result:'ok'})
      const status={current,busy:false,inspectionFailed:!!inspectionFailed}
      if(pending&&pending.days!==current||!pending&&value.dirty&&current!==value.current){
        const issue:ActionReport={operation:write,intent:'worktreeCleanup',attempts,outcome:current===value.current?'unchanged':'changed',
          cause:pending?.report.cause??'theSelectionChangedReviewThePreview'}
        pending=undefined
        publish({...status,issue})
        return
      }
      const saved=!!pending
      pending=undefined
      publish({...status,issue:undefined,saved,...saved||!value.dirty?{enabled:current!==null,days:String(current??''),dirty:false,invalid:false}:{}})
    }catch(error){
      const issue:ActionReport={operation:pending?write:read,intent:'worktreeCleanup',cause:classify(error),outcome:pending?'unknown':'unavailable',
        attempts:[...attempts,{operation:read,result:'failed'}]}
      if(pending)pending.report=issue
      publish({busy:false,issue})
    }
  }
  async function save(){
    if(value.busy||value.issue||value.current===undefined)return
    const days=value.enabled?Number(value.days):null
    if(!validDays(days)||days!==null&&!/^\d+$/.test(value.days)){publish({invalid:true});return}
    const report:ActionReport={operation:write,intent:'worktreeCleanup',cause:'unknown',outcome:'unknown',attempts:[]}
    pending={days,report}
    publish({busy:true,saved:false})
    try{
      const result=await detailCall(send,command(write,target,{days,previousDays:value.current}))
      if(result.days!==days)throw appError('invalidResponse')
      report.attempts.push({operation:write,result:'ok'})
    }catch(error){
      report.cause=classify(error)
      report.attempts.push({operation:write,result:'failed'})
    }
    publish({busy:false})
    await refresh()
  }
  return {
    save,refresh,get:()=>value,
    subscribe:(notify:()=>void)=>{listeners.add(notify);return ()=>{listeners.delete(notify)}},
    edit(next:{days:string}|{enabled:boolean}){
      if(!value.busy&&!value.issue)publish({...next,dirty:true,invalid:false,saved:false})
    },
    recover(){
      if(value.busy)return
      if(pending||value.issue?.operation===read||!value.issue)return refresh()
      publish({issue:undefined})
    }
  }
}

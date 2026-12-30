import {appError,command,isRecord,type BaseOperation,type Command,type ConflictFile,type Data,type Target} from '@mirai/contracts'
import {validOperation} from '../explorer/baseRecovery'
import {detailCall} from '../projects/projectDetails'
import {classify,type ActionReport} from '../tabs/tabRecovery'
import {chunks} from './conflictModel'

type Snapshot={files:string[];data:ConflictFile|null;op:BaseOperation;version:string}
type Draft={revision:string;file:string;text:string}
type State={done?:boolean;view?:Snapshot;text:string;previous?:Draft;busy?:boolean;issue?:ActionReport;review?:boolean;running?:boolean}
type Action='base.resolve'|'base.finish'|'base.abort'|'base.resume'|'base.preserve'
type Pending={action:Action;payload:Data;operationId:string}
const readable=(op:BaseOperation)=>op.stage==='merge'||op.stage==='restoreConflict'
const validPath=(file:unknown)=>typeof file==='string'&&!!file&&!file.includes('\0')&&!/^(?:[a-z]:[\\/]|\\)/i.test(file)&&
  file.split('/').every(part=>part&&part!=='.'&&part!=='..'&&part.toLowerCase()!=='.git')

export function checkedRecovery(value:unknown):BaseOperation|null{
  if(value===null)return null
  if(!validOperation(value)||typeof value.version!=='string'||!value.version||
    value.stashAvailable!==undefined&&typeof value.stashAvailable!=='boolean'||
    value.stash!==undefined&&!/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/.test(value.stash)||
    value.collisions?.some(file=>!validPath(file))||
    value.stage==='recovery'&&(value.stashAvailable===true&&!value.stash||typeof value.stashAvailable!=='boolean'))throw appError('invalidResponse')
  return value
}

export function checkedConflict(reply:unknown,operation:BaseOperation,file?:string):Snapshot{
  if(!isRecord(reply)||!validOperation(reply.op)||reply.op.id!==operation.id||reply.op.stage!==operation.stage||
    !readable(reply.op)||typeof reply.version!=='string'||!reply.version||!Array.isArray(reply.files)||
    !reply.files.every(validPath)||new Set(reply.files).size!==reply.files.length)throw appError('invalidResponse')
  const {data,files}=reply
  if(files.length===0?data!==null:!isRecord(data)||!files.includes(data.file)||
    file!==undefined&&files.includes(file)&&data.file!==file||typeof data.revision!=='string'||!data.revision||
    typeof data.binary!=='boolean'||data.mine===null&&data.incoming===null||
    ![data.mine,data.incoming,data.result,data.ancestor].every(item=>item===null||typeof item==='string'))
    throw appError('invalidResponse')
  return reply as unknown as Snapshot
}

export function conflictController(target:Target,op:BaseOperation,send:(request:Command)=>Promise<Data>,notify:()=>void){
  const listeners=new Set<()=>void>()
  const drafts=new Map<string,Draft>()
  let state:State={text:''},pending:Pending|undefined,requested:string|undefined
  function publish(next:State){
    state=next
    for(const listener of listeners)listener()
  }
  function show(view:Snapshot){
    const {data}=view
    const previous=[...drafts.values()].reverse().find(d=>d.file===data?.file&&d.revision!==data.revision||!view.files.includes(d.file))
    publish({view,text:data?(drafts.get(data.revision)?.text??data.result??''):'',previous})
  }
  function edit(text:string){
    const data=state.view?.data
    if(state.busy||state.issue||!data||data.binary)return
    if(text===data.result)drafts.delete(data.revision)
    else drafts.set(data.revision,{revision:data.revision,file:data.file,text})
    publish({...state,text})
  }
  async function read(file?:string){
    if(state.busy||pending||state.done||!readable(op))return
    const operation='base.read'
    const attempts=state.issue?.attempts.slice(-7)??[]
    requested=file
    publish({...state,busy:true})
    try{
      show(checkedConflict(await detailCall(send,command(operation,target,{id:op.id,file})),op,file))
    }catch(error){
      attempts.push({operation,result:'failed'})
      const cause=classify(error)
      publish({...state,busy:false,issue:{operation,intent:'conflict',cause,outcome:'unavailable',attempts}})
      if(cause==='baseStale')notify()
    }
  }
  function finished(){
    pending=undefined
    drafts.clear()
    publish({text:'',done:true})
    notify()
  }
  async function verify(request:Pending,issue:ActionReport){
    const attempts=issue.attempts.slice(-7)
    const operation='base.pending'
    try{
      const {status,op:current}=await detailCall(send,command(operation,target,request))
      if(current!==null&&!validOperation(current))throw appError('invalidResponse')
      if(status==='confirmed'){
        if(request.action!=='base.resolve'||current?.id!==op.id||current.stage!==op.stage){finished();return}
        pending=undefined
        drafts.delete(String(request.payload.revision))
        publish({text:''})
        await read()
        return
      }
      if(status!=='unchanged'&&status!=='changed'&&status!=='unknown'&&status!=='running')throw appError('invalidResponse')
      attempts.push({operation,result:'ok'})
      const same=current?.id===op.id&&current.stage===op.stage
      const outcome=status==='running'||!same?'unknown':status
      if(outcome!=='unknown')pending=undefined
      publish({view:state.view,text:state.text,previous:state.previous,review:outcome==='unknown'&&status!=='running',
        running:status==='running',issue:{...issue,outcome,attempts}})
    }catch{
      attempts.push({operation,result:'failed'})
      publish({...state,busy:false,review:false,running:false,issue:{...issue,outcome:'unknown',attempts}})
    }
  }
  async function submit(action:Action,choice?:string,dirty=false,current=op){
    const {view}=state
    const data=view?.data
    if(state.busy||state.issue||state.done||pending||readable(op)&&!view)return
    if(action==='base.finish'&&(!view||view.files.length)||action==='base.abort'&&op.stage!=='merge')return
    if(action==='base.preserve'||action==='base.resume'){
      if(current.id!==op.id||current.stage!==op.stage||current.version!==op.version||readable(current)||!current.version)return
      if(action==='base.preserve'?(current.stage!=='recovery'||!current.stashAvailable||!current.stash):current.stage==='recovery')return
    }
    const payload:Data={id:op.id,version:view?.version??current.version}
    if(action==='base.resolve'){
      if(!data||!choice||choice==='text'&&(data.binary||chunks(state.text).length))return
      Object.assign(payload,{file:data.file,revision:data.revision,choice,...(choice==='text'?{result:state.text}:{})})
    }
    const issue:ActionReport={operation:action,intent:'conflict',cause:'treeDraftPending',outcome:'unchanged',attempts:[]}
    if(dirty){publish({...state,issue});return}
    const operationId=crypto.randomUUID()
    const request={operationId,action,payload}
    pending=request
    publish({...state,busy:true})
    try{
      const result=await detailCall(send,command(action,target,{...payload,operationId},operationId))
      if(action==='base.resolve'){
        const next=checkedConflict(result,op)
        if(next.files.includes(payload.file as string))throw appError('invalidResponse')
        pending=undefined
        drafts.delete(String(payload.revision))
        show(next)
      }else{
        if(result.op!==null&&!validOperation(result.op))throw appError('invalidResponse')
        finished()
      }
    }catch(error){
      issue.cause=classify(error)
      issue.attempts.push({operation:action,result:'failed'})
      await verify(request,issue)
    }
  }
  async function recover(){
    const {issue}=state
    if(state.busy||!issue)return
    if(pending){
      publish({...state,busy:true})
      await verify(pending,issue)
    }else if(readable(op))await read(issue.operation==='base.read'?requested:state.view?.data?.file)
    else{publish({text:''});notify()}
  }
  async function review(){
    if(!state.review||state.busy)return
    pending=undefined
    notify()
    if(readable(op))await read(state.view?.data?.file)
    else publish({text:''})
  }
  function dismiss(){
    if(!pending&&!state.busy&&state.issue?.outcome==='unchanged')publish({...state,issue:undefined})
  }
  return {read,edit,submit,recover,review,dismiss,get:()=>state,
    subscribe(listener:()=>void){listeners.add(listener);return ()=>{listeners.delete(listener)}},
    idle:()=>!listeners.size&&!pending&&!drafts.size&&!state.busy}
}

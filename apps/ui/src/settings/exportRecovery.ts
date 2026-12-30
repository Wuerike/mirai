import {appError} from '@mirai/contracts'
import {classify,type ActionReport} from '../tabs/tabRecovery'

type Doc='settings'|'keys'
export type ExportKind='read'|'preview'|'save'
type Preview={text:string;omitted:string[]}
type State={doc?:Doc;source?:string;preview?:Preview&{count:number};kind?:ExportKind;issue?:ActionReport;busy?:boolean;operationId?:string;result?:'saved'|'cancelled'}
type Dependencies={
 read:()=>Promise<unknown>
 build:(doc:Doc,source:string)=>Promise<Preview>
 write:(doc:Doc,text:string,id:string)=>Promise<unknown>
 verify:(id:string)=>Promise<unknown>
}
function receipt(value:unknown){
 const result=value as {status:string;cause?:unknown}
 if(result?.status==='saved'||result?.status==='cancelled'||result?.status==='changed'||result?.status==='failed'||result?.status==='unknown')return result
 throw appError('invalidResponse')
}
export function exportController(api:Dependencies){
 let state:State={}
 const listeners=new Set<()=>void>()
 function set(next:State){
  state=next
  for(const listener of listeners)listener()
 }
 function report(kind:ExportKind,outcome:ActionReport['outcome'],cause:string,attempts:ActionReport['attempts']){
  const operation=kind==='read'?'preferences:open':'preferences:export'
  const issue:ActionReport={operation,intent:'settings',cause,outcome,attempts:[...state.issue?.attempts.slice(-6)??[],...attempts]}
  set({...state,kind,busy:false,issue})
 }
 async function read(doc:Doc){
  const files=await api.read() as Record<Doc,unknown>
  const source=files?.[doc]
  if(typeof source!=='string')throw appError('invalidResponse')
  return source
 }
 async function preview(doc:Doc){
  if(state.busy||state.issue?.outcome==='unknown')return
  set({doc,busy:true,issue:state.doc===doc?state.issue:undefined,kind:state.doc===doc?state.kind:undefined})
  let source:string
  try{source=await read(doc)}
  catch(error){return report('read','unavailable',classify(error),[{operation:'preferences:open',result:'failed'}])}
  try{
   const result=await api.build(doc,source)
   set({doc,source,preview:{...result,count:Object.keys(JSON.parse(result.text)).length}})
  }catch(error){report('preview','unavailable',classify(error),[{operation:'preferences:export',result:'failed'}])}
 }
 async function save(){
  const {doc,source,preview,operationId,issue,busy}=state
  if(!doc||!preview||!preview.count||busy||issue&&(state.kind!=='save'||issue.outcome==='changed'))return
  const verify=issue?.outcome==='unknown'
  const id=verify?operationId:crypto.randomUUID()
  if(!id)return
  set({...state,busy:true,result:undefined,operationId:id})
  const attempts:ActionReport['attempts']=[]
  let result:ReturnType<typeof receipt>|undefined
  let cause:string|undefined
  if(!verify){
   try{
    if(await read(doc)!==source)return report('read','changed','deliveryStateChanged',[{operation:'preferences:open',result:'ok'}])
   }catch(error){return report('read','unavailable',classify(error),[{operation:'preferences:open',result:'failed'}])}
   try{result=receipt(await api.write(doc,preview.text,id))}
   catch(error){cause=classify(error);attempts.push({operation:'preferences:export',result:'failed'})}
  }
  if(!result)try{result=receipt(await api.verify(id))}
  catch(error){return report('save','unknown',cause??classify(error),[...attempts,{operation:'preferences:exportStatus',result:'failed'}])}
  if(result.status==='saved'||result.status==='cancelled'){
   set({doc,source,preview,result:result.status})
   return
  }
  attempts.push({operation:verify||attempts.length?'preferences:exportStatus':'preferences:export',result:'failed'})
  const reason=result.cause==='EACCES'||result.cause==='ENOSPC'||result.cause==='invalidContent'?result.cause:cause??'unconfirmed'
  report('save',result.status==='failed'?'unchanged':result.status==='changed'?'changed':'unknown',reason,attempts)
 }
 function retry(){
  if(state.kind!=='save'&&state.doc)return preview(state.doc)
  if(state.issue?.outcome==='changed')return dismiss()
  return save()
 }
 function dismiss(){if(!state.busy)set({})}
 return {preview,save,retry,dismiss,get:()=>state,subscribe:(listener:()=>void)=>{listeners.add(listener);return ()=>{listeners.delete(listener)}}}
}

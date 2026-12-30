import {appError} from '@mirai/contracts'
import {readConfig,configPosition} from '../../../../packages/contracts/src/jsonc'
import {invalidSetting} from '../../../../packages/contracts/src/catalog'
import {invalidBindingIndex} from '../../../../packages/contracts/src/bindings'
import {classify,type ActionReport} from '../tabs/tabRecovery'

type Doc='settings'|'keys'
type File={doc:Doc;reference:boolean;base:string;text:string}
type Task={doc:Doc;reference:boolean}
type Problem={kind:'syntax'|'shape'|'preference'|'binding';line:number;column:number;key?:string;symbol?:boolean}
type Snapshot={file?:File;opening?:Task;busy?:boolean;problem?:Problem;issue?:ActionReport}

export function jsonProblem(doc:Doc,text:string,reference=false):Problem|undefined{
 try{
  const value=readConfig(text,doc==='keys')
  if(reference)return
  if(doc==='settings'){
   const key=invalidSetting(value as Record<string,unknown>)
   if(key)return {kind:'preference',key,...configPosition(text,key)}
  }else{
   const index=invalidBindingIndex(value as unknown[])
   if(index>=0)return {kind:'binding',...configPosition(text,index)}
  }
 }catch(error){
  const match=error instanceof Error?/^(\d+):(\d+) (\w+)/.exec(error.message):undefined
  return {kind:match?.[3]==='Expected'?'shape':'syntax',line:Number(match?.[1]??1),column:Number(match?.[2]??1),symbol:match?.[3]==='InvalidSymbol'}
 }
}

function failure(operation:'preferences:open'|'preferences:defaults'|'preferences:save',error:unknown):ActionReport{
 return {operation,intent:'settings',cause:classify(error),outcome:operation==='preferences:save'?'unknown':'unavailable',
  attempts:[{operation,result:'failed'}]}
}
export function jsonController(read:(reference:boolean)=>Promise<unknown>,write:(file:File,verify:boolean)=>Promise<boolean|ActionReport>){
 let state:Snapshot={}
 const listeners=new Set<()=>void>()
 function set(next:Snapshot){
  state=next
  for(const listener of listeners)listener()
 }
 function report(issue:ActionReport){
  const attempts=[...state.issue?.attempts.slice(-6)??[],...issue.attempts]
  set({...state,busy:false,issue:{...issue,attempts}})
 }
 async function open(doc:Doc,reference:boolean){
  if(state.busy||state.file)return
  const same=state.opening?.doc===doc&&state.opening.reference===reference
  set({opening:{doc,reference},busy:true,issue:same?state.issue:undefined})
  try{
   const result=await read(reference)
   const text=(result as Record<Doc,unknown>|undefined)?.[doc]
   if(typeof text!=='string')throw appError('invalidResponse')
   const problem=jsonProblem(doc,text,reference)
   if(reference&&problem)throw appError('invalidResponse')
   set({file:{doc,reference,text,base:text},problem})
  }catch(error){report(failure(reference?'preferences:defaults':'preferences:open',error))}
 }
 async function save(){
  const {file,issue,busy}=state
  if(!file||file.reference||busy)return
  const problem=jsonProblem(file.doc,file.text)
  if(problem){set({file,problem});return}
  set({file,busy:true,issue})
  try{
   const result=await write(file,issue?.outcome==='unknown')
   // On a conflict, the profile now holds the local text and owns the choice.
   if(typeof result==='boolean')set({})
   else report(result)
  }catch(error){report(failure('preferences:save',error))}
 }
 function edit(text:string){
  if(!state.file||state.file.reference||state.busy||state.issue?.outcome==='unknown')return
  set({file:{...state.file,text}})
 }
 function close(){
  if(!state.busy&&state.issue?.outcome!=='unknown')set({})
 }
 return {open,edit,save,close,get:()=>state,subscribe:(listener:()=>void)=>{listeners.add(listener);return ()=>{listeners.delete(listener)}}}
}

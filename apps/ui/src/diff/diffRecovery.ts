import {appError,command,isRecord,type Command,type Data,type FileDiffVersions,type Target} from '@mirai/contracts'
import {detailCall} from '../projects/projectDetails'
import {classify,type ActionReport} from '../tabs/tabRecovery'

export const parts=['committed','staged','working'] as const
type Part=typeof parts[number]
type Comparison={patches:Partial<Record<Part,string>>;missing:Part[];versions?:FileDiffVersions;previousPath?:string}
type Snapshot={value?:Comparison;busy?:boolean;issue?:ActionReport;stale?:boolean}

function patch(text:unknown){
  if(typeof text!=='string'||text.includes('\0')||text&&!/^(?:diff --(?:git|cc|combined) |\* Unmerged path )/.test(text))throw appError('invalidResponse')
  return text
}

function versions(value:unknown,empty:boolean):FileDiffVersions{
  if(isRecord(value)){
    if(value.kind==='binary'||value.kind==='unavailable')return {kind:value.kind}
    if(value.kind==='text'&&(empty||value.original!==null||value.modified!==null)&&
      (value.original===null||typeof value.original==='string')&&(value.modified===null||typeof value.modified==='string'))
      return {kind:'text',original:value.original,modified:value.modified}
  }
  throw appError('invalidResponse')
}

export function checkedDiff(data:unknown,file?:string,staged=false):Comparison{
  if(!isRecord(data)||typeof data.path!=='string'||!data.path||data.file!==file)throw appError('invalidResponse')
  if(file!==undefined){
    const diff=patch(data.diff)
    const previousPath=data.previousPath
    if(previousPath!==undefined&&(typeof previousPath!=='string'||/^(?:[a-z]:|\\)/i.test(previousPath)||previousPath.includes('\0')||
      previousPath.split('/').some(part=>!part||part==='.'||part==='..'||part.toLowerCase()==='.git')))throw appError('invalidResponse')
    return {patches:{[staged?'staged':'working']:diff},missing:[],previousPath,versions:versions(data.versions,!diff)}
  }
  const missing=data.missing===undefined?[]:data.missing
  if(!Array.isArray(missing)||missing.length>=parts.length||new Set(missing).size!==missing.length||
    !missing.every(key=>parts.includes(key)))throw appError('invalidResponse')
  return {patches:{committed:patch(data.committed),staged:patch(data.staged),working:patch(data.working)},missing}
}

export function diffReader(send:(request:Command)=>Promise<Data>,target:Target,file?:string,staged=false){
  let state:Snapshot={}
  let sequence=0
  const listeners=new Set<()=>void>()
  function publish(value:Snapshot){
    state=value
    for(const notify of listeners)notify()
  }
  async function read(){
    const id=++sequence
    const operation='worktree.diff'
    const previous=state.value
    const attempts=state.issue?.attempts.slice(-7)??[]
    publish({...state,busy:true})
    try{
      const request=command(operation,target,{inspectDiff:true,revision:id,...(file===undefined?{}:{file,staged})})
      const value=checkedDiff(await detailCall(send,request),file,staged)
      if(id!==sequence)return
      const partial=value.missing.length||value.versions?.kind==='unavailable'&&!!value.patches[staged?'staged':'working']
      if(!partial){publish({value});return}
      attempts.push({operation,result:'ok'})
      publish({value,issue:{operation,intent:'diff',cause:'partial',outcome:'unavailable',attempts}})
    }catch(error){
      if(id!==sequence)return
      attempts.push({operation,result:'failed'})
      publish({value:previous,stale:!!previous,issue:{operation,intent:'diff',cause:classify(error),outcome:'unavailable',attempts}})
    }
  }
  return {read,get:()=>state,subscribe(notify:()=>void){listeners.add(notify);return ()=>{listeners.delete(notify)}}}
}

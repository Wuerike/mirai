import {appError,isRecord,type BaseInfo} from '@mirai/contracts'
import {classify,type ActionReport} from '../tabs/tabRecovery'

export type Reading<T>={busy?:boolean;issue?:ActionReport;value?:T}
export type BaseMonitor=Reading<BaseInfo> & {read:(remote?:string)=>Promise<void>}
const text=(s:unknown)=>typeof s==='string'&&s.trim()!==''&&!s.includes('\0')
export function checkedBase(value:unknown):BaseInfo{
 if(isRecord(value)&&text(value.label)){
  if(value.local===true&&value.choices===undefined&&value.count===undefined)return {label:String(value.label),local:true}
  if(value.local===undefined&&Array.isArray(value.choices)&&value.choices.length>1&&value.choices.every(text)&&
     new Set(value.choices).size===value.choices.length&&value.count===undefined)return {label:String(value.label),choices:value.choices}
  if(value.local===undefined&&value.choices===undefined&&text(value.commit)&&text(value.head)&&
     typeof value.count==='number'&&Number.isSafeInteger(value.count)&&value.count>=0)
    return {label:String(value.label),count:value.count,commit:String(value.commit),head:String(value.head)}
 }
 throw appError('invalidResponse')
}

export function monitorBase<T>(load:(remote?:string)=>Promise<T>,emit:(state:Reading<T>)=>void){
 let generation=0,stopped=false,choosing=false
 async function read(remote?:string){
  if(stopped||choosing)return
  const id=++generation
  choosing=remote!==undefined
  emit({busy:true})
  try {
   const value=await load(remote)
   if(generation===id)emit({value})
  }catch(error){
   if(generation===id)emit({issue:{intent:'base',operation:'base.check',cause:classify(error),
    outcome:'unavailable',attempts:[{operation:'base.check',result:'failed'}]}})
  }finally{if(generation===id)choosing=false}
 }
 const timer=setInterval(()=>void read(),300000)
 void read()
 return {read,stop(){stopped=true;generation++;clearInterval(timer)}}
}

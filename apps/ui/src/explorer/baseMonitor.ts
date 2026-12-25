import type {BaseInfo} from '@mirai/contracts'
export type Reading<T>={busy?:boolean;error?:string;value?:T}
export type BaseMonitor=Reading<BaseInfo> & {read:(remote?:string)=>Promise<void>}
export function monitorBase<T>(load:(remote?:string)=>Promise<T>,emit:(state:Reading<T>)=>void){
 let generation=0
 async function read(remote?:string){
  const id=++generation
  emit({busy:true})
  try {
   const value=await load(remote)
   if(generation===id)emit({value})
  }catch(error){if(generation===id)emit({error:error instanceof Error?error.message:String(error)})}
 }
 const timer=setInterval(()=>void read(),300000)
 void read()
 return {read,stop(){generation++;clearInterval(timer)}}
}

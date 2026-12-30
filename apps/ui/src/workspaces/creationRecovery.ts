import {appError,command,type Command,type Data,type Target} from '@mirai/contracts'
import {classify} from '../tabs/tabRecovery'

type Send=(request:Command)=>Promise<Data>
export type CreationFailure={state:'missing'|'pending'|'running'|'closed'|'unknown';cause:string}
type Result={target:Target}|(CreationFailure&{error?:unknown})

async function timed(send:Send,request:Command){
  let timer:ReturnType<typeof setTimeout>|undefined
  try{
    return await Promise.race([send(request),new Promise<never>((_,reject)=>{
      timer=setTimeout(()=>reject(Object.assign(Error(),{code:'ETIMEDOUT'})),40000)
    })])
  }finally{clearTimeout(timer)}
}

export async function previewPath(send:Send,environmentId:string,title:string){
  const result=await timed(send,command('workspace.preview',{environmentId},{title}))
  if(typeof result?.path!=='string'||!result.path.trim())throw appError('invalidResponse')
  return result.path
}

function created(result:unknown,environmentId:string){
  const {target,path}=result as {target?:Target;path?:unknown}
  if(target?.environmentId!==environmentId||typeof target.workspaceId!=='string'||!target.workspaceId.trim()||
    typeof path!=='string'||!path.trim())throw appError('invalidResponse')
  return {target:{environmentId,workspaceId:target.workspaceId}}
}

export async function resolveCreation(send:Send,request:Command,previous?:CreationFailure):Promise<Result>{
  const {target,operationId,payload}=request
  let error:unknown
  if(!previous||previous.state==='pending'){
    try{return created(await timed(send,request),target.environmentId)}
    catch(reason){error=reason}
  }
  try{
    const {status,result}=await timed(send,command('workspace.created',target,{operationId,payload}))
    if(status==='created')return created(result,target.environmentId)
    if(status==='missing'||status==='running'||status==='pending'||status==='closed')
      return {state:status,cause:error?classify(error):previous?.cause??'unknown',error}
    throw appError('invalidResponse')
  }catch(reason){return {state:'unknown',cause:classify(reason)}}
}

import {appError,command,type Command,type Data,type Target} from '@mirai/contracts'
import {classify,type ActionReport} from '../tabs/tabRecovery'

type Send=(request:Command)=>Promise<Data>
export type ProbeResult={path:string}|{issue:ActionReport}
const operation='workspace.verifyAccess'
export function probeFailure(cause:string,previous?:ActionReport):ActionReport{
  const uncertain=['invalidResponse','unknown','serviceDisconnected','ETIMEDOUT','ECONNRESET','environmentUnavailable']
  return {intent:'directoryAccess',operation,cause,
    outcome:uncertain.includes(cause)?'unknown':cause==='removeProbeFailed'?'changed':'unavailable',
    attempts:[...previous?.attempts.slice(-7)??[],{operation,result:'failed'}]}
}

export function accessChecks(send:Send){
  const pending=new Map<string,Promise<ProbeResult>>()
  async function verify(target:Target,previous?:ActionReport):Promise<ProbeResult>{
    let timer:ReturnType<typeof setTimeout>|undefined
    try{
      const result=await Promise.race([send(command(operation,target)),new Promise<never>((_,reject)=>{
        timer=setTimeout(()=>reject(Object.assign(Error(),{code:'ETIMEDOUT'})),30000)
      })])
      if(result?.writable!==true||typeof result.path!=='string'||!result.path.trim()||result.path.includes('\0'))
        throw appError('invalidResponse')
      return {path:result.path}
    }catch(error){return {issue:probeFailure(classify(error),previous)}}
    finally{clearTimeout(timer)}
  }
  return (target:Target,previous?:ActionReport)=>{
    const key=JSON.stringify([target.environmentId,target.workspaceId,target.projectId,target.worktreeId])
    const active=pending.get(key)
    if(active)return active
    const check=verify(target,previous).finally(()=>pending.delete(key))
    pending.set(key,check)
    return check
  }
}

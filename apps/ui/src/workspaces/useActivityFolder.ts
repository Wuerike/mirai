import {appError,command,type Target} from '@mirai/contracts'
import {useLayoutEffect,useMemo,useRef,useState} from 'react'
import {classify,type ActionReport} from '../tabs/tabRecovery'
import {stripKey} from '../tabs/useTabStrips'
import type {EnvironmentView} from '../serviceRecovery'
import type {Activity} from './WorkspaceForm'
import {detailCall} from '../projects/projectDetails'
import {observeFolderFailures} from '../settings/bridge'

const operation='workspace.checkFolder'
export function folderIssue(cause:string):ActionReport{
  const offline=['serviceDisconnected','connectionClosed','environmentUnavailable','ECONNRESET'].includes(cause)
  return {intent:offline?'service':'directoryAccess',operation,cause,
    outcome:['ENOENT','EACCES','theActivityFolderIdentityChanged'].includes(cause)?'unavailable':'unknown',
    attempts:[{operation,result:'failed'}]}
}

async function inspect(target:Target,path:string){
  try{
    const api=window.mirai
    if(!api)throw appError('serviceDisconnected')
    const result=await detailCall(req=>api.command(req),command(operation,target))
    if(result?.path!==path)throw appError('invalidResponse')
    switch(result.status){
      case 'available':return
      case 'missing':return folderIssue('ENOENT')
      case 'denied':return folderIssue('EACCES')
      case 'changed':return folderIssue('theActivityFolderIdentityChanged')
      case 'unknown':return folderIssue('unknown')
      default:throw appError('invalidResponse')
    }
  }catch(error){return folderIssue(classify(error))}
}

type Visit={target:Target;path:string}
type Check={visit:Visit;issue?:ActionReport;busy?:boolean}

export function useActivityFolder(activity:Activity|undefined,environment:EnvironmentView|undefined){
  const environmentId=activity?.target.environmentId,workspaceId=activity?.id,path=activity?.path
  const connected=environment?.connected&&!environment.busy
  // A new visit (including A → B → A or reconnect) never inherits a previous success.
  const visit=useMemo(()=>connected&&environmentId&&workspaceId&&path!==undefined?
    {target:{environmentId,workspaceId},path}:undefined,[connected,environmentId,workspaceId,path])
  const [result,setResult]=useState<Check>()
  const [blocked,setBlocked]=useState(()=>new Set<string>())
  const current=result?.visit===visit?result:undefined
  const retry=useRef<()=>void>(undefined)
  useLayoutEffect(()=>{
    if(!visit)return
    const key=stripKey(visit.target)
    let active=true,pending=false,failed=false
    function check(){
      if(!visit||!active||pending)return
      pending=true
      if(failed)setResult(previous=>previous?.visit===visit?{...previous,busy:true}:previous)
      void inspect(visit.target,visit.path).then(issue=>{
        if(!active)return
        pending=false
        failed=!!issue
        setResult(previous=>!issue&&previous?.visit===visit&&!previous.issue?previous:{visit,issue})
        setBlocked(previous=>{
          if(previous.has(key)===!!issue)return previous
          const next=new Set(previous)
          if(issue)next.add(key)
          else next.delete(key)
          return next
        })
      })
    }
    retry.current=check
    check()
    window.addEventListener('focus',check)
    const stop=observeFolderFailures(target=>{
      if(!failed&&key===stripKey(target))check()
    })
    return ()=>{active=false;retry.current=undefined;stop();window.removeEventListener('focus',check)}
  },[visit])
  const issue=activity?environment?.failure??current?.issue:undefined
  return {ready:!!current&&!issue,issue,busy:environment?.busy||current?.busy,retry:()=>retry.current?.(),blocked}
}

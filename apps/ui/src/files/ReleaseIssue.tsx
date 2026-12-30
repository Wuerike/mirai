import {appError,command,isRecord,type Target} from '@mirai/contracts'
import {useSyncExternalStore} from 'react'
import {detailCall} from '../projects/projectDetails'
import {classify} from '../tabs/tabRecovery'
import {FileIssue} from './FileIssue'

type Lease={target:Target;path:string;editorId:string}
type Pending=Lease & {busy:boolean;cause:string}
let pending:Pending[]=[]
const listeners=new Set<()=>void>()
function update(editorId:string,entry?:Pending){
  pending=pending.filter(item=>item.editorId!==editorId)
  if(entry)pending.unshift(entry)
  for(const listener of listeners)listener()
}

async function change({target,path,editorId}:Lease,held:boolean){
  const call=(action:string)=>detailCall(req=>window.mirai!.command(req),command(action,target,{path,editorId}))
  try{
    const result=await call(held?'files.hold':'files.release')
    if(!isRecord(result)||Object.keys(result).length)throw appError('invalidResponse')
  }catch(error){
    const check=await call('files.held')
    if(check.held!==held)throw error
  }
}

export function reserveEditor(target:Target,path:string,editorId:string){
  return change({target,path,editorId},true)
}

export async function releaseEditor(target:Target,path:string,editorId:string){
  const lease={target,path,editorId}
  const previous=pending.find(item=>item.editorId===editorId)
  if(previous?.busy)return
  if(previous)update(editorId,{...previous,busy:true})
  try{
    await change(lease,false).catch(()=>change(lease,false))
    if(previous)update(editorId)
  }catch(error){update(editorId,{...lease,cause:classify(error),busy:false})}
}

export function ReleaseIssue({activity}: {activity:Target}){
  const items=useSyncExternalStore(listener=>{listeners.add(listener);return ()=>listeners.delete(listener)},()=>pending)
  const item=items.find(({target})=>target.environmentId===activity.environmentId&&target.workspaceId===activity.workspaceId&&
    (!!target.workspaceId||target.sessionId===activity.sessionId))
  if(!item)return null
  return <FileIssue key={item.editorId} operation="files.release" cause={item.cause} state="unknown" busy={item.busy}
      recover={()=>void releaseEditor(item.target,item.path,item.editorId)}/>
}

import {appError,ApplicationError,command,isMessage,type Command,type Data,type Target} from '@mirai/contracts'
import {ancestors} from './tree'
import {detailCall} from '../projects/projectDetails'
import {classify,type ActionReport} from '../tabs/tabRecovery'

export type TrashState={
  paths:string[];total:number;busy:boolean;visible:boolean;issue?:ActionReport
  identities?:string[];removed?:string[];review?:boolean
}
type Send=(request:Command)=>Promise<Data>
const refused=new Set(['couldNotMoveToTrash','systemTrashIsUnavailableGio','treeTransferStopped','treeDraftPending',
  'activityArchived','activityFolderUnavailable','activityUnavailable','unknownActivity','treeItemChanged','ENOENT','ENOTDIR',
  'EACCES','ENOSPC','invalidPath','invalidPaths','linkOutsideTheFileTree','pathOutsideTheSelectedArea','selectAtLeastOneItem',
  'checkoutUnavailable','checkoutUnavailableInThisActivity','worktreeUnavailableInThisActivity'])

export function trashSelection(paths:string[]){
  const selected=new Set(paths)
  return [...selected].filter(path=>path&&!path.split('/').some(p=>!p||p==='.'||p==='..'||p.includes('\0'))&&
    !ancestors(path).some(parent=>selected.has(parent)))
}
function checkedTrash(result:Data,paths:string[]){
  const {trashed,issue,error}=result
  if(!Array.isArray(trashed)||!trashed.length||trashed.length>paths.length||
    trashed.some((path,i)=>path!==paths[i])||
    (trashed.length===paths.length?!!issue||!!error:!isMessage(issue)))throw appError('invalidResponse')
  return {removed:trashed as string[],cause:isMessage(issue)?classify(new ApplicationError(issue)):undefined}
}

export function trashController(target:Target,send:Send,pending:(path:string)=>boolean){
  let state:TrashState|undefined
  let request:Command|undefined
  const listeners=new Set<()=>void>()
  function publish(next?:TrashState){
    state=next
    for(const listener of listeners)listener()
  }
  function failure(operation:'files.trash'|'files.trashPreview',cause:string,previous?:ActionReport):ActionReport{
    return {intent:'treeTrash',operation,cause,outcome:cause==='treeItemChanged'?'changed':'unchanged',
      attempts:[...previous?.attempts.slice(-7)??[],{operation,result:'failed'}]}
  }
  async function preview(current:TrashState,dirty=false){
    const operation='files.trashPreview'
    const {paths,total}=current
    publish({paths,total,busy:true,visible:true})
    try{
      if(dirty||paths.some(pending))throw appError('treeDraftPending')
      const {identities}=await detailCall(send,command(operation,target,{paths}))
      if(!Array.isArray(identities)||identities.length!==paths.length||identities.some(id=>typeof id!=='string'||!id))
        throw appError('invalidResponse')
      publish({paths,total,busy:false,visible:true,identities})
    }catch(error){
      publish({paths,total,busy:false,visible:true,issue:failure(operation,classify(error),current.issue)})
    }
  }
  function apply(current:TrashState,result:Data,previous?:ActionReport){
    const {paths,total}=current
    const {removed,cause}=checkedTrash(result,paths)
    const left=paths.slice(removed.length)
    const issue=cause?failure('files.trash',cause):undefined
    if(issue){
      issue.outcome='changed'
      if(previous)issue.attempts=previous.attempts
    }
    request=undefined
    publish({paths:left,total,busy:false,visible:!!left.length,removed,issue})
  }
  async function inspect(current:TrashState,original:Command,issue:ActionReport){
    const operation='files.trashStatus'
    const {action,payload,operationId}=original
    const attempts=issue.attempts.slice(-7)
    publish({...current,busy:true})
    let review=false
    try{
      const {status,result}=await detailCall(send,command(operation,target,{action,payload,operationId}))
      if(status==='confirmed'){
        apply(current,result as Data,{...issue,attempts:[...attempts,{operation,result:'ok'}]})
        return
      }
      if(!['pending','unknown','changed','unchanged'].some(item=>item===status))throw appError('invalidResponse')
      attempts.push({operation,result:'ok'})
      if(status==='changed'||status==='unchanged'){
        request=undefined
        publish({...current,busy:false,visible:true,issue:{...issue,outcome:status,attempts,
          cause:status==='changed'?'treeItemChanged':issue.cause}})
        return
      }
      review=status==='unknown'
    }catch{attempts.push({operation,result:'failed'})}
    publish({...current,busy:false,review,issue:{...issue,outcome:'unknown',attempts}})
  }
  return {
    get:()=>state,
    subscribe:(listener:()=>void)=>{listeners.add(listener);return ()=>{listeners.delete(listener)}},
    start(selection:string[],dirty=false){
      if(state){if(!state.busy&&!state.removed)publish({...state,visible:true});return}
      const paths=trashSelection(selection)
      if(paths.length)return preview({paths,total:paths.length,visible:true,busy:false},dirty)
    },
    async confirm(){
      if(!state?.identities||state.busy||state.issue||request||state.removed)return
      const operation='files.trash'
      const {paths,total,identities}=state
      const current={paths,total,busy:false,visible:true}
      if(paths.some(pending)){publish({...current,issue:failure(operation,'treeDraftPending')});return}
      publish({...current,busy:true})
      request=command(operation,target,{paths,treeTrash:true,expectedIdentities:identities})
      try{apply(current,await detailCall(send,request))}
      catch(error){
        const cause=classify(error)
        const issue=failure(operation,cause)
        if(refused.has(cause)){
          request=undefined
          publish({...current,issue})
        }else await inspect(current,request,issue)
      }
    },
    recover(){
      if(!state?.issue||state.busy||state.removed)return
      if(request)return inspect(state,request,state.issue)
      if(state.issue.cause==='treeItemChanged'){publish();return}
      return preview(state)
    },
    close(){
      if(!state||state.busy||state.removed)return
      if(request){publish({...state,visible:false});return}
      publish()
    },
    review(){
      if(state?.review&&!state.busy){request=undefined;publish()}
    },
    take(){
      if(!state?.removed)return
      const {paths,removed}=state
      publish(paths.length?{...state,removed:undefined}:undefined)
      return {paths,removed}
    }
  }
}

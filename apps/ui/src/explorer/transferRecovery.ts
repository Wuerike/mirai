import {appError,ApplicationError,command,isMessage,type Command,type Data,type Target} from '@mirai/contracts'
import {detailCall} from '../projects/projectDetails'
import {classify,type ActionReport,type RecoveryOperation} from '../tabs/tabRecovery'
import {baseName,joinPath,parentPath} from './tree'
import {UndoStack} from './rules'
import type {Call} from './operations'
import type {TreeHost} from './FileTree'

type Send=(request:Command)=>Promise<Data>
type Snapshot={busy:boolean;issue?:ActionReport;done?:number;total?:number;verify?:()=>void;review?:()=>void}
const declined=new Set(['couldNotMoveToTrash','systemTrashIsUnavailableGio','systemTrashIsUnavailableGio','couldNotMoveToTrash','treeTransferStopped','activityArchived','activityFolderUnavailable','checkoutUnavailableInThisActivity','checkoutUnavailable',
  'invalidName','reservedFileName','anItemWithThatNameAlreadyExists','treeDraftPending','treeItemChanged','invalidPaths',
  'pathOutsideTheSelectedArea','linkOutsideTheFileTree','invalidPath','selectAtLeastOneItem','onlyFilesCanBeDuplicated',
  'chooseADestinationFolder','cannotMoveAFolderIntoItself','cannotCopyAFolderIntoItself','isALinkAndCannotBePasted',
  'isNeitherAFileNorAFolder','noLongerExists','ENOSPC','EACCES','EEXIST','ENOENT','ENOTDIR'])
const changed=new Set(['treeItemChanged','theFileChangedAfterCreationUndoWasCancelled','theFolderChangedAfterCreationUndoWasCancelled',
  'theCopyChangedAfterCreationUndoWasCancelled'])
export function transferCause(cause:string){return Object.assign(Error(),{code:cause})}
function checkResult(request:Command,result:Data){
  const {action,payload}=request
  const paths=action==='files.trash'?result.trashed:action==='files.copy'||action==='files.move'?result.paths:[result.path]
  const items=payload.paths??payload.sources??[payload.path]
  const total=Array.isArray(items)?items.length:0
  if(!Array.isArray(paths)||!paths.length||paths.length>total||new Set(paths).size!==paths.length||
    paths.length<total&&!isMessage(result.issue)||paths.length===total&&(result.error||result.issue))throw appError('invalidResponse')
  const ids=result.identities
  if(action!=='files.trash'&&(!Array.isArray(ids)||ids.length!==paths.length||ids.some(id=>typeof id!=='string'||!id)))throw appError('invalidResponse')
  const from=String(payload.path)
  for(const [index,path] of paths.entries()){
    if(typeof path!=='string'||!path)throw appError('invalidResponse')
    if(action==='files.create'){
      if(!path.replaceAll('\\','/').endsWith('/'+from))throw appError('invalidResponse')
      continue
    }
    if(path.split('/').some(part=>!part||part==='.'||part==='..')||path.includes('\0'))throw appError('invalidResponse')
    const item=String((items as string[])[index])
    if(action==='files.move'&&path!==joinPath(String(payload.to),baseName(item))||
       action==='files.duplicate'&&(path===from||parentPath(path)!==parentPath(from))||
       action==='files.copy'&&parentPath(path)!==payload.to||action==='files.trash'&&path!==item||
       action==='files.rename'&&path!==joinPath(parentPath(from),String(payload.name))||
       action==='files.mkdir'&&path!==from)throw appError('invalidResponse')
  }
  return {result,paths:paths as string[],total,ids:ids as string[]}
}

export function transferController(send:Send,pending:(target:Target,path:string)=>boolean=()=>false){
  let state:Snapshot={busy:false}
  let operation:RecoveryOperation='files.copy'
  let partial:Snapshot|undefined
  let host:TreeHost|undefined
  const history=new UndoStack()
  const listeners=new Set<()=>void>()
  const deferred:((host:TreeHost)=>void)[]=[]
  function publish(value:Snapshot){state=value;for(const notify of listeners)notify()}
  function report(cause:string,outcome:ActionReport['outcome'],attempts:ActionReport['attempts']):ActionReport{
    return {intent:'treeTransfer',operation,cause,outcome,attempts}
  }
  function resolveLost(request:Command,cause:string){
    const {target,action,payload,operationId}=request
    const lookup=payload.treeName?'files.nameStatus':'files.transferStatus'
    const attempts:ActionReport['attempts']=[{operation:action as RecoveryOperation,result:'failed'}]
    return new Promise<ReturnType<typeof checkResult>>((resolve,reject)=>{
      let checking=false
      async function verify(){
        if(checking)return
        checking=true
        publish({...state,busy:true})
        let review=false
        try{
          const {status,result}=await detailCall(send,command(lookup,target,{operationId,action,payload}))
          if(status==='confirmed'){
            const checked=checkResult(request,result as Data)
            publish({busy:true})
            resolve(checked)
            return
          }
          if(status!=='unknown'&&status!=='pending'&&status!=='changed'&&status!=='unchanged')throw appError('invalidResponse')
          attempts.push({operation:lookup,result:'ok'})
          if(status==='changed'||status==='unchanged'){
            reject(report(status==='changed'?'treeItemChanged':cause,status,attempts.slice(-8)))
            return
          }
          review=status==='unknown'
        }catch{attempts.push({operation:lookup,result:'failed'})}
        checking=false
        if(attempts.length>8)attempts.splice(1,attempts.length-8)
        publish({busy:false,issue:report(cause,'unknown',[...attempts]),verify,
          review:review?()=>{if(!checking)reject('reviewed')}:undefined})
      }
      void verify()
    })
  }
  async function execute(target:Target,action:string,payload:Data){
    const treeName=['files.mkdir','files.create','files.rename'].includes(action)
    const request=command(action,target,{...payload,...treeName?{treeName:true}:{treeTransfer:true}})
    if(action==='files.move'||action==='files.trash'||action==='files.rename'){
      const sources=action==='files.rename'?[String(payload.path)]:payload.paths as string[]
      if(sources.some(path=>pending(target,path)))throw transferCause('treeDraftPending')
    }
    let checked:ReturnType<typeof checkResult>
    try{checked=checkResult(request,await detailCall(send,request))}
    catch(error){
      const cause=classify(error)
      if(declined.has(cause))throw error
      checked=await resolveLost(request,cause)
    }
    if(checked.paths.length<checked.total){
      const cause=isMessage(checked.result.issue)?classify(new ApplicationError(checked.result.issue)):'unknown'
      partial={busy:false,done:checked.paths.length,total:checked.total,issue:report(cause,'changed',[{operation:action as RecoveryOperation,result:'failed'}])}
    }
    return checked
  }
  function tracked(target:Target,paths:string[],identities:string[]=[]):Call{
    let restored=0
    const versions=new Map(paths.map((path,index)=>[path,identities[index]]))
    return async(action,payload={})=>{
      if(action==='files.read'||action==='files.list')return detailCall(send,command(action,target,payload))
      const source=String(payload.path)
      const protectedPaths=action==='files.move'||action==='files.trash'?payload.paths as string[]:action==='files.rename'?[source]:[]
      const expectedIdentities=protectedPaths.map(path=>versions.get(path))
      if(expectedIdentities.some(id=>!id))throw transferCause('treeItemChanged')
      const checked=await execute(target,action,{...payload,...protectedPaths.length&&{expectedIdentities}})
      if(action==='files.move'&&operation==='tree.undo'&&paths.length>1){
        restored+=checked.paths.length
        if(restored===paths.length){restored=0;partial=undefined}
        else partial={busy:false,done:restored,total:paths.length,issue:report('treeTransferStopped','changed',[{operation:'files.move',result:'ok'}])}
      }
      if(action!=='files.trash')checked.paths.forEach((path,i)=>{versions.set(action==='files.create'?source:path,checked.ids[i])})
      return checked.result
    }
  }
  function dispatch(change:(host:TreeHost)=>void){if(host)change(host);else deferred.push(change)}
  return {
    get:()=>state,history,execute,tracked,dispatch,
    subscribe:(fn:()=>void)=>{listeners.add(fn);return ()=>{listeners.delete(fn)}},
    attach(next:TreeHost){
      host=next
      for(const change of deferred.splice(0))change(next)
      return ()=>{if(host===next)host=undefined}
    },
    recover(){
      if(state.busy)return
      if(state.verify)state.verify()
      else publish({busy:false})
    },
    dismiss(){
      if(!state.busy&&state.review)state.review()
    },
    async run(op:RecoveryOperation,task:()=>Promise<void>){
      if(state.busy||state.issue)return
      operation=op
      partial=undefined
      publish({busy:true})
      try{
        await task()
        publish(partial??{busy:false})
      }catch(error){
        if(error==='reviewed'){publish({busy:false});return}
        const cause=classify(error)
        const issue=error&&typeof error==='object'&&'intent' in error&&error.intent==='treeTransfer'?error as ActionReport:
          report(cause,changed.has(cause)?'changed':(op==='editor.open'||op==='files.reveal')&&
            !['vsCodeWasNotFoundInTheActivity','fileManagerUnavailableGio','EACCES','ENOENT'].includes(cause)?'unknown':'unchanged',[{operation:op,result:'failed'}])
        const interrupted=partial as Snapshot|undefined
        publish(interrupted?{...interrupted,issue:{...issue,outcome:'changed'}}:{busy:false,issue})
      }
    }
  }
}

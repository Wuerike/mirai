import {appError,command,isRecord,tabKey,type Command,type Data,type WorkspaceTab} from '@mirai/contracts'
import {detailCall} from '../projects/projectDetails'
import {classify,type ActionReport} from '../tabs/tabRecovery'

type FileTab=Extract<WorkspaceTab,{kind:'file'}>
type Send=(request:Command)=>Promise<Data>
type CopyState={busy:boolean;issue?:ActionReport;saved?:{path:string;text:string}}
type Attempt=ActionReport['attempts']
const create='files.create'
const inspect='files.nameStatus'
const read='files.read'
const refusals=new Set(['EACCES','ENOSPC','ENOENT','ENOTDIR','invalidContent','invalidName','invalidPath','reservedFileName',
  'linkOutsideTheFileTree','pathOutsideTheSelectedArea','fileOutsideTheActivity','activityArchived','unknownActivity',
  'activityFolderUnavailable','worktreeUnavailableInThisActivity','checkoutUnavailableInThisActivity'])

export function copyPath(original:string,suffix:string,index:number){
  const dot=original.lastIndexOf('.')
  const split=dot>original.lastIndexOf('/')+1?dot:original.length
  return original.slice(0,split)+'-'+suffix+'-'+index+original.slice(split)
}

export function validDestination(result:unknown,path:string){
  return isRecord(result)&&typeof result.path==='string'&&result.path.replaceAll('\\','/').endsWith('/'+path)
}

function verifyResult(result:unknown,path:string){
  if(!validDestination(result,path)||!isRecord(result)||!Array.isArray(result.identities)||
    result.identities.length!==1||typeof result.identities[0]!=='string'||!result.identities[0])throw appError('invalidResponse')
}

export async function readComparison(file:FileTab,send:Send){
  const result=await detailCall(send,command(read,file.target,{path:file.path,compareDraft:true}))
  if(!validDestination(result,file.path)||typeof result.content!=='string')throw appError('invalidResponse')
  return result.content
}

export function draftCopies(file:FileTab,send:Send){
  let state:CopyState={busy:false}
  let pending:Command|undefined
  let first=1
  const listeners=new Set<()=>void>()
  function publish(next:CopyState){
    state=next
    for(const receive of listeners)receive()
  }
  function failure(cause:string,attempts:Attempt,outcome:ActionReport['outcome']){
    if(outcome!=='unknown')pending=undefined
    publish({busy:false,issue:{operation:create,intent:'saveCopy',cause,attempts:attempts.slice(-10),outcome}})
  }
  async function confirm(original:Command,attempts:Attempt){
    const path=String(original.payload.path),text=String(original.payload.content)
    try{
      const content=await readComparison({...file,path},send)
      attempts.push({operation:read,result:'ok'})
      if(content!==text){first++;failure('treeItemChanged',attempts,'changed');return}
      pending=undefined
      publish({busy:false,saved:{path,text}})
    }catch(error){
      attempts.push({operation:read,result:'failed'})
      failure(classify(error),attempts,'unknown')
    }
  }
  async function verify(original:Command,cause:string,attempts:Attempt){
    const {action,operationId,payload}=original
    try{
      const {status,result}=await detailCall(send,command(inspect,file.target,{action,operationId,payload}))
      if(status==='confirmed')verifyResult(result,String(payload.path))
      else if(!['changed','unchanged','unknown','pending'].includes(String(status)))throw appError('invalidResponse')
      attempts.push({operation:inspect,result:'ok'})
      if(status==='confirmed')return confirm(original,attempts)
      if(status==='changed'){first++;return failure('treeItemChanged',attempts,'changed')}
      if(status==='unchanged')return failure(cause,attempts,'unchanged')
      failure(status==='pending'?'operationInProgress':cause,attempts,'unknown')
    }catch(error){
      attempts.push({operation:inspect,result:'failed'})
      failure(classify(error),attempts,'unknown')
    }
  }
  return {
    get:()=>state,
    subscribe(receive:()=>void){listeners.add(receive);return ()=>{listeners.delete(receive)}},
    idle:()=>!listeners.size&&!pending&&!state.busy,
    async save(text:string,suffix:string){
      if(state.busy||state.saved?.text===text)return
      const prior=state.issue
      const attempts=prior?.attempts.slice(-6)??[]
      publish({...state,busy:true})
      if(pending)return verify(pending,prior?.cause??'unknown',attempts)
      // Only an explicit collision permits advancing automatically to another name.
      for(let i=first;i<first+100;i++){
        const path=copyPath(file.path,suffix,i)
        const original=command(create,file.target,{path,content:text,treeName:true,draftCopy:true})
        pending=original
        try{
          const result=await detailCall(send,original)
          verifyResult(result,path)
          attempts.push({operation:create,result:'ok'})
          first=i
          return confirm(original,attempts)
        }catch(error){
          const cause=classify(error)
          if(cause==='EEXIST'||cause==='anItemWithThatNameAlreadyExists')continue
          first=i
          attempts.push({operation:create,result:'failed'})
          if(refusals.has(cause))return failure(cause,attempts,'unchanged')
          return verify(original,cause,attempts)
        }
      }
      attempts.push({operation:create,result:'failed'})
      failure('anItemWithThatNameAlreadyExists',attempts,'unchanged')
    },
  }
}

const copies=new Map<string,ReturnType<typeof draftCopies>>()

// The tab and its close dialog share the same request, including across remounts.
export function sharedCopy(file:FileTab){
  const key=tabKey(file)
  let controller=copies.get(key)
  if(!controller){
    controller=draftCopies(file,request=>window.mirai!.command(request))
    copies.set(key,controller)
  }
  return controller
}

export function releaseCopy(file:FileTab){
  const key=tabKey(file)
  queueMicrotask(()=>{if(copies.get(key)?.idle())copies.delete(key)})
}

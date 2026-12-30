import {appError,command,type Command,type Data,type Target} from '@mirai/contracts'
import {detailCall} from '../projects/projectDetails'
import {classify,type ActionReport} from '../tabs/tabRecovery'

export const deletionKey=({environmentId,workspaceId}:Target)=>JSON.stringify([environmentId,workspaceId])
type Entry={target:Target;title:string;generation:string;busy:boolean;issue?:ActionReport;deleted?:boolean}

export function deletionController(send:(request:Command)=>Promise<Data>){
  let entries=new Map<string,Entry>()
  const listeners=new Set<()=>void>()
  function publish(key:string,entry?:Entry){
    entries=new Map(entries)
    if(entry)entries.set(key,entry)
    else entries.delete(key)
    for(const listen of listeners)listen()
  }
  async function inspect(entry:Entry,issue:ActionReport){
    const {target,generation}=entry
    const key=deletionKey(target)
    const operation='workspace.deletionStatus'
    const attempts=issue.attempts.slice(-7)
    try{
      const {status,failed}=await detailCall(send,command(operation,target,{generation}))
      if(typeof status!=='string'||!['deleted','changed','unchanged','pending'].includes(status)||failed!==undefined&&typeof failed!=='boolean')
        throw appError('invalidResponse')
      attempts.push({operation,result:'ok'})
      if(status==='deleted'){
        publish(key,{...entry,title:'',deleted:true,busy:false,issue:undefined})
        return
      }
      const outcome=status==='pending'?'unknown':status==='changed'?'changed':'unchanged'
      const cause=status==='pending'?'deletionInProgress':status==='changed'?'archiveStateChanged':
        failed?'deletionScheduleFailed':issue.cause==='deletionInProgress'?'unknown':issue.cause
      publish(key,{...entry,busy:false,issue:{...issue,outcome,cause,attempts}})
    }catch(error){
      attempts.push({operation,result:'failed'})
      publish(key,{...entry,busy:false,issue:{...issue,attempts,outcome:'unknown',cause:issue.cause==='unknown'?classify(error):issue.cause}})
    }
  }
  return {
    get:()=>entries,
    subscribe:(listener:()=>void)=>{listeners.add(listener);return ()=>{listeners.delete(listener)}},
    track(target:Target,title:string,generation:string){
      const key=deletionKey(target)
      if(!entries.has(key))publish(key,{target,title,generation,busy:false,issue:{
        intent:'activityDeletion',operation:'archive.state',outcome:'unknown',cause:'deletionInProgress',
        attempts:[{operation:'archive.state',result:'ok'}]}})
    },
    async remove(target:Target,title:string,generation:string){
      const key=deletionKey(target)
      if(entries.has(key)||!target.workspaceId||!generation.trim())return
      const entry={target,title,generation,busy:true}
      publish(key,entry)
      const operation='workspace.delete'
      try{
        const result=await detailCall(send,command(operation,target,{generation}))
        if(result?.deleted!==true)throw appError('invalidResponse')
        publish(key,{...entry,title:'',busy:false,deleted:true})
      }catch(error){
        await inspect(entry,{operation,intent:'activityDeletion',cause:classify(error),outcome:'unknown',attempts:[{operation,result:'failed'}]})
      }
    },
    recover(key:string){
      const entry=entries.get(key)
      if(entry?.busy||!entry?.issue)return
      if(entry.issue.outcome!=='unknown'){publish(key);return}
      publish(key,{...entry,busy:true})
      return inspect(entry,entry.issue)
    }
  }
}

export const deletions=deletionController(request=>window.mirai!.command(request))

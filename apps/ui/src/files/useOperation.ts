import {useEffect,useState} from 'react'
import {command,type BaseOperation,type Target} from '@mirai/contracts'
import {checkedRecovery} from './conflictRecovery'
import {detailCall} from '../projects/projectDetails'
import {classify,type ActionReport} from '../tabs/tabRecovery'

export function notifyBase(target:Target){
 window.dispatchEvent(new CustomEvent('mirai-base',{detail:target.worktreeId}))
}

type Pending={key:string;op?:BaseOperation|null;issue?:ActionReport;busy?:boolean}

export function useOperation(target:Target,enabled=true){
 const {environmentId,workspaceId,worktreeId,projectId}=target
 const key=JSON.stringify([environmentId,workspaceId,worktreeId,projectId])
 const [state,set]=useState<Pending>()
 useEffect(()=>{
  if(!enabled){set(undefined);return}
  let sequence=0
  async function read(event?:Event){
   if(event&&(event as CustomEvent).detail!==worktreeId)return
   const id=++sequence
   set(previous=>({...previous?.key===key?previous:{key},busy:true}))
   try{
    const result=await detailCall(request=>window.mirai!.command(request),command('base.pending',{environmentId,workspaceId,worktreeId,projectId},{inspectRecovery:true}))
    const op=checkedRecovery(result.op)
    if(id===sequence)set({key,op})
   }catch(error){
    if(id===sequence)set(previous=>({key,op:previous?.key===key?previous.op:undefined,
      issue:{operation:'base.pending',intent:'conflict',cause:classify(error),outcome:'unavailable',
        attempts:[{operation:'base.pending',result:'failed'}]}}))
   }
  }
  void read()
  window.addEventListener('mirai-base',read)
  return ()=>{sequence++;window.removeEventListener('mirai-base',read)}
 },[key,enabled,environmentId,workspaceId,worktreeId,projectId])
 return enabled&&state?.key===key?state:{key,busy:enabled}
}

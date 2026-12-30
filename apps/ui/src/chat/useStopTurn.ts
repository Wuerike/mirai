import {command,type Command,type Target,type Event} from '@mirai/contracts'
import {useEffect,useSyncExternalStore} from 'react'
import type {ActionReport} from '../tabs/tabRecovery'
import {composerKey} from './composerTarget'
import {activeTurn,submissionIssue,submitCommand,verifySubmission} from './submission'

type Stop={request:Command;issue?:ActionReport;busy:boolean}
const stops=new Map<string,Stop>()
const listeners=new Set<()=>void>()
const subscribe=(notify:()=>void)=>{listeners.add(notify);return ()=>{listeners.delete(notify)}}
function publish(key:string,stop?:Stop){
  if(stop)stops.set(key,stop)
  else stops.delete(key)
  for(const notify of listeners)notify()
}
const call=(request:Command)=>window.mirai!.command(request)

export function useStopTurn(target:Target,events:Event[],running:boolean){
  const key=composerKey(target),turn=activeTurn(events)
  const entry=useSyncExternalStore(subscribe,()=>stops.get(key))
  useEffect(()=>{
    if(!entry||stops.get(key)!==entry)return
    if(!running)publish(key)
    else if(entry.request.payload.expectedTurnId!==turn&&entry.issue?.outcome!=='changed')
      publish(key,{request:entry.request,busy:false,issue:submissionIssue('chat.stop','invalidTurn','changed')})
  },[key,entry,turn,running])
  useEffect(()=>{
    if(!entry||entry.busy||entry.issue||!running)return
    // Acknowledgement is not a completion event. Never keep the stop button locked indefinitely.
    const timer=setTimeout(()=>{
      if(stops.get(key)===entry)publish(key,{...entry,issue:submissionIssue('chat.stop','ETIMEDOUT')})
    },8000)
    return ()=>clearTimeout(timer)
  },[entry,key,running])
  async function run(request:Command,previous?:ActionReport){
    const next={request,issue:previous,busy:true}
    publish(key,next)
    const issue=await (previous?verifySubmission(call,request,previous):submitCommand(call,request))
    if(stops.get(key)===next)publish(key,{request,issue,busy:false})
  }
  return {entry,stop(){
    if(stops.has(key)||!running)return
    const request=command('chat.stop',target,{expectedTurnId:turn})
    if(!turn)publish(key,{request,busy:false,issue:submissionIssue('chat.stop','invalidTurn','changed')})
    else void run(request)
  },review(){
    if(!entry?.issue||entry.busy||stops.get(key)!==entry)return
    if(entry.issue.outcome==='unknown')void run(entry.request,entry.issue)
    else publish(key)
  }}
}

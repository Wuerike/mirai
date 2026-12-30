import {useEffect,useSyncExternalStore} from 'react'
import {command,type Command,type Event,type Target} from '@mirai/contracts'
import type {ActionReport} from '../tabs/tabRecovery'
import {encodeImages,type DraftImage} from './Attachments'
import {finishComposerImages,takeComposerImages} from './composerImages'
import {composerKey,readComposerDraft,fillComposer,draftFailure,subscribeDraft} from './composerTarget'
import {submissionIssue,submitCommand,verifySubmission} from './submission'

type Pending={
  request:Command;event:Event;issue?:ActionReport;busy:boolean;images?:DraftImage[]
  marker?:string;recorded?:boolean
}
const conversations=new Map<string,Pending>()
const listeners=new Set<()=>void>()
const subscribe=(notify:()=>void)=>{listeners.add(notify);return ()=>{listeners.delete(notify)}}
const markerKey=(key:string)=>'mirai.sending.'+key
const call=(request:Command)=>window.mirai!.command(request)
let sequence=0

function publish(key:string,pending?:Pending){
  if(pending)conversations.set(key,pending)
  else conversations.delete(key)
  for(const notify of listeners)notify()
}

function outgoing(request:Command):Event{
  return {sequence:--sequence,operationId:request.operationId,target:request.target,kind:'chat.message',
    payload:{role:'user',text:request.payload.text,at:Date.now(),pending:true}}
}

async function marker(id:string,text:string){
  const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text))
  return id+'.'+Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('')
}

function release(key:string,entry:Pending){
  try{
    if(entry.marker&&localStorage.getItem(markerKey(key))===entry.marker)localStorage.removeItem(markerKey(key))
  }catch{
    // A surviving marker only asks for the same read-only receipt on the next launch.
  }
}

async function finish(key:string,entry:Pending,issue?:ActionReport){
  if(conversations.get(key)!==entry)return
  const {target,operationId}=entry.request
  if(!issue&&entry.marker){
    try{
      const current=readComposerDraft(target)
      if(current&&await marker(operationId,current)===entry.marker&&conversations.get(key)===entry&&readComposerDraft(target)===current)
        fillComposer(target,'',false)
      if(draftFailure(target))throw Error()
    }catch{
      // Keep the marker until storage can be read, otherwise an accepted draft could be sent twice.
      if(conversations.get(key)!==entry)return
      entry.recorded=true
      if(entry.images){
        finishComposerImages(target,entry.images,true)
        entry.images=undefined
      }
      issue=submissionIssue('chat.send','EACCES')
    }
  }
  if(conversations.get(key)!==entry)return
  if(issue?.outcome!=='unknown'){
    if(entry.images)finishComposerImages(target,entry.images,!issue)
    release(key,entry)
  }
  if(!issue){publish(key);return}
  const event={...entry.event,payload:{...entry.event.payload,pending:false,failed:true}}
  publish(key,{...entry,event,issue,busy:false})
}

export function messageEntry(event:Event){
  const entry=conversations.get(composerKey(event.target))
  return entry?.event===event?entry:undefined
}

export function useSubmission(key:string){
  return useSyncExternalStore(subscribe,()=>conversations.get(key))
}

export async function sendMessage(request:Command,submitted:string){
  const key=composerKey(request.target)
  const previous=conversations.get(key)
  if(previous?.busy||previous?.issue?.outcome==='unknown')return
  const images=takeComposerImages(request.target)
  const entry:Pending={request,event:outgoing(request),images,busy:true}
  publish(key,entry)
  try{
    if(images.length)request.payload.images=await encodeImages(images)
  }catch{return finish(key,entry,submissionIssue('chat.send','invalidImages','unchanged'))}
  try{
    entry.marker=await marker(request.operationId,submitted)
    const saved=localStorage.getItem(markerKey(key))
    if(saved){
      finishComposerImages(request.target,images,false)
      publish(key)
      restore(request.target)
      return
    }
    localStorage.setItem(markerKey(key),entry.marker)
    if(localStorage.getItem(markerKey(key))!==entry.marker)throw Error()
  }catch(error){
    return finish(key,entry,submissionIssue('chat.send',error instanceof Error&&error.name==='QuotaExceededError'?'ENOSPC':'EACCES','unchanged'))
  }
  const issue=await submitCommand(call,request)
  // Checking a receipt needs just the operation ID. Drop any encoded image data.
  if(images.length)entry.request={...request,payload:{}}
  return finish(key,entry,issue)
}

function restore(target:Target){
  const key=composerKey(target)
  if(conversations.has(key))return
  let saved:string|null
  try{saved=localStorage.getItem(markerKey(key))}catch{return}
  if(!saved)return
  if(!/^[a-f0-9-]{36}\.[a-f0-9]{64}$/i.test(saved)){
    try{localStorage.removeItem(markerKey(key))}catch{return}
    return
  }
  const request=command('chat.send',target,{},saved.slice(0,36))
  const event=outgoing(request)
  event.payload={...event.payload,pending:false,failed:true,restored:true}
  publish(key,{request,event,marker:saved,issue:submissionIssue('chat.send','unknown'),busy:false})
}

export function reviewMessage(event:Event,focus?:()=>void){
  const key=composerKey(event.target),entry=conversations.get(key)
  if(!entry?.issue||entry.busy||event!==entry.event)return
  if(entry.issue.outcome!=='unknown'){
    publish(key)
    focus?.()
    return
  }
  const checking={...entry,busy:true,event:{...entry.event}}
  publish(key,checking)
  void (entry.recorded?Promise.resolve(undefined):verifySubmission(call,entry.request,entry.issue)).then(issue=>finish(key,checking,issue)).then(()=>{
    if(!conversations.has(key)&&document.activeElement===document.body)focus?.()
  })
}

export function usePendingMessages(target:Target,events:Event[]){
  const key=composerKey(target)
  const entry=useSubmission(key)
  const received=entry&&!entry.recorded&&events.some(e=>(e.kind==='queue.updated'||e.kind==='chat.message')&&e.operationId===entry.request.operationId)
  useEffect(()=>{restore(target)},[target])
  useEffect(()=>{
    if(!entry?.recorded||!draftFailure(target))return
    return subscribeDraft(()=>{
      if(!draftFailure(target)&&conversations.get(key)===entry)void finish(key,entry)
    })
  },[key,target,entry])
  useEffect(()=>{
    if(received&&entry)void finish(key,entry)
  },[key,entry,received])
  return entry&&!entry.recorded&&!received?[...events,entry.event]:events
}

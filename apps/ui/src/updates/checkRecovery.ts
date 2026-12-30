import {appError,type DesktopApi,type UpdateSnapshot} from '@mirai/contracts'
import {classify,type ActionReport} from '../tabs/tabRecovery'

type Api=Pick<NonNullable<DesktopApi['updates']>,'snapshot'|'act'|'subscribe'>|undefined
type Kind='check'|'snapshot'|'subscribe'
type View={state?:UpdateSnapshot;busy?:boolean;issue?:ActionReport;kind?:Kind;missing?:boolean}
const version=(value:string)=>typeof value==='string'&&/^\d+\.\d+\.\d+(?:[-+][a-zA-Z0-9.+-]+)?$/.test(value)
const nonnegative=(value:number)=>Number.isSafeInteger(value)&&value>=0
export function checkedUpdate(value:unknown){
 const s=value as UpdateSnapshot
 const offer=s?.offer,b=s?.blockers
 if(!s||!version(s.installed)||!nonnegative(s.revision)||!nonnegative(s.received)||
  s.checkRevision!==undefined&&(!nonnegative(s.checkRevision)||s.checkRevision>s.revision)||
  !['idle','checking','available','current','unavailable','error'].includes(s.checkState)||
  s.checkFailure!==undefined&&!['certificate','network','rate-limit','response'].includes(s.checkFailure)||
  s.retryAt!==undefined&&(!nonnegative(s.retryAt)||s.retryAt>8.64e15)||
  !['idle','downloading','verifying','ready','failed'].includes(s.downloadState)||
  s.failure!==undefined&&!['integrity','network','timeout','disk','space'].includes(s.failure)||
  s.prepareError!==undefined&&!['save','service','helper'].includes(s.prepareError)||
  typeof s.deferred!=='boolean'||typeof s.preparing!=='boolean'||!b||!nonnegative(b.turns)||!nonnegative(b.terminals)||
  typeof b.otherClient!=='boolean'||typeof b.unknown!=='boolean'||
  !Array.isArray(s.actions)||!s.actions.every(action=>['check','install','retry','download','cancel','notes','defer'].includes(action))||
  s.checkState==='available'&&!offer||
  offer!==undefined&&(!offer||typeof offer.offerId!=='string'||!/^[a-f0-9]{64}$/.test(offer.offerId)||
   !version(offer.version)||!nonnegative(offer.size)||!offer.size||!['darwin','win32','linux'].includes(offer.platform)||
   !['x64','arm64','ia32','arm'].includes(offer.arch)||offer.appImage!==undefined&&typeof offer.appImage!=='boolean')||
  s.attempt!==undefined&&(!s.attempt||!version(s.attempt.version)||!['success','failed','denied','interrupted','mismatch','unavailable','restart-required','timeout'].includes(s.attempt.result)))
   throw appError('invalidResponse')
 return s
}
export function checkController(api:()=>Api){
 let view:View={busy:true}
 const listeners=new Set<()=>void>()
 let sequence=0
 let unsubscribe:(()=>void)|undefined
 function set(next:View){
  view=next
  for(const listener of listeners)listener()
 }
 function report(kind:Kind,cause:string,state?:UpdateSnapshot){
  const operation=`mirai:updates:${kind}` as const
  set({kind,state,issue:{operation,intent:'updateCheck',outcome:'unavailable',cause,
   attempts:[...view.issue?.attempts.slice(-6)??[],{operation,result:'failed'}]}})
 }
 function accept(state:UpdateSnapshot,busy=false){
  if(view.state&&view.state.revision>state.revision)return
  const previous=view.state
  if(previous&&view.kind==='check'&&previous.checkRevision===state.checkRevision&&
    previous.checkState===state.checkState&&previous.retryAt===state.retryAt&&previous.checkFailure===state.checkFailure){
   set({...view,state,busy})
   return
  }
  if(state.checkState==='error'||state.checkState==='unavailable'||(state.retryAt??0)>Date.now()){
   const cause=(state.retryAt??0)>Date.now()?'rate-limit':state.checkState==='unavailable'?'unavailable':state.checkFailure??'network'
   report('check',cause,state)
   if(busy)set({...view,busy})
  }else set({state,busy})
 }
 function stop(){
  sequence++
  unsubscribe?.()
  unsubscribe=undefined
 }
 async function load(){
  stop()
  const current=sequence
  const updates=api()
  if(!updates)return set({missing:true})
  set({...view,busy:true})
  let snapshot:UpdateSnapshot
  try{
   const raw=await updates.snapshot()
   if(current!==sequence)return
   if(raw===undefined)return set({missing:true})
   snapshot=checkedUpdate(raw)
  }catch(error){if(current===sequence)report('snapshot',classify(error));return}
  accept(snapshot)
  const failed=(cause='unknown')=>{
   if(current!==sequence)return
   stop()
   report('subscribe',cause)
  }
  try{
   const remove=updates.subscribe(value=>{
    if(current!==sequence)return
    try{
     const next=checkedUpdate(value)
     if(next.revision>(view.state?.revision??-1))accept(next,view.busy)
    }catch(error){failed(classify(error))}
   },()=>failed())
   if(current===sequence)unsubscribe=remove
   else remove()
  }catch(error){failed(classify(error))}
 }
 async function check(){
  const {state,busy}=view,updates=api()
  if(busy)return
  if(!updates||!state||view.kind==='snapshot'||view.kind==='subscribe')return load()
  if(state.preparing||state.checkState==='checking'||(state.retryAt??0)>Date.now())return
  const current=sequence
  set({...view,busy:true})
  let cause:string|undefined
  try{await updates.act('check')}catch(error){cause=classify(error)}
  if(current!==sequence)return
  let next:UpdateSnapshot|undefined
  try{next=checkedUpdate(await updates.snapshot())}catch(error){cause??=classify(error)}
  if(current!==sequence)return
  if(view.state&&view.state.revision>=(next?.revision??-1))next=view.state
  const advanced=next&&(next.checkRevision??0)>(state.checkRevision??0)
  if(next&&next.revision>state.revision&&(!cause||advanced))accept(next)
  else report('check',cause??'invalidResponse',next??state)
 }
 return {load,check,stop,get:()=>view,subscribe:(listener:()=>void)=>{listeners.add(listener);return ()=>{listeners.delete(listener)}}}
}

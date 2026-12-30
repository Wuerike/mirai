import {appError,type DesktopApi,type UpdateAction,type UpdateSnapshot} from '@mirai/contracts'
import {classify,type ActionReport} from '../tabs/tabRecovery'
import {checkedUpdate} from './checkRecovery'

type Api=Pick<NonNullable<DesktopApi['updates']>,'act'|'status'|'snapshot'>
type Request={action:UpdateAction;id:string;offerId?:string}
type State={request?:Request;busy?:boolean;issue?:ActionReport;latest?:UpdateSnapshot}
type Outcome=ActionReport['outcome']
function report(action:UpdateAction,cause:string,outcome:Outcome,attempts?:ActionReport['attempts']):ActionReport{
 const operation=`mirai:updates:${action}` as const
 return {intent:'updateAction',operation,cause,outcome,attempts:attempts??[{operation,result:'failed'}]}
}
export function updateFailure(state:UpdateSnapshot){
 if(state.attempt&&state.attempt.result!=='success')return report('install',state.attempt.result,'unavailable')
 if(state.downloadState==='failed')return report('download',state.failure??'disk','unavailable')
 if(state.prepareError)return report('install',state.prepareError,'unavailable')
}
export function updateActions(api:()=>Api){
 let state:State={}
 const listeners=new Set<()=>void>()
 function set(next:State){
  state=next
  for(const listener of listeners)listener()
 }
 function current(view:UpdateSnapshot){
  return state.latest&&state.latest.revision>view.revision?state.latest:view
 }
 function failed(request:Request,outcome:Outcome,cause:string,latest?:UpdateSnapshot){
  const issue=report(request.action,cause,outcome)
  issue.attempts=[...state.issue?.attempts.slice(-7)??issue.attempts,
   {operation:'mirai:updates:status',result:latest?'ok':'failed'}]
  set({request,issue,latest:latest??state.latest})
 }
 async function verify(request:Request,cause:string){
  try{
   const result=await api().status(request.id)
   if(state.request!==request)return
   const latest=checkedUpdate(result.state)
   if(result.status==='applied')return set({latest})
   if(result.status==='pending')return failed(request,'unknown','operationInProgress',latest)
   if(result.status!=='unknown'&&result.status!=='rejected')throw appError('invalidResponse')
   const changed=latest.offer?.offerId!==request.offerId
   failed(request,result.status==='unknown'?'unknown':changed?'changed':'unchanged',cause==='operationInProgress'?'unconfirmed':cause,latest)
  }catch(error){
   if(state.request===request)failed(request,'unknown',cause==='unknown'?classify(error):cause)
  }
 }
 function allowed(view:UpdateSnapshot,action:UpdateAction){
  if(action==='check'||view.preparing||!view.actions.includes(action))return false
  if(action==='install'&&(view.downloadState!=='ready'||Object.values(view.blockers).some(Boolean)))return false
  if((action==='download'||action==='retry')&&((view.retryAt??0)>Date.now()||view.checkState==='checking'))return false
  if(action==='cancel'&&view.downloadState==='downloading'&&state.request?.action!=='cancel')return true
  return !state.busy&&!state.issue
 }
 async function invoke(view:UpdateSnapshot,action:UpdateAction){
  if(!allowed(view,action)||current(view)!==view)return
  const request={action,id:crypto.randomUUID(),offerId:view.offer?.offerId}
  set({request,busy:true,latest:view})
  try{
   await api().act(action,request.offerId,request.id)
   if(state.request===request)set({})
  }catch(error){
   if(state.request===request)await verify(request,classify(error))
  }
 }
 async function recover(){
  if(state.busy)return
  const {issue,request}=state
  set({...state,busy:true})
  if(request&&issue?.outcome==='unknown')return verify(request,issue.cause)
  try{
   const latest=checkedUpdate(await api().snapshot())
   if(state.request===request)set({latest})
  }catch(error){
   if(state.request!==request)return
   const attempts:ActionReport['attempts']=[...issue?.attempts.slice(-7)??[],{operation:'mirai:updates:snapshot',result:'failed'}]
   set({...state,busy:false,issue:{operation:'mirai:updates:snapshot',intent:'updateAction',cause:classify(error),
    outcome:issue?.outcome==='unknown'?'unknown':'unavailable',attempts}})
  }
 }
 // Only an explicit decision can close an inconclusive lookup. A snapshot
 // describes the offer and cannot prove that an external action succeeded.
 function finishReview(){
  if(!state.busy&&state.issue?.outcome==='unknown'&&state.issue.cause!=='operationInProgress'){
   set({latest:state.latest})
  }
 }
 return {allowed,current,invoke,recover,finishReview,get:()=>state,subscribe:(listener:()=>void)=>{listeners.add(listener);return ()=>{listeners.delete(listener)}}}
}

import {appError,command,type Command,type Data,type Target} from '@mirai/contracts'
import {detailCall} from '../projects/projectDetails'
import {classify,type ActionReport} from '../tabs/tabRecovery'

type State={busy?:boolean;issue?:ActionReport;allowed?:boolean;dismissed?:boolean}
const unavailable=(cause:string)=>['noEarlierConversationsInThisSession','sessionUnavailable','invalidConversationTarget',
  'activityArchived','sessionEnded','unknownActivity'].includes(cause)

export function historyController(target:Target,send:(request:Command)=>Promise<Data>){
  let state:State={}
  let pending:Command|undefined
  const listeners=new Set<()=>void>()
  function publish(next:State){
    state=next
    for(const notify of listeners)notify()
  }
  function confirm(){
    pending=undefined
    if(!state.allowed)publish({allowed:true})
  }
  async function inspect(request:Command,issue:ActionReport){
    const operation='chat.historyStatus'
    const attempts=issue.attempts.slice(-8)
    try{
      const result=await detailCall(send,command(operation,target,{operationId:request.operationId}))
      if(pending!==request)return
      if(typeof result.allowed!=='boolean'||typeof result.previous!=='boolean'||result.allowed&&!result.previous)
        throw appError('invalidResponse')
      if(result.allowed)return confirm()
      attempts.push({operation,result:'ok'})
      pending=undefined
      const cause=result.previous?issue.cause:'noEarlierConversationsInThisSession'
      publish({issue:{...issue,cause,outcome:unavailable(cause)?'unavailable':'unchanged',attempts}})
    }catch(error){
      if(pending!==request)return
      const code=classify(error)
      attempts.push({operation,result:'failed'})
      if(unavailable(code))pending=undefined
      publish({issue:{...issue,cause:pending?issue.cause:code,outcome:pending?'unknown':'unavailable',attempts}})
    }
  }
  async function allow(){
    if(state.busy||state.allowed||state.issue||state.dismissed)return
    const operation='chat.allowHistory'
    const request=command(operation,target)
    pending=request
    publish({busy:true})
    try{
      const result=await detailCall(send,request)
      if(pending!==request)return
      if(result.allowed!==true)throw appError('invalidResponse')
      confirm()
    }catch(error){
      if(pending!==request)return
      await inspect(request,{intent:'history',operation,cause:classify(error),outcome:'unknown',attempts:[{operation,result:'failed'}]})
    }
  }
  async function verify(){
    const {issue}=state
    if(!pending||state.busy||issue?.outcome!=='unknown')return
    publish({...state,busy:true})
    await inspect(pending,issue)
  }
  function review(){
    if(!state.issue||state.busy||pending)return
    publish(state.issue.outcome==='unavailable'?{dismissed:true}:{})
  }
  return {get:()=>state,subscribe:(notify:()=>void)=>{listeners.add(notify);return ()=>{listeners.delete(notify)}},
    allow,verify,review,confirm}
}

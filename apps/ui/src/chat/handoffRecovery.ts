import {appError,command,isRecord,type ChatConfiguration,type Command,type Data,type ProviderName,type Target} from '@mirai/contracts'
import {detailCall} from '../projects/projectDetails'
import {classify,type ActionReport} from '../tabs/tabRecovery'
import {composerKey} from './composerTarget'

type Action='handoff.prepare'|'handoff.cancel'|'handoff.confirm'|'handoff.check'|'handoff.status'
type Outcome='ready'|'missing'|'cancelled'|'rejected'|'resume_failed'|'delivered'|'pending'|'uncertain'
type Job={id:string;action:Action;choice?:ChatConfiguration;source?:ProviderName}
type State={job?:Job;busy?:boolean;issue?:ActionReport;result?:Outcome;resume?:boolean}
type Ready={id:string;choice:ChatConfiguration;resume:boolean}
const empty:State={}
const states=new Map<string,State>()
const listeners=new Set<()=>void>()

function resultOf(id:string,data:Data):Outcome{
  const state=data.state
  if(data.id!==id||!['ready','missing','cancelled','rejected','resume_failed','delivered','pending','uncertain'].some(s=>s===state)||
    state==='ready'&&typeof data.resume!=='boolean')throw appError('invalidResponse')
  return state as Outcome
}

export function handoffController(target:Target,send:(request:Command)=>Promise<Data>){
  const key=composerKey(target)
  const snapshot=()=>states.get(key)??empty
  function publish(state:State){
    if(state.busy||state.issue)states.set(key,state)
    else states.delete(key)
    for(const listener of listeners)listener()
  }
  function resolve(job:Job,data:Data,issue:ActionReport):Ready|undefined{
    const result=resultOf(job.id,data)
    const {action,id,choice}=job
    if(result==='ready'&&action!=='handoff.cancel'){
      const config=data.configuration
      if(!choice||data.source!==job.source||!isRecord(config)||config.provider!==choice.provider||config.model!==choice.model||
        config.effort!==choice.effort)throw appError('invalidResponse')
    }
    if(result==='ready'&&action==='handoff.prepare'&&choice){
      publish({})
      return {id,choice,resume:data.resume===true}
    }
    if(result==='delivered'||result==='resume_failed'||result==='rejected'||
      result==='uncertain'&&action!=='handoff.check'||action==='handoff.cancel'&&(result==='cancelled'||result==='missing')){
      publish({})
      return
    }
    const outcome=result==='pending'?'unknown':result==='ready'||result==='uncertain'||action==='handoff.prepare'&&result==='missing'?'unchanged':'changed'
    publish({issue:{...issue,outcome},job,result,resume:data.resume===true})
  }
  async function verify(job:Job,issue:ActionReport){
    const operation='handoff.status'
    const attempts=issue.attempts.slice(-8)
    try{
      const data=await detailCall(send,command(operation,target,{id:job.id}))
      return resolve(job,data,{...issue,attempts:[...attempts,{operation,result:'ok'}]})
    }catch(error){
      const cause=classify(error)
      const gone=['invalidConversationTarget','sessionEnded','sessionUnavailable','activityArchived'].includes(cause)
      publish({job,issue:{...issue,cause:gone?cause:issue.cause,outcome:gone?'unavailable':'unknown',attempts:[...attempts,{operation,result:'failed'}]}})
    }
  }
  async function run(action:Action,payload:Data,choice?:ChatConfiguration,source?:ProviderName){
    if(snapshot()!==empty)return
    const request=command(action,target,payload)
    const id=action==='handoff.prepare'?request.operationId:String(payload.id)
    const job={action,id,choice,source}
    publish({job,busy:true})
    try{
      const data=await detailCall(send,request)
      const issue:ActionReport={intent:'handoff',operation:action,provider:choice?.provider,cause:'reviewThePendingHandoff',
        outcome:'unknown',attempts:[{operation:action,result:'ok'}]}
      if(action==='handoff.prepare'){
        return resolve(job,{...data,state:'ready'},issue)
      }
      if(action==='handoff.cancel'&&data.state==='cancelled'&&(data.id===undefined||data.id===id)){
        publish({})
        return
      }
      return resolve(job,data,issue)
    }catch(error){
      const issue:ActionReport={intent:'handoff',operation:action,provider:choice?.provider,cause:classify(error),
        outcome:'unknown',attempts:[{operation:action,result:'failed'}]}
      if(action==='handoff.status'){publish({job,issue});return}
      return verify(job,issue)
    }
  }
  return {snapshot,subscribe(listener:()=>void){listeners.add(listener);return ()=>{listeners.delete(listener)}},run,
    async recover(){
      const {busy,issue,job,result,resume}=snapshot()
      if(!issue||!job||busy)return
      if(issue.outcome==='unknown'){publish({busy:true,issue,job});return verify(job,issue)}
      publish({})
      if(result==='ready'&&job.action==='handoff.confirm'&&job.choice)return {id:job.id,choice:job.choice,resume:!!resume}
      if(result==='ready'&&job.action==='handoff.cancel'||result==='uncertain'&&job.action==='handoff.check')
        return run(job.action,{id:job.id},job.choice,job.source)
    }}
}

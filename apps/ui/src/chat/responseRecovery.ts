import {draftText,type QuestionDraft} from './questionDraft'
import {appError,isRecord,command,type Command,type Data,type Target} from '@mirai/contracts'
import {detailCall} from '../projects/projectDetails'
import {classify,type ActionReport} from '../tabs/tabRecovery'
import {composerKey} from './composerTarget'

const decisions={allow:'allowed',allowSession:'allowedSession',deny:'denied',answer:'answered'} as const
type Decision=keyof typeof decisions
type Entry={
  requestId:string;agentId?:string;decision?:Decision;issue?:ActionReport;request?:Command
  draft?:QuestionDraft;busy?:boolean;closed?:boolean;reason?:string
}
type Send=(request:Command)=>Promise<Data>
const empty:readonly Entry[]=[]
const states=new Map<string,readonly Entry[]>()
const listeners=new Set<()=>void>()

export function responseController(target:Target,send:Send){
  const key=composerKey(target)
  const snapshot=()=>states.get(key)??empty
  const find=(id:string)=>snapshot().find(item=>item.requestId===id)
  function publish(id:string,entry?:Entry){
    const next=snapshot().filter(item=>item.requestId!==id)
    if(entry)next.push(entry)
    if(next.length)states.set(key,next)
    else states.delete(key)
    for(const listener of listeners)listener()
  }
  function close(entry:Entry,issue?:ActionReport){
    const {requestId,agentId}=entry
    publish(requestId,{requestId,agentId,closed:true,issue,decision:entry.decision,draft:issue?entry.draft:undefined})
  }
  async function verify(entry:Entry,request:Command,issue:ActionReport){
    const operation='chat.responseStatus'
    const attempts=issue.attempts.slice(-8)
    const {requestId,decision}=entry
    try{
      const {status,state}=await detailCall(send,command(operation,target,{operationId:request.operationId,...request.payload}))
      if(status==='applied'){
        if(!decision||state!==decisions[decision])throw appError('invalidResponse')
        close(entry)
        return
      }
      const checked:ActionReport={...issue,attempts:[...attempts,{operation,result:'ok'}]}
      if(status==='changed'||status==='missing'||status==='expired'){
        close(entry,{...checked,outcome:'changed',cause:status==='changed'?'thisRequestWasAlreadyAnswered':
          status==='expired'?'thisRequestExpired':'requestNotFound'})
        return
      }
      if(status!=='pending'&&status!=='unknown')throw appError('invalidResponse')
      publish(requestId,{...entry,busy:false,request:status==='unknown'?request:undefined,
        issue:{...checked,outcome:status==='pending'?'unchanged':'unknown'}})
    }catch(error){
      const cause=classify(error)
      const failed:ActionReport={...issue,attempts:[...attempts,{operation,result:'failed'}]}
      if(['thisRequestExpired','thisRequestWasAlreadyAnswered','sessionUnavailable','requestNotFound','invalidConversationTarget'].includes(cause)){
        close(entry,{...failed,cause,outcome:'changed'})
        return
      }
      publish(requestId,{...entry,busy:false,request,issue:failed})
    }
  }
  return {snapshot,subscribe(listener:()=>void){listeners.add(listener);return ()=>{listeners.delete(listener)}},
    edit(requestId:string,draft:QuestionDraft,agentId?:string){
      const current=find(requestId)
      if(current?.busy||current?.closed||current?.issue)return
      publish(requestId,{requestId,agentId,decision:'answer',draft})
    },
    async respond(requestId:string,payload:Data,agentId?:string){
      const current=find(requestId)
      if(current?.busy||current?.closed||current?.issue)return
      const operation='chat.respond'
      const answering=isRecord(payload.answers)
      if(!answering&&(typeof payload.decision!=='string'||!Object.hasOwn(decisions,payload.decision)||payload.decision==='answer'))return
      const decision:Decision=answering?'answer':payload.decision as Decision
      const request=command(operation,target,{...payload,requestId})
      const entry={requestId,agentId,decision,draft:current?.draft,reason:typeof payload.message==='string'?payload.message:undefined}
      publish(requestId,{...entry,busy:true})
      try{
        const data=await detailCall(send,request)
        if(data.state!==decisions[decision])throw appError('invalidResponse')
        close(entry)
      }catch(error){
        await verify(entry,request,{intent:'requestResponse',operation,cause:classify(error),outcome:'unknown',
          attempts:[{operation,result:'failed'}]})
      }
    },
    async review(id:string,active:boolean){
      const entry=find(id)
      if(!entry?.issue||entry.busy)return
      if(entry.request){
        publish(id,{...entry,busy:true})
        await verify(entry,entry.request,entry.issue)
      }else if(entry.closed&&active)close(entry)
      else if(active&&entry.draft)publish(id,{requestId:id,decision:'answer',agentId:entry.agentId,draft:{...entry.draft,reviewed:true}})
      else publish(id)
    },
    forget(id:string){
      const entry=find(id)
      if(!entry||entry.busy||entry.issue)return
      if(draftText(entry.draft))close(entry,{intent:'requestResponse',operation:'chat.respond',outcome:'changed',cause:'questionClosedBeforeSending',attempts:[]})
      else publish(id)
    }}
}

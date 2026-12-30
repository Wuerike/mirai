import {validateAdvice,appError,command,type BaseOperation,type Command,type ConflictFile,type Data,type Target} from '@mirai/contracts'
import {chunks,type Advice} from '../../../../packages/contracts/src/conflictModel'
import {checkedConflict} from '../files/conflictRecovery'
import {detailCall} from '../projects/projectDetails'
import {classify,type ActionReport} from '../tabs/tabRecovery'
import {approve,review} from './baseAdvice'

export type GuideProvider='codex'|'claude'
type Turn={id:string;question:string;message:string}
type State={question:string;history:Turn[];proposals:ReturnType<typeof review>;issue?:ActionReport;busy?:boolean;stale?:number}

export function checkedAdvice(reply:unknown,source:string):Advice{
  return validateAdvice(reply,chunks(source).length)
}

export function adviceController(target:Target,op:BaseOperation,data:ConflictFile,provider:GuideProvider,
  send:(request:Command)=>Promise<Data>,current:()=>string|undefined,edit:(text:string)=>void){
  const listeners=new Set<()=>void>()
  let state:State={history:[],proposals:[],question:''}
  let attempts:ActionReport['attempts']=[]
  let generation=0
  function publish(next:State){
    state=next
    for(const notify of listeners)notify()
  }
  function failed(operation:'base.guide'|'base.read'|'base.apply',cause:string,stale?:number){
    const uncertain=operation==='base.guide'&&['summaryTimedOut','baseGuideFailed','agentDisconnected','serviceDisconnected','ETIMEDOUT','ECONNRESET','unknown'].includes(cause)
    const changed=cause==='baseStale'||cause==='conflictDecisionOutOfDate'
    attempts=[...attempts.slice(-6),{operation,result:'failed'}]
    publish({...state,busy:false,stale,issue:{operation,provider,intent:'advice',cause,attempts,
      outcome:changed?'changed':uncertain?'unknown':'unavailable'}})
  }
  async function analyze(language:string){
    const text=current()
    if(state.busy||text===undefined)return
    const {question,history}=state
    publish({...state,busy:true,issue:undefined,stale:undefined})
    try{
      const reply=await detailCall(send,command('base.guide',target,{provider,id:op.id,file:data.file,revision:data.revision,text,
        history:history.map(({question,message})=>({question,message})),question,language}))
      if(current()!==text){failed('base.guide','conflictDecisionOutOfDate');return}
      const advice=checkedAdvice(reply,text)
      const proposals=review(text,advice)
      attempts=[]
      publish({history:[...history,{id:crypto.randomUUID(),question,message:advice.message}],question:'',proposals})
    }catch(error){failed('base.guide',classify(error))}
  }
  async function apply(index?:number){
    const before=current()
    if(state.busy||before===undefined)return
    const selected=state.proposals.filter(p=>index===undefined||p.index===index)
    if(!selected.length)return
    const token=generation
    publish({...state,issue:undefined,busy:true,stale:undefined})
    try{
      const reply=await detailCall(send,command('base.read',target,{id:op.id,file:data.file}))
      const active=checkedConflict(reply,op,data.file).data
      if(active?.file!==data.file||active.revision!==data.revision||active.binary)throw appError('baseStale')
    }catch(error){failed('base.read',classify(error));return}
    if(token!==generation||current()!==before){failed('base.apply','conflictDecisionOutOfDate');return}
    const result=approve(before,selected)
    if(result.text!==before)edit(result.text)
    publish({...state,busy:false,proposals:state.proposals.filter(p=>!selected.includes(p))})
    if(result.stale)failed('base.apply','conflictDecisionOutOfDate',result.stale)
    else attempts=[]
  }
  return {
    analyze,apply,get:()=>state,
    ask(question:string){if(!state.busy)publish({...state,question})},
    dismiss(){if(!state.busy)publish({...state,issue:undefined,stale:undefined})},
    subscribe(notify:()=>void){
      listeners.add(notify)
      return ()=>{listeners.delete(notify);if(!listeners.size)generation++}
    }
  }
}

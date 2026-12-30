import {appError,command,type Command,type Data,type Target,type SkillMention} from '@mirai/contracts'
import type {QueueItem} from '../navigation'
import {detailCall} from '../projects/projectDetails'
import {classify,type ActionReport} from '../tabs/tabRecovery'
import {composerKey} from './composerTarget'
import {decodeSkillMentions,encodeSkills,moveSkillMentions} from './skillDraft'

const actions={
  'chat.queue.edit':'edited','chat.queue.remove':'removed','chat.queue.sendNow':'sent','chat.queue.resume':'resumed'
} as const
export type QueueAction=keyof typeof actions
type Editing={id:string;base:string;text:string;mentions:readonly SkillMention[]}
type State={editing?:Editing;busy?:boolean;issue?:ActionReport;pending?:Command;gone?:boolean}
type Send=(request:Command)=>Promise<Data>

function report(operation:QueueAction,cause:string,outcome:ActionReport['outcome'],local=false):ActionReport{
  return {intent:'queue',operation,cause,outcome,attempts:local?[]:[{operation,result:'failed'}]}
}

export function editConflict(editing:Editing,item?:QueueItem){
  if(!item||item.sender||item.id!==editing.id||item.text!==editing.base)
    return report('chat.queue.edit','thisMessageIsNoLongerQueued','changed',true)
}

const states=new Map<string,State>()
const listeners=new Set<()=>void>()
const empty:State={}
export function queueController(target:Target,send:Send){
  const key=composerKey(target)
  const snapshot=()=>states.get(key)??empty
  function publish(state:State){
    if(state.busy||state.editing||state.issue)states.set(key,state)
    else states.delete(key)
    for(const listener of listeners)listener()
  }
  async function verify(request:Command,issue:ActionReport){
    const operation='chat.queue.status'
    const attempts=issue.attempts.slice(-8)
    const {editing}=snapshot()
    try{
      const {status}=await detailCall(send,command(operation,target,{
        operationId:request.operationId,action:request.action,...request.payload
      }))
      if(status==='applied'){publish({});return}
      if(!['waiting','gone','changed','unknown'].some(s=>s===status))throw appError('invalidResponse')
      publish({editing,gone:status==='gone',pending:status==='unknown'?request:undefined,issue:{...issue,
        outcome:status==='waiting'?'unchanged':status==='unknown'?'unknown':'changed',attempts:[...attempts,{operation,result:'ok'}]}})
    }catch(error){
      const cause=classify(error)
      const gone=['sessionUnavailable','invalidConversationTarget','sessionEnded','activityArchived'].includes(cause)
      publish({editing,gone,pending:gone?undefined:request,issue:{...issue,cause:gone?cause:issue.cause,
        outcome:gone?'changed':'unknown',attempts:[...attempts,{operation,result:'failed'}]}})
    }
  }
  async function write(action:QueueAction,payload:Data){
    const state=snapshot()
    if(state.busy||state.issue||!!state.editing!==(action==='chat.queue.edit'))return
    const request=command(action,target,payload)
    publish({...state,busy:true})
    try{
      const result=await detailCall(send,request)
      if(result[actions[action]]!==true)throw appError('invalidResponse')
      publish({})
    }catch(error){
      await verify(request,report(action,classify(error),'unknown'))
    }
  }
  return {
    snapshot,subscribe(listener:()=>void){listeners.add(listener);return ()=>{listeners.delete(listener)}},
    start(item:QueueItem){
      if(!item.sender&&snapshot()===empty)publish({editing:{id:item.id,base:item.text,...decodeSkillMentions(item.text)}})
    },
    input(text:string){
      const state=snapshot(),editing=state.editing
      if(!editing||state.busy||state.pending)return
      publish({...state,issue:state.issue?.outcome==='changed'?state.issue:undefined,editing:{...editing,text,
        mentions:moveSkillMentions(editing.text,text,editing.mentions)}})
    },
    save(item?:QueueItem){
      const {editing,busy,issue}=snapshot()
      if(!editing||!item||busy||issue||editConflict(editing,item))return
      const text=encodeSkills(editing.text,editing.mentions)
      if(!text.trim()&&!item.attachments.length){
        publish({editing,issue:report('chat.queue.edit','theMessageCannotBeEmpty','unchanged',true)})
        return
      }
      if(text===editing.base){publish({});return}
      return write('chat.queue.edit',{id:editing.id,expectedText:editing.base,text})
    },
    act(action:'chat.queue.sendNow'|'chat.queue.remove',item:QueueItem){
      if(item.sender&&action==='chat.queue.sendNow')return
      return write(action,{id:item.id,expectedText:item.text})
    },
    resume(items:QueueItem[]){
      if(items.length)return write('chat.queue.resume',{expectedIds:items.map(i=>i.id)})
    },
    cancel(){
      const state=snapshot()
      if(!state.busy&&!state.pending)publish({})
    },
    review(item?:QueueItem){
      const state=snapshot()
      if(state.busy)return
      if(state.pending&&state.issue){
        publish({...state,busy:true})
        return verify(state.pending,state.issue)
      }
      if(!state.editing){publish({});return}
      if(!item||item.sender||item.id!==state.editing.id||state.gone)return
      publish({editing:{...state.editing,base:item.text}})
    }
  }
}

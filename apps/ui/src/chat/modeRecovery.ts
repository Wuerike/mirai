import {composerKey} from './composerTarget'
import {accessModes,appError,command,type AccessMode,type Command,type Data,type Target} from '@mirai/contracts'
import {detailCall} from '../projects/projectDetails'
import {classify,type ActionReport} from '../tabs/tabRecovery'

type Selection={current:AccessMode;next:AccessMode|null}
type State={issue?:ActionReport;request?:Command;requested?:AccessMode;selection?:Selection;busy?:boolean;reconnect?:boolean}
const states=new Map<string,State>()
const empty:State={}
const listeners=new Set<()=>void>()
function selectionOf(data:Data):Selection{
  const current=accessModes.find(m=>m===data.accessMode)
  const next=data.nextAccessMode===null?null:accessModes.find(m=>m===data.nextAccessMode)
  if(!current||next===undefined||current===next)throw appError('invalidResponse')
  return {current,next}
}

export function modeController(target:Target,send:(request:Command)=>Promise<Data>){
  const key=composerKey(target)
  const snapshot=()=>states.get(key)??empty
  function publish(state:State){
    if(state.busy||state.issue)states.set(key,state)
    else states.delete(key)
    for(const listener of listeners)listener()
  }
  async function verify(request:Command,requested:AccessMode,issue:ActionReport){
    const operation='session.accessStatus'
    const attempts=issue.attempts.slice(-8)
    try{
      const data=await detailCall(send,command(operation,request.target,{operationId:request.operationId,...request.payload}))
      const selection=selectionOf(data)
      const {status,connected,hasProviderSession}=data
      if(typeof connected!=='boolean'||typeof hasProviderSession!=='boolean'||
        status==='applied'&&(selection.next??selection.current)!==requested||
        status==='unchanged'&&(selection.current!==request.payload.expectedMode||selection.next!==request.payload.expectedNextMode))
        throw appError('invalidResponse')
      const reconnect=status==='applied'&&hasProviderSession&&!connected
      if(status==='applied'&&!reconnect){publish({});return}
      if(!reconnect&&status!=='unchanged'&&status!=='changed'&&status!=='unknown')throw appError('invalidResponse')
      publish({requested,selection,reconnect,request:status==='unknown'?request:undefined,
        issue:{...issue,outcome:status==='changed'?'changed':status==='unchanged'?'unchanged':reconnect?'unavailable':'unknown',
          attempts:[...attempts,{operation,result:'ok'}]}})
    }catch(error){
      const cause=classify(error)
      const gone=['sessionUnavailable','sessionEnded','invalidConversationTarget','activityArchived'].includes(cause)
      publish({requested,request:gone?undefined:request,issue:{...issue,cause:gone?cause:issue.cause,
        outcome:gone?'unavailable':'unknown',attempts:[...attempts,{operation,result:'failed'}]}})
    }
  }
  return {snapshot,subscribe(listener:()=>void){listeners.add(listener);return ()=>{listeners.delete(listener)}},
    async change(accessMode:AccessMode,expectedMode:AccessMode,expectedNextMode:AccessMode|null=null){
      if(snapshot()!==empty||accessMode===(expectedNextMode??expectedMode))return
      const operation='session.setAccessMode'
      const request=command(operation,target,{accessMode,expectedMode,expectedNextMode})
      publish({busy:true,requested:accessMode})
      try{
        const result=await detailCall(send,request)
        const {current,next}=selectionOf({nextAccessMode:null,...result})
        if((next??current)!==accessMode||next&&current!==expectedMode)throw appError('invalidResponse')
        publish({})
      }catch(error){
        await verify(request,accessMode,{intent:'sessionMode',operation,cause:classify(error),
          outcome:'unknown',attempts:[{operation,result:'failed'}]})
      }
    },
    async review(){
      const state=snapshot()
      if(state.busy||!state.issue)return
      if(!state.request||!state.requested){publish({});return}
      publish({...state,busy:true})
      await verify(state.request,state.requested,state.issue)
    }}
}

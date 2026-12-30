import {appError,command,isEffortLevel,isRecord,type Command,type Data,type Target,type ChatConfiguration,type ProviderName} from '@mirai/contracts'
import {detailCall} from '../projects/projectDetails'
import {classify,type ActionReport} from '../tabs/tabRecovery'
import {composerKey} from './composerTarget'

export function checkedCatalog(data:Data,provider:ProviderName,revision:string|undefined,snapshot:boolean){
  const seen=new Set<string>()
  const {models,current,currentEffort,effortConfirmedAt,catalogConfirmedAt}=data
  const date=(n:unknown)=>typeof n==='number'&&Number.isSafeInteger(n)&&n>=0
  if(data.provider!==provider||revision!==undefined&&data.catalogRevision!==revision||
    data.catalogRevision!==undefined&&typeof data.catalogRevision!=='string'||
    current!==undefined&&(typeof current!=='string'||!current.trim())||currentEffort!==undefined&&!isEffortLevel(currentEffort)||
    catalogConfirmedAt!==undefined&&!date(catalogConfirmedAt)||
    effortConfirmedAt!==undefined&&(!isRecord(effortConfirmedAt)||!Object.values(effortConfirmedAt).every(date)))
    throw appError('invalidResponse')
  if(models===undefined&&snapshot)return data
  if(!Array.isArray(models))throw appError('invalidResponse')
  for(const model of models){
    if(!isRecord(model)||typeof model.value!=='string'||!model.value.trim()||seen.has(model.value)||
      typeof model.displayName!=='string'||!model.displayName.trim()||
      model.description!==undefined&&typeof model.description!=='string'||
      model.efforts!==undefined&&(!Array.isArray(model.efforts)||!model.efforts.every(isEffortLevel))||
      model.defaultEffort!==undefined&&!isEffortLevel(model.defaultEffort))throw appError('invalidResponse')
    seen.add(model.value)
  }
  return data
}

export function modelFailure(provider:ProviderName,operation:'chat.configure'|'chat.models'|'handoff.prepare',error:unknown):ActionReport{
  return {intent:'modelPicker',provider,operation,cause:classify(error),outcome:operation==='chat.configure'?'unknown':'unavailable',
    attempts:[{operation,result:'failed'}]}
}

type State={selection?:ChatConfiguration&{useAgentDefault?:true};busy?:boolean;issue?:ActionReport;pending?:Command}
const states=new Map<string,State>()
const empty:State={}
const listeners=new Set<()=>void>()
export function configurationController(target:Target,send:(request:Command)=>Promise<Data>){
  const key=composerKey(target)
  const snapshot=()=>states.get(key)??empty
  function publish(state:State){
    if(state.busy||state.issue)states.set(key,state)
    else states.delete(key)
    for(const listener of listeners)listener()
  }
  async function verify(request:Command,issue:ActionReport){
    const operation='chat.configurationStatus'
    const attempts=issue.attempts.slice(-8)
    const {selection}=snapshot()
    try{
      const {status}=await detailCall(send,command(operation,target,{operationId:request.operationId,...request.payload}))
      if(status==='applied'){publish({});return true}
      if(status!=='unchanged'&&status!=='changed'&&status!=='unknown')throw appError('invalidResponse')
      publish({selection,pending:status==='unknown'?request:undefined,issue:{...issue,outcome:status,attempts:[...attempts,{operation,result:'ok'}]}})
    }catch(error){
      const cause=classify(error)
      const gone=['sessionUnavailable','sessionEnded','activityArchived','invalidConversationTarget'].includes(cause)
      publish({selection,pending:gone?undefined:request,issue:{...issue,cause:gone?cause:issue.cause,outcome:gone?'unavailable':'unknown',
        attempts:[...attempts,{operation,result:'failed'}]}})
    }
    return false
  }
  return {snapshot,subscribe(listener:()=>void){listeners.add(listener);return ()=>{listeners.delete(listener)}},
    async apply(choice:ChatConfiguration,expected:ChatConfiguration,catalogRevision?:string,useAgentDefault?:true){
      if(snapshot()!==empty)return false
      const request=command('chat.configure',target,{...choice,useAgentDefault,catalogRevision,expected:{...expected,effort:expected.effort??null}})
      publish({selection:{...choice,useAgentDefault},busy:true})
      try{
        const result=await detailCall(send,request)
        if(result.provider!==choice.provider||result.model!==choice.model||result.effort!==choice.effort)throw appError('invalidResponse')
        publish({})
        return true
      }catch(error){return verify(request,modelFailure(choice.provider,'chat.configure',error))}
    },
    async review(){
      const state=snapshot()
      if(state.busy||!state.issue)return false
      if(!state.pending){publish({});return false}
      publish({...state,busy:true})
      return verify(state.pending,state.issue)
    }}
}

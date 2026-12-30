import {appError,command,isEffortLevel,isRecord,type Command,type Data,type ProviderName,type SubscriptionUsage,type Target} from '@mirai/contracts'
import {detailCall} from '../../projects/projectDetails'
import {usageResult} from '../../subscriptionRecovery'
import {classify,type ActionReport} from '../../tabs/tabRecovery'

export function checkedStatus(value:Data){
  const {threadId,context,contextUsage,model,cwd,effort,version,account,accountUnavailable}=value
  if(!isRecord(context)||context.provider!=='codex'||typeof threadId!=='string'||!threadId.trim()||context.threadId!==threadId||
      accountUnavailable!==undefined&&typeof accountUnavailable!=='boolean'||
      [model,cwd,version].some(s=>s!==undefined&&typeof s!=='string')||effort!==undefined&&!isEffortLevel(effort))
    throw appError('invalidResponse')
  let tokens:{used:number;window?:number}|undefined
  if(contextUsage!==undefined){
    if(!isRecord(contextUsage))throw appError('invalidResponse')
    const {used,window}=contextUsage
    if(typeof used!=='number'||!Number.isSafeInteger(used)||used<0||
      window!==undefined&&(typeof window!=='number'||!Number.isSafeInteger(window)||window<=0))throw appError('invalidResponse')
    tokens={used,window}
  }
  const partial=accountUnavailable===true||account!==undefined&&account!=='chatgpt'&&account!=='apiKey'
  return {model:typeof model==='string'?model:undefined,cwd:typeof cwd==='string'?cwd:undefined,threadId,
    version:typeof version==='string'?version:undefined,effort,tokens,account:partial?undefined:account,partial}
}

type Source='status.read'|'usage.read'
type Snapshot<T>={value?:T;issue?:ActionReport;updated?:number;stale?:boolean;busy?:boolean}
type State={'status.read':Snapshot<ReturnType<typeof checkedStatus>>;'usage.read':Snapshot<SubscriptionUsage|null>}

export function statusFailure(provider:ProviderName,operation:Source|'clipboard.writeText',cause:string,previous?:ActionReport):ActionReport{
  return {intent:'statusPanel',provider,operation,outcome:'unavailable',cause,
    attempts:[...previous?.attempts.slice(-8)??[],{operation,result:'failed'}]}
}

export function statusController(target:Target,provider:ProviderName,send:(request:Command)=>Promise<Data>){
  let state:State={'status.read':{},'usage.read':{}}
  const listeners=new Set<()=>void>()
  let generation=0
  const publish=(change:Partial<State>)=>{
    state={...state,...change}
    for(const listener of listeners)listener()
  }
  async function read(source:Source){
    if(state[source].busy||source==='status.read'&&provider!=='codex')return
    const id=generation
    const issue=(cause:string)=>statusFailure(provider,source,cause,state[source].issue)
    publish({[source]:{...state[source],busy:true}})
    try{
      const reply=await detailCall(send,source==='status.read'?command('chat.codexComposer',target,{action:source}):
        command(source,target,{provider,statusPanel:true}))
      if(id!==generation)return
      if(source==='status.read'){
        const value=checkedStatus(reply)
        publish({[source]:{value,updated:Date.now(),issue:value.partial?issue('statusAccountUnavailable'):undefined}})
      }else{
        const value=usageResult(provider,reply.subscription)
        const stale=value?.status==='stale'
        publish({[source]:{value,stale,updated:value?.updatedAt??undefined,
          issue:stale?issue('usageStale'):value?.status==='unavailable'?issue('usageUnavailable'):undefined}})
      }
    }catch(error){
      if(id!==generation)return
      const cause=classify(error)
      const previous=state['status.read']
      if(source==='status.read'&&previous.value&&['serviceDisconnected','connectionClosed','ETIMEDOUT','ECONNRESET','EBUSY'].includes(cause)){
        const value={...previous.value,threadId:'',cwd:undefined,account:undefined}
        publish({[source]:{value,updated:previous.updated,stale:true,issue:issue(cause)}})
      }else publish({[source]:{issue:issue(cause)}})
    }
  }
  return {snapshot:()=>state,subscribe(listener:()=>void){listeners.add(listener);return ()=>{listeners.delete(listener)}},read,
    refresh(){void read('status.read');void read('usage.read')},
    stop(){generation++;state={'status.read':{},'usage.read':{}}}}
}

// Never copy native thread IDs, paths, account details, model names or quota labels.
export function statusDiagnostic(provider:ProviderName,state:State){
  const info=state['status.read'],usage=state['usage.read']
  return JSON.stringify({formatVersion:1,provider,
    session:provider!=='codex'?'local':info.stale?'stale':info.issue?info.value?'partial':'unavailable':info.value?'available':'loading',
    statusCause:info.issue?.cause,usage:usage.value?.status??(usage.issue?'unavailable':usage.value===null?'empty':'loading'),
    usageCause:usage.issue?.cause},null,2)
}

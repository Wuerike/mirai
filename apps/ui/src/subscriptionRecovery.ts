import {appError,isRecord,type ProviderName,type SubscriptionUsage,type UsageWindow,type UsageBalance} from '@mirai/contracts'
import {classify,type ActionReport} from './tabs/tabRecovery'

function validTime(value:unknown):value is number{
  return typeof value==='number'&&Number.isFinite(value)&&Math.abs(value)<=8.64e15
}
function validMetric(value:unknown){
  return isRecord(value)&&typeof value.label==='string'&&(value.resetsAt===undefined||validTime(value.resetsAt))
}
function usageWindow(value:unknown):value is UsageWindow{
  return isRecord(value)&&validMetric(value)&&typeof value.percent==='number'&&Number.isFinite(value.percent)&&value.percent>=0
}
function balance(value:unknown):value is UsageBalance{
  return isRecord(value)&&validMetric(value)&&!('percent' in value)&&typeof value.unit==='string'&&
    (value.value==='∞'||typeof value.value==='number'&&Number.isFinite(value.value))
}

// Only the service can verify that a cached reading belongs to the current
// account. A transport error must not reuse a previous identity or balance.
export function usageResult(provider:ProviderName,value:unknown):SubscriptionUsage|null{
  if(value===null)return null
  if(!isRecord(value)||value.provider!==provider)throw appError('invalidResponse')
  const {status,updatedAt,windows,balances,publicName}=value
  if(status==='unavailable')return {provider,status,updatedAt:null,windows:[],balances:[],summary:null}
  if((status!=='available'&&status!=='stale')||!(updatedAt===null||validTime(updatedAt))||
    !Array.isArray(windows)||!windows.every(usageWindow)||!Array.isArray(balances)||!balances.every(balance)||
    !(windows.length||balances.length))throw appError('invalidResponse')
  const peak=windows.reduce<UsageWindow|null>((max,next)=>!max||next.percent>max.percent?next:max,null)
  return {provider,status,updatedAt,windows,balances,summary:peak??balances[0],
    ...(typeof publicName==='string'?{publicName}:{})}
}

export function usageIssue(provider:ProviderName,reason:'usageStale'|'usageUnavailable'|{error:unknown},previous?:ActionReport):ActionReport{
  const operation='usage.read'
  const cause=typeof reason==='string'?reason:classify(reason.error)
  return {operation,provider,cause,intent:'subscription',outcome:'unavailable',
    attempts:[...previous?.attempts.slice(-9)??[],{operation,result:'failed'}]}
}

export async function readUsage(provider:ProviderName,read:()=>Promise<unknown>,signal:AbortSignal){
  let timer:ReturnType<typeof setTimeout>|undefined
  let cancel=()=>{}
  try{
    const timeout=new Promise<never>((_,reject)=>{
      cancel=()=>reject(appError('serviceDisconnected'))
      signal.addEventListener('abort',cancel,{once:true})
      timer=setTimeout(()=>reject(Object.assign(Error(),{code:'ETIMEDOUT'})),30000)
    })
    return usageResult(provider,await Promise.race([read(),timeout]))
  }finally{
    signal.removeEventListener('abort',cancel)
    clearTimeout(timer)
  }
}

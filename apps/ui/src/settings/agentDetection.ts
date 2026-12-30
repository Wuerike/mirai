import {appError,isProviderName,isRecord,type AgentInventoryState} from '@mirai/contracts'
import {classify,type ActionReport} from '../tabs/tabRecovery'

export function checkedInventory(value:unknown,environment:string){
  if(!isRecord(value)||value.environmentId!==environment||!Number.isSafeInteger(value.generation)||
    !['checking','checked','failed'].includes(String(value.status))||!Array.isArray(value.clients))throw appError('invalidResponse')
  const ids=new Set<string>()
  for(const client of value.clients){
    if(!isRecord(client)||!isProviderName(client.id)||ids.has(client.id)||
      !['missing','ready','failed','login','incompatible'].includes(String(client.status))||
      (client.version!==undefined&&typeof client.version!=='string'))throw appError('invalidResponse')
    ids.add(client.id)
  }
  return value as unknown as AgentInventoryState
}

export function detectionIssue(operation:'providers.detect'|'providers.status',result:{error:unknown}|{inventory:AgentInventoryState},previous?:ActionReport):ActionReport|undefined{
  const failed='inventory' in result?result.inventory.clients.find(client=>client.status==='failed'):undefined
  if('inventory' in result&&!failed&&result.inventory.status!=='failed')return
  return {operation,intent:'guide',provider:failed?.id,cause:'error' in result?classify(result.error):'agentSetupCheckFailed',
    outcome:'unavailable',attempts:[...previous?.attempts.slice(-9)??[],{operation,result:'failed'}]}
}

export async function checkAgents<T>(request:Promise<T>,timeout:number):Promise<T>{
  let timer:ReturnType<typeof setTimeout>|undefined
  try{
    return await Promise.race([request,new Promise<never>((_,reject)=>{
      timer=setTimeout(()=>reject(Object.assign(Error(),{code:'ETIMEDOUT'})),timeout)
    })])
  }finally{clearTimeout(timer)}
}

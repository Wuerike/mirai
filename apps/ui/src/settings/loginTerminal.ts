import {appError,command,type AgentLoginView,type Command,type Data,type ProviderName,type Target} from '@mirai/contracts'
import {classify,type ActionReport} from '../tabs/tabRecovery'
import {checkAgents} from './agentDetection'

type Operation='providers.loginRead'|'providers.loginWrite'|'providers.loginClose'
export function terminalFailure(provider:ProviderName,operation:Operation,error:unknown,previous?:ActionReport):ActionReport{
  return {intent:'agentLogin',provider,operation,cause:classify(error),outcome:'unknown',
    attempts:[...previous?.attempts.slice(-8)??[],{operation,result:'failed'}]}
}

export function loginView(reply:Data,after:number){
  const {cursor,output,status,truncated,lastInputId,inputReady}=reply
  if(typeof cursor!=='number'||!Number.isSafeInteger(cursor)||cursor<after||typeof output!=='string'||
    (truncated===true?cursor-after<=output.length:cursor-after!==output.length)||
    (truncated!==undefined&&typeof truncated!=='boolean')||typeof inputReady!=='boolean'||
    (lastInputId!==undefined&&typeof lastInputId!=='string')||
    (status!=='running'&&status!=='complete'&&status!=='failed'))throw appError('invalidResponse')
  return reply as unknown as AgentLoginView
}

export async function closeLogin(call:(request:Command)=>Promise<Data>,target:Target,provider:ProviderName,
  operationId:string,previous?:ActionReport):Promise<ActionReport|undefined>{
  const operation='providers.loginClose'
  let issue:ActionReport
  if(previous?.operation===operation&&previous.outcome==='unknown'){
    issue={...previous,attempts:previous.attempts.slice(-8)}
  }else{
    try{
      const response=await checkAgents(call(command(operation,target,{operationId})),10000)
      if(response.closed!==true)throw appError('invalidResponse')
      return
    }catch(error){issue=terminalFailure(provider,operation,error,previous)}
  }
  // Absence includes another owner's login. Never follow a replacement ID.
  const status='providers.loginStatus'
  try{
    const response=await checkAgents(call(command(status,target,{provider,operationId})),10000)
    if(response.state==='none'||response.state==='busy')return
    if(response.state!=='owned'||typeof response.operationId!=='string'||!response.operationId.trim())throw appError('invalidResponse')
    if(response.operationId!==operationId)return
    issue.attempts.push({operation:status,result:'ok'})
    issue.outcome='unchanged'
  }catch(error){
    issue.cause=classify(error)
    issue.attempts.push({operation:status,result:'failed'})
  }
  return issue
}

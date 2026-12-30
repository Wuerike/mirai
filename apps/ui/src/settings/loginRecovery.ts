import {appError,command,type Command,type Data,type ProviderName,type Target} from '@mirai/contracts'
import {classify,type ActionReport} from '../tabs/tabRecovery'
import {checkAgents} from './agentDetection'

export type LoginFailure={request:Command;issue:ActionReport}
type LoginStarted={operationId:string}
const refused=new Set(['invalidAccess','agentUnavailableDetail','githubCopilotRequiresSignInAuthenticateTheCopilot',
  'agentAcpIncompatible','unknownProvider','providerUnavailable','agentLoginFailed','agentExited'])
function loginId(value:unknown):string{
  if(typeof value!=='string'||!value.trim()||value.length>256||/[\r\n]/.test(value))throw appError('invalidResponse')
  return value
}

export async function openAgentLogin(call:(request:Command)=>Promise<Data>,target:Target,provider:ProviderName,
  previous?:LoginFailure):Promise<LoginFailure|LoginStarted>{
  const operation='providers.login'
  const request=previous?.request??command(operation,target,{provider})
  const issue:ActionReport={intent:'agentLogin',operation,provider,outcome:'unknown',
    cause:previous?.issue.cause??'unknown',attempts:[...previous?.issue.attempts.slice(-7)??[]]}
  async function verify():Promise<LoginFailure|LoginStarted|null>{
    const status='providers.loginStatus'
    try{
      const result=await checkAgents(call(command(status,target,{provider,operationId:request.operationId})),10000)
      if(result.state==='owned')return {operationId:loginId(result.operationId)}
      if(result.state!=='none'&&result.state!=='busy')throw appError('invalidResponse')
      issue.attempts.push({operation:status,result:'ok'})
      if(result.state==='none'){
        issue.outcome='unchanged'
        return null
      }
      issue.cause='operationInProgress'
      issue.outcome='unavailable'
    }catch(error){
      issue.cause=classify(error)
      issue.outcome='unknown'
      issue.attempts.push({operation:status,result:'failed'})
    }
    return {request,issue}
  }
  // Verifying an uncertain result or another connection's lock cannot launch
  // an authentication process. A second gesture is required after absence.
  if(previous){
    const checked=await verify()
    if(checked)return checked
    if(previous.issue.outcome!=='unchanged')return {request,issue}
  }
  try{
    const result=await checkAgents(call(request),10000)
    return {operationId:loginId(result.operationId)}
  }catch(error){
    issue.cause=classify(error)
    issue.attempts.push({operation,result:'failed'})
    if(issue.cause==='operationInProgress')issue.outcome='unavailable'
    else if(refused.has(issue.cause))issue.outcome='unchanged'
    else{
      const checked=await verify()
      if(checked)return checked
    }
    return {issue,request}
  }
}

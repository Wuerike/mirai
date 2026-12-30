import {appError,command,type Command,type Data,type Locale} from '@mirai/contracts'
import {classify,type ActionReport} from '../tabs/tabRecovery'
import {sameSession,titleCall} from '../workspaces/renameRecovery'

export async function resolveTitleDecision(send:(request:Command)=>Promise<Data>,request:Command,language:Locale,previous?:ActionReport){
  const operation='session.decideTitle'
  const {target,operationId,payload}=request
  const issue:ActionReport={intent:'titleDecision',operation,cause:previous?.cause??'unknown',outcome:'unknown',
    attempts:previous?.attempts.slice(-7)??[]}
  if(!previous){
    try{
      const result=await titleCall(send,request)
      if(!sameSession(result.target,target))throw appError('invalidResponse')
      return
    }catch(error){
      issue.cause=classify(error)
      issue.attempts.push({operation,result:'failed'})
    }
  }
  try{
    const result=await titleCall(send,command('session.name',target,{language,operationId,payload}))
    if(typeof result?.title!=='string'||!result.title.trim()||typeof result.decided!=='boolean'||
      (result.offerId!==null&&(typeof result.offerId!=='string'||!result.offerId)))throw appError('invalidResponse')
    if(result.decided)return
    issue.outcome=result.offerId===payload.offerId?'unchanged':'changed'
    issue.attempts.push({operation:'session.name',result:'ok'})
  }catch(error){
    issue.cause=classify(error)
    issue.attempts.push({operation:'session.name',result:'failed'})
  }
  return issue
}

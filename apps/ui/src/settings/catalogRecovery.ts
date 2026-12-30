import {appError,ApplicationError,type ProviderName} from '@mirai/contracts'
import {classify,type ActionReport} from '../tabs/tabRecovery'

const signIn=new Set(['codexCatalogAuth','codexRequiresSignInRunCodexLoginIn','githubCopilotRequiresSignInAuthenticateTheCopilot'])
export function catalogFailure(provider:ProviderName,error:unknown,previous?:ActionReport):ActionReport{
  const code=error instanceof ApplicationError?error.issue.code:undefined
  const cause=code&&signIn.has(code)?'signIn':classify(error)
  return {intent:'guide',operation:'providers.models',provider,cause,outcome:'unavailable',
    attempts:[...previous?.attempts.slice(-9)??[],{operation:'providers.models',result:'failed'}]}
}

export function confirmedEfforts<T extends {efforts?:readonly string[]}>(row:T|undefined){
  if(!row?.efforts)throw appError('invalidEffort')
  return row
}

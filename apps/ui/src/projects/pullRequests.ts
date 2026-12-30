import {appError,githubRepository,isRecord} from '@mirai/contracts'
import {classify,type ActionReport} from '../tabs/tabRecovery'

export type Pull={number:number;title:string;author:string;branch:string;url:string;draft:boolean;updatedAt:number}

export function checkedPulls(value:unknown,origin:string):Pull[]{
  if(!githubRepository(origin)||!Array.isArray(value)||value.length>5)throw appError('invalidResponse')
  const seen=new Set<number>()
  return value.map(item=>{
    if(!isRecord(item))throw appError('invalidResponse')
    const {number,title,author,branch,url,draft,updatedAt}=item
    if(typeof number!=='number'||!Number.isSafeInteger(number)||number<1||seen.has(number)||
      typeof title!=='string'||!title.trim()||typeof branch!=='string'||typeof author!=='string'||typeof draft!=='boolean'||
      typeof updatedAt!=='number'||!Number.isSafeInteger(updatedAt)||updatedAt<0||updatedAt>8640000000000000||
      typeof url!=='string'||url.toLowerCase()!==origin.toLowerCase()+'/pull/'+number)throw appError('invalidResponse')
    seen.add(number)
    return {number,title,author,branch,url,draft,updatedAt}
  })
}

export function originChanged(cause:string){
  return ['unknownProject','invalidProject','githubOriginMissing','theOriginRemoteIsNotOnGithub','enterTheGitCloneRoot',
    'notAGitRepository','ENOENT','ENOTDIR'].includes(cause)
}

export function pullsFailure(error:unknown,previous?:ActionReport):ActionReport{
  const operation='project.pulls'
  return {intent:'projectPulls',operation,cause:classify(error),outcome:'unavailable',
    attempts:[...previous?.attempts.slice(-8)??[],{operation,result:'failed'}]}
}

export function retainedPulls(previous:Pull[]|undefined,cause:string){
  if(!previous?.length||!['pullsUnavailable','serviceDisconnected','environmentUnavailable','ETIMEDOUT',
    'ECONNRESET','installTheGithubCliGhToSeePull'].includes(cause))return
  return previous
}

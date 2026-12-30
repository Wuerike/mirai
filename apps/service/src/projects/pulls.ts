import {appError,githubRepository,isRecord,type Command} from '@mirai/contracts'
import {nativeTools} from '../environment/native'
import {runTool} from '../environment/process'
import type {Store} from '../storage/database'
import {projectRoot,readGit,webUrl} from './catalog'

async function repository(store:Store,request:Command){
  const {path}=await projectRoot(store,request)
  const names=await readGit(path,'remote').catch(()=>{throw appError('pullsUnavailable','')})
  if(!names.split('\n').includes('origin'))throw appError('githubOriginMissing')
  const remote=webUrl(await readGit(path,'remote','get-url','origin').catch(()=>{throw appError('pullsUnavailable','')}))
  if(!remote||!githubRepository(remote.url)||
    (request.payload.expectedOrigin!==undefined&&request.payload.expectedOrigin!==remote.url)){
    throw appError('theOriginRemoteIsNotOnGithub')
  }
  return remote.url
}

async function list(repository:string){
  const args=['pr','list','-R',repository.slice('https://'.length),'--state','open','--limit','5',
    '--json','number,title,author,headRefName,url,isDraft,updatedAt']
  return (await runTool(nativeTools().gh,args,{timeout:30000,env:{...process.env,GH_PROMPT_DISABLED:'1'}})).stdout
}

export async function openPulls(store:Store,request:Command,query=list){
  const origin=await repository(store,request)
  let output:string
  try{output=await query(origin)}
  catch(error){
    const {code,stderr}=error as {code?:string|number;stderr?:string}
    if(code==='ENOENT')throw appError('installTheGithubCliGhToSeePull')
    if(code===4||/gh auth login|not logged (?:in|into)|bad credentials|HTTP 401/i.test(stderr??''))throw appError('githubSignIn')
    if(/HTTP (403|404)|repository not found|resource not accessible/i.test(stderr??''))throw appError('projectPullsDenied')
    throw appError('pullsUnavailable','')
  }
  if(await repository(store,request)!==origin)throw appError('theOriginRemoteIsNotOnGithub')
  let rows:unknown
  try{rows=JSON.parse(output)}catch{throw appError('invalidResponse')}
  if(!Array.isArray(rows)||rows.length>5)throw appError('invalidResponse')
  const seen=new Set<number>()
  return {pulls:rows.map(row=>{
    if(!isRecord(row))throw appError('invalidResponse')
    const {number,title,author,headRefName,url,isDraft,updatedAt}=row
    if(typeof number!=='number'||!Number.isSafeInteger(number)||number<=0||seen.has(number)||
      typeof title!=='string'||!title.trim()||typeof headRefName!=='string'||!headRefName||
      typeof url!=='string'||url.toLowerCase()!==origin.toLowerCase()+'/pull/'+number||
      typeof isDraft!=='boolean'||typeof updatedAt!=='string'||!Number.isFinite(Date.parse(updatedAt))||
      (author!=null&&(!isRecord(author)||typeof author.login!=='string')))throw appError('invalidResponse')
    seen.add(number)
    return {number,title,author:author?.login??'',branch:headRefName,url,draft:isDraft,updatedAt:Date.parse(updatedAt)}
  })}
}

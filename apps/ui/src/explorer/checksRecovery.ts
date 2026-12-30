import {appError,command,githubRepository,isRecord,type Command,type Data,type Target} from '@mirai/contracts'
import {detailCall} from '../projects/projectDetails'
import {classify,type ActionReport} from '../tabs/tabRecovery'
import type {Check} from './rules'

export type Missing='checks'|'comments'|'reviews'
export interface Comment { kind: 'comment' | 'review'; at?: number; body: string; state?: string; url: string | null; author: string; bot: boolean }
export interface PullInfo {
  branch?: string | null; pr?: { number: number; title: string; state: string; draft: boolean; url: string; updatedAt?: number } | null
  checks?: Check[]; comments?: Comment[]; loading?: boolean; at?: number
  issue?:ActionReport; missing?:Missing[]; stale?:boolean
}
const validTime=(v:unknown)=>v===undefined||typeof v==='number'&&Number.isFinite(v)&&Math.abs(v)<=8640000000000000
const text=(v:unknown)=>typeof v==='string'&&!!v.trim()
function validLink(value:unknown){
  if(value===null)return true
  if(typeof value!=='string'||!value.startsWith('https://'))return false
  try{
    const url=new URL(value)
    return !url.username&&!url.password&&url.href===value
  }catch{return false}
}

function failure(cause:string,last?:ActionReport):ActionReport{
  return {intent:'checks',operation:'github.pr',cause,outcome:'unavailable',
    attempts:[...last?.attempts.slice(-8)??[],{operation:'github.pr',result:'failed'}]}
}

export function checkedPull(data:Data,expectedOrigin?:string):PullInfo{
  const {repository,branch,pr,checks,comments,missing=[],issue,originVersion}=data
  if(typeof repository!=='string'||!githubRepository('https://github.com/'+repository)||
    branch!==null&&!text(branch)||originVersion!==undefined&&typeof originVersion!=='string'||
    !Array.isArray(checks)||!Array.isArray(comments)||!Array.isArray(missing)||
    missing.some(name=>!['checks','comments','reviews'].includes(name))||new Set(missing).size!==missing.length||
    !missing.length&&issue!==undefined)throw appError('invalidResponse')
  if(expectedOrigin&&originVersion&&originVersion!==expectedOrigin)throw appError('treeItemChanged')
  if(pr===null){
    if(checks.length||comments.length||missing.length)throw appError('invalidResponse')
    return {branch:branch as string|null,pr:null}
  }
  if(!branch||!isRecord(pr)||typeof pr.number!=='number'||!Number.isSafeInteger(pr.number)||pr.number<1||
    typeof pr.url!=='string'||pr.url.toLowerCase()!=='https://github.com/'+repository.toLowerCase()+'/pull/'+pr.number||
    !text(pr.title)||typeof pr.draft!=='boolean'||typeof pr.state!=='string'||!['OPEN','MERGED','CLOSED'].includes(pr.state)||
    !validTime(pr.updatedAt)||missing.includes('checks')&&checks.length||
    checks.some(c=>!isRecord(c)||!text(c.name)||!validLink(c.url)||!validTime(c.startedAt)||!validTime(c.completedAt)||
      c.status!==null&&!text(c.status)||c.conclusion!==null&&!text(c.conclusion)||!c.status&&!c.conclusion)||
    comments.some(c=>!isRecord(c)||c.kind!=='comment'&&c.kind!=='review'||missing.includes(c.kind==='review'?'reviews':'comments')||
      !validTime(c.at)||typeof c.body!=='string'||typeof c.bot!=='boolean'||!text(c.author)||!validLink(c.url)||
      c.state!==undefined&&typeof c.state!=='string'))throw appError('invalidResponse')
  const cause=isRecord(issue)?issue.code:undefined
  if(cause==='githubSignIn'||cause==='projectPullsDenied')throw appError(cause)
  return {branch:branch as string,pr:pr as PullInfo['pr'],checks,comments,missing,
    ...missing.length?{issue:failure(cause==='githubRateLimit'||cause==='invalidResponse'?cause:'pullsUnavailable')}:{}}
}

export function currentChecks(info?:PullInfo){
  return info?.stale||info?.missing?.includes('checks')?[]:info?.checks??[]
}

export function pullReader(target:Target,send:(request:Command)=>Promise<Data>,originVersion?:string){
  let state:PullInfo={}
  const listeners=new Set<()=>void>()
  function publish(next:PullInfo){
    state=next
    for(const notify of listeners)notify()
  }
  async function read(){
    if(state.loading)return
    publish({...state,loading:true})
    try{
      const data=await detailCall(send,command('github.pr',target,{inspectChecks:true}))
      publish({...checkedPull(data,originVersion),at:Date.now()})
    }catch(error){
      const cause=classify(error)
      const retain=state.pr&&['serviceDisconnected','pullsUnavailable','githubRateLimit','ETIMEDOUT','ECONNRESET'].includes(cause)
      publish({...retain?{...state,stale:true}:{},loading:false,issue:failure(cause,state.issue)})
    }
  }
  return {read,get:()=>state,subscribe:(notify:()=>void)=>{listeners.add(notify);return ()=>listeners.delete(notify)}}
}

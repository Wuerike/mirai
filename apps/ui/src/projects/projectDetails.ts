import {appError,command,isRecord,type Command,type Data} from '@mirai/contracts'
import {classify,type ActionReport} from '../tabs/tabRecovery'
import {guideProjects} from './guideFolders'
import type {Project} from './Catalog'

export interface Details {
  head:string; busy:boolean; branches:string[]; current:string; remote?:{host:string;url:string}; upstream:string; ahead?:number; behind?:number
  changes:number; fetchedAt?:number; tag:string; unavailable?:string[]
}
type Call=(request:Command)=>Promise<Data>
type Action='project.details'|'project.editor'|'project.save'
export function detailFailure(operation:Action,cause:string,previous?:ActionReport,outcome:ActionReport['outcome']='unavailable'):ActionReport{
  return {intent:'projectDetails',operation,cause,outcome,attempts:[...previous?.attempts.slice(-8)??[],{operation,result:'failed'}]}
}

export function checkedDetails(reply:Data,project:Project):Details{
  const {branches,path,current,remote,upstream,tag,unavailable=[],ahead,behind,changes,fetchedAt}=reply
  const count=(value:unknown)=>typeof value==='number'&&Number.isSafeInteger(value)&&value>=0
  if(path!==project.path)throw appError('enterTheGitCloneRoot')
  if(typeof reply.head!=='string'||(reply.head!==''&&!/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/.test(reply.head))||typeof reply.busy!=='boolean'||
    !Array.isArray(branches)||branches.some(value=>typeof value!=='string'||!value)||new Set(branches).size!==branches.length||
    !Array.isArray(unavailable)||unavailable.some(key=>!['upstream','remote','tag','changes','fetchedAt'].includes(key))||
    typeof current!=='string'||(!unavailable.includes('changes')&&!count(changes))||
    (!unavailable.includes('tag')&&typeof tag!=='string')||
    (!unavailable.includes('upstream')&&(typeof upstream!=='string'||upstream&&(!count(ahead)||!count(behind))))||
    (!unavailable.includes('fetchedAt')&&fetchedAt!==undefined&&(!count(fetchedAt)&&
      (typeof fetchedAt!=='number'||!Number.isFinite(fetchedAt)||fetchedAt<0)||Number(fetchedAt)>8640000000000000))||
    (!unavailable.includes('remote')&&remote!==undefined&&(!isRecord(remote)||typeof remote.host!=='string'||
      typeof remote.url!=='string'||!remote.url.startsWith('https://'))))throw appError('invalidResponse')
  return {...reply,remote:unavailable.includes('remote')?undefined:remote,upstream:unavailable.includes('upstream')?'':upstream,
    tag:unavailable.includes('tag')||!branches.includes(project.reference)?'':tag} as unknown as Details
}

export async function detailCall(call:Call,request:Command){
  let timer:ReturnType<typeof setTimeout>|undefined
  try{
    return await Promise.race([call(request),new Promise<never>((_,reject)=>{
      timer=setTimeout(()=>reject(Object.assign(Error(),{code:'ETIMEDOUT'})),request.action==='github.pr'?75000:request.action==='catalog.list'?15000:['handoff.confirm','handoff.check','project.fetch','project.pull','git.pull','git.push','base.check','base.preview','base.start','base.guide'].includes(request.action)?165000:45000)
    })])
  }finally{clearTimeout(timer)}
}

export async function launchProjectEditor(call:Call,project:Project,previous?:ActionReport){
  const operation='project.editor'
  try{
    const reply=await detailCall(call,command(operation,{environmentId:project.environmentId},{projectId:project.id,path:project.path}))
    if(typeof reply.path!=='string'||!reply.path)throw appError('invalidResponse')
  }catch(error){
    const cause=classify(error)
    const declined=['vsCodeWasNotFoundInTheActivity','unknownProject','invalidProject','notAGitRepository',
      'enterTheGitCloneRoot','enterTheAbsoluteClonePath','EACCES','ENOENT','ENOTDIR'].includes(cause)
    return detailFailure(operation,cause,previous,declined?'unchanged':'unknown')
  }
}

export interface BranchChange {request:Command;issue:ActionReport}
export async function changeDefaultBranch(call:Call,project:Project,reference:string,previous?:BranchChange):Promise<BranchChange|undefined>{
  const operation='project.save',target={environmentId:project.environmentId}
  const request=previous?.request??command(operation,target,{
    projectId:project.id,path:project.path,reference,previousReference:project.reference,
  })
  let issue=previous?.issue
  if(!issue||issue.outcome==='unchanged'){
    try{
      const reply=await detailCall(call,request)
      if(reply.id!==project.id)throw appError('invalidResponse')
      return
    }catch(error){issue=detailFailure(operation,classify(error),issue,'unknown')}
  }
  // A missing reply never authorizes another write. Look up the same
  // registration, not a new project later created at the same path.
  const read='catalog.list'
  const attempts=issue.attempts.slice(-8)
  try{
    const data=await detailCall(call,command(read,target))
    const saved=guideProjects(data.projects,target.environmentId).find(item=>item.id===project.id&&item.path===project.path)
    if(saved?.reference===request.payload.reference)return
    attempts.push({operation:read,result:'ok'})
    const outcome=saved&&saved.reference===request.payload.previousReference?'unchanged':'changed'
    return {request,issue:{...issue,attempts,outcome,cause:saved?issue.cause:'unknownProject'}}
  }catch{
    attempts.push({operation:read,result:'failed'})
    return {request,issue:{...issue,attempts,outcome:'unknown'}}
  }
}

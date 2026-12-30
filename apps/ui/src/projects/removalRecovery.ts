import {appError,command,type Command,type Data} from '@mirai/contracts'
import {classify,type ActionReport} from '../tabs/tabRecovery'
import {guideProjects} from './guideFolders'
import {detailCall} from './projectDetails'
import type {Project} from './Catalog'

export type Review=()=>Promise<Project[]|undefined>
const usage=(n:number)=>n>1?'projectInUseMany':'projectInUseOne'

// A later registration at the same path is a different project. Check
// only the original registration and never delete while checking it.
export async function reviewRemoval(review:Review,project:Project,previous?:ActionReport):Promise<ActionReport|undefined>{
  const read='catalog.list'
  const issue:ActionReport=previous?{...previous,attempts:previous.attempts.slice(-8)}:{
    operation:read,intent:'projectRemoval',cause:'unknown',outcome:'unavailable',attempts:[],
  }
  try{
    const projects=guideProjects(await review(),project.environmentId)
    issue.attempts.push({operation:read,result:'ok'})
    const current=projects.find(row=>row.id===project.id&&row.path===project.path)
    if(!current||issue.operation===read)return
    if(issue.outcome==='changed')return issue
    if(current.workspaces.length)return {...issue,cause:usage(current.workspaces.length),outcome:'unavailable'}
    return {...issue,outcome:'unchanged'}
  }catch(error){
    issue.attempts.push({operation:read,result:'failed'})
    if(issue.operation===read||issue.outcome==='changed')issue.cause=classify(error)
    return issue
  }
}

export async function removeRegistration(call:(request:Command)=>Promise<Data>,review:Review,project:Project,previous?:ActionReport){
  const operation='project.remove'
  const {environmentId,id:projectId,path}=project
  const issue:ActionReport={operation,intent:'projectRemoval',cause:'unknown',outcome:'unknown',
    attempts:previous?.attempts.slice(-7)??[]}
  if(previous&&previous.outcome!=='unchanged')return reviewRemoval(review,project,previous)
  if(project.workspaces.length)return {...issue,cause:usage(project.workspaces.length),outcome:'unavailable' as const}
  try{
    const result=await detailCall(call,command(operation,{environmentId},{projectId,path}))
    if(result.removed!==true)throw appError('invalidResponse')
    issue.attempts.push({operation,result:'ok'})
    issue.cause='invalidResponse'
    issue.outcome='changed'
  }catch(error){
    issue.cause=classify(error)
    issue.attempts.push({operation,result:'failed'})
    if(['projectInUseOne','projectInUseMany','operationInProgress'].includes(issue.cause))issue.outcome='unavailable'
  }
  return reviewRemoval(review,project,issue)
}

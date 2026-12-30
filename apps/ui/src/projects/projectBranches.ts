import {ApplicationError,appError,command,type Command,type Data} from '@mirai/contracts'
import {classify,type ActionReport} from '../tabs/tabRecovery'
import type {Project,Selection} from './Catalog'

type Submit='workspace.create'|'workspace.addProjects'
const branchErrors=new Set(['ENOENT','ENOTDIR','EACCES','cloneBranchesUnavailable','projectBranchUnavailable','selectAnAvailableBranchInTheClone','unknownProject',
  'enterTheAbsoluteClonePath','enterTheGitCloneRoot','notAGitRepository','invalidProject'])

export function branchRejection(operation:Submit,error:unknown,projects:Project[],selection:Selection[]){
  const cause=classify(error)
  if(!branchErrors.has(cause)||!selection.length)return
  const [name,reference]=error instanceof ApplicationError&&cause==='projectBranchUnavailable'?error.issue.args:[]
  const matches=selection.filter(entry=>entry.reference===reference&&projects.some(p=>p.id===entry.projectId&&p.name===name))
  const report:ActionReport={intent:'projectBranch',operation,cause,outcome:'unavailable',attempts:[{operation,result:'failed'}]}
  return new Map((matches.length?matches:selection).map(entry=>[entry.projectId,report]))
}

export function branchFailure(cause:string,previous?:ActionReport):ActionReport{
  const operation='project.branches'
  return {intent:'projectBranch',operation,cause,outcome:'unavailable',
    attempts:[...previous?.attempts.slice(-8)??[],{operation,result:'failed'}]}
}

export async function readProjectBranches(call:(request:Command)=>Promise<Data>,project:Project,wanted:string,
  previous?:ActionReport):Promise<{branches:string[];reference:string;issue?:ActionReport}>{
  const {id:projectId,path,environmentId}=project
  let timer:ReturnType<typeof setTimeout>|undefined
  try{
    const reply=await Promise.race([call(command('project.branches',{environmentId},{projectId,path})),
      new Promise<never>((_,reject)=>{timer=setTimeout(()=>reject(Object.assign(Error(),{code:'ETIMEDOUT'})),40000)})])
    const {branches}=reply
    if(typeof reply.path!=='string'||!Array.isArray(branches)||branches.some(item=>typeof item!=='string'||!item)||
      new Set(branches).size!==branches.length)throw appError('invalidResponse')
    if(reply.path!==path)throw appError('enterTheGitCloneRoot')
    if(!branches.length)return {branches:[],reference:'',issue:branchFailure('noBranchesAvailable',previous)}
    if(wanted&&!branches.includes(wanted))return {branches,reference:'',issue:branchFailure('projectBranchUnavailable',previous)}
    return {branches,reference:wanted}
  }catch(error){
    return {branches:[],reference:'',issue:branchFailure(classify(error),previous)}
  }finally{clearTimeout(timer)}
}

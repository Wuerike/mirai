import type {Project} from './Catalog'
import {appError,command,isRecord,type Command,type Data} from '@mirai/contracts'
import {classify,type ActionReport} from '../tabs/tabRecovery'

export function guideProjects(value:unknown,environmentId:string,expected:readonly string[]=[]):Project[]{
  if(!Array.isArray(value))throw appError('invalidResponse')
  const ids=new Set<string>(),paths=new Set<string>()
  for(const item of value){
    if(!isRecord(item)||item.environmentId!==environmentId||typeof item.id!=='string'||!item.id||ids.has(item.id)||
      typeof item.name!=='string'||typeof item.path!=='string'||!item.path||paths.has(item.path)||
      typeof item.reference!=='string'||!Array.isArray(item.workspaces)||item.workspaces.some(id=>typeof id!=='string'))
      throw appError('invalidResponse')
    ids.add(item.id)
    paths.add(item.path)
  }
  if(expected.some(path=>!paths.has(path)))throw appError('invalidResponse')
  return value
}

type Call=(request:Command)=>Promise<Data>
export type Folder={path:string;name:string;branches:string[];reference:string;issue?:ActionReport;request?:Command;initialSelection?:string}
export function folderIssue(operation:'mirai:pickFolders'|'catalog.list'|'project.branches'|'project.initialCommit'|'project.save',
  error:unknown,previous?:ActionReport):ActionReport{
  return {operation,intent:'guideProject',cause:classify(error),outcome:'unavailable',
    attempts:[...previous?.attempts.slice(-8)??[],{operation,result:'failed'}]}
}

export function selectedFolders(raw:unknown,known:Set<string>){
  if(!Array.isArray(raw)||raw.some(path=>typeof path!=='string'||!path.trim()))throw appError('invalidFolders')
  return [...new Set<string>(raw)].filter(path=>!known.has(path))
}

export async function prepareFolder(call:Call,environmentId:string,path:string,previous?:Folder):Promise<Folder>{
  try{
    const data=await call(command('project.branches',{environmentId},{path}))
    const {name,branches,defaultBranch}=data
    if(typeof data.path!=='string'||!data.path||typeof name!=='string'||!name||
      !Array.isArray(branches)||branches.some(item=>typeof item!=='string'||!item)||
      typeof defaultBranch!=='string'||defaultBranch&&!branches.includes(defaultBranch))throw appError('invalidResponse')
    const reference=previous?.reference?(branches.includes(previous.reference)?previous.reference:''):defaultBranch
    const entry:Folder={path:data.path,name,branches,reference}
    if(previous?.request&&previous.path===data.path&&previous.reference===reference)entry.request=previous.request
    if(!branches.length){
      entry.issue={...folderIssue('project.branches',undefined,previous?.issue),cause:'noBranchesAvailable'}
      if(typeof data.initialSelection==='string'&&data.initialSelection&&typeof data.current==='string'&&data.current)
        entry.initialSelection=data.initialSelection
    }
    return entry
  }catch(error){
    return {...previous,path,name:previous?.name??path.split(/[\\/]/).filter(Boolean).at(-1)??path,
      branches:[],initialSelection:undefined,reference:previous?.reference??'',issue:folderIssue('project.branches',error,previous?.issue)}
  }
}

export async function createInitialCommit(call:Call,environmentId:string,entry:Folder):Promise<Folder>{
  const {path,initialSelection}=entry
  let failure:ActionReport|undefined
  if(initialSelection){
    try{
      await call(command('project.initialCommit',{environmentId},{path,initialSelection}))
    }catch(error){
      failure=folderIssue('project.initialCommit',error,entry.issue)
    }
  }
  // Even a lost reply may have created the branch. Only a fresh read enables another write.
  const next=await prepareFolder(call,environmentId,path,entry)
  if(failure&&next.initialSelection===initialSelection)next.issue=failure
  return next
}

// A path alone is insufficient. An existing project may use a different
// reference, and a missing reply does not authorize changing that reference.
async function verify(call:Call,environmentId:string,entry:Folder,issue:ActionReport):Promise<Folder|null>{
  const operation='catalog.list'
  const attempts=issue.attempts.slice(-9)
  try{
    const projects=guideProjects((await call(command(operation,{environmentId}))).projects,environmentId)
    const match=projects.find(project=>project.path===entry.path)
    if(match?.reference===entry.reference)return null
    attempts.push({operation,result:'ok'})
    return {...entry,issue:{...issue,outcome:match?'changed':'unchanged',attempts}}
  }catch{
    attempts.push({operation,result:'failed'})
    return {...entry,issue:{...issue,outcome:'unknown',attempts}}
  }
}

export async function registerFolder(call:Call,environmentId:string,entry:Folder):Promise<Folder|null>{
  if(entry.issue?.outcome==='unknown'||entry.issue?.outcome==='changed')return verify(call,environmentId,entry,entry.issue)
  const {path,reference}=entry
  const request=entry.request??command('project.save',{environmentId},{path,reference,registerOnly:true})
  try{
    const saved=await call(request)
    if(typeof saved.id!=='string'||!saved.id)throw appError('invalidResponse')
    return null
  }catch(error){
    return verify(call,environmentId,{...entry,request},folderIssue('project.save',error,entry.issue))
  }
}

// Keep uncertain operations only in this window. A remounted form must check
// the catalog before offering another registration for the same folder.
export function createFolderRegistry(){
  const pending=new Map<string,Folder>()
  const key=(environmentId:string,path:string)=>JSON.stringify([environmentId,path])
  function entries(environmentId:string){
    return [...pending.values()].filter(entry=>entry.request?.target.environmentId===environmentId)
  }
  async function save(call:Call,environmentId:string,entry:Folder){
    const {path,reference}=entry
    const id=key(environmentId,path)
    const unresolved=pending.get(id)
    if(unresolved&&unresolved!==entry)return unresolved
    const request=entry.request??command('project.save',{environmentId},{path,reference,registerOnly:true})
    if(request.target.environmentId!==environmentId||request.payload.path!==path||request.payload.reference!==reference||
      request.payload.registerOnly!==true||request.action!=='project.save')return {...entry,request:undefined,issue:folderIssue('project.save',appError('invalidProject'))}
    const marker:Folder={...entry,request,issue:{intent:'projectFolder',operation:'project.save',
      cause:'unknown',outcome:'unknown',attempts:entry.issue?.attempts??[]}}
    pending.set(id,marker)
    const result=await registerFolder(call,environmentId,{...entry,request})
    if(pending.get(id)===marker){
      if(result?.issue?.outcome==='unknown')pending.set(id,result)
      else pending.delete(id)
    }
    return result
  }
  return {entries,save}
}

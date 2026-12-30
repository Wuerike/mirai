import {ApplicationError,appError,isInside,type Command,type Data} from '@mirai/contracts'
import {lstat} from 'node:fs/promises'
import {platform} from '../environment/native'
import type {Store} from '../storage/database'
import {areaOf,resolveInside} from './files'
import {assertWritable} from './manage'
import {ensureNoDrafts,transferVersion} from './transferVersions'

function selection({payload:{paths}}:Command){
  if(!Array.isArray(paths)||!paths.length||paths.some(path=>typeof path!=='string'||!path))
    throw appError('selectAtLeastOneItem')
  if(paths.some((path,i)=>paths.some((other,j)=>i!==j&&isInside(path,other))))throw appError('invalidPaths')
  return paths as string[]
}

export async function trashPreview(store:Store,request:Command){
  const {target}=request
  const paths=selection(request)
  assertWritable(store,target)
  const area=await areaOf(store,target)
  const identities:string[]=[]
  for(const path of paths){
    const {full}=await resolveInside(area,path)
    identities.push(await transferVersion(full))
  }
  ensureNoDrafts(store,target,paths)
  return {identities}
}

export async function trashSelection(store:Store,request:Command):Promise<Data>{
  const {target,payload:{expectedIdentities}}=request
  const paths=selection(request)
  if(!Array.isArray(expectedIdentities)||expectedIdentities.length!==paths.length)
    throw appError('treeItemChanged')
  const preview=await trashPreview(store,request)
  if(preview.identities.some((id,i)=>id!==expectedIdentities[i]))throw appError('treeItemChanged')
  const trashed:string[]=[]
  function stopped(error:ApplicationError){
    if(!trashed.length)throw error
    return {trashed,error:true,issue:error.issue}
  }
  for(const [i,path] of paths.entries()){
    let full:string
    try{
      const area=await areaOf(store,target)
      full=(await resolveInside(area,path)).full
      if(expectedIdentities[i]!==await transferVersion(full))return stopped(appError('treeItemChanged'))
      assertWritable(store,target)
      ensureNoDrafts(store,target,[path])
    }catch(error){return stopped(error instanceof ApplicationError?error:appError('treeItemChanged'))}
    try{
      const result=await platform.trash([full])
      if(result.count!==1||result.error)throw appError(result.issue?.code==='systemTrashIsUnavailableGio'?'systemTrashIsUnavailableGio':'couldNotMoveToTrash')
    }catch(error){
      // A native failure may arrive after the move. Only an intact source proves a refusal.
      if(await transferVersion(full).catch(()=>undefined)!==expectedIdentities[i])throw appError('invalidResponse')
      return stopped(error instanceof ApplicationError&&error.issue.code==='systemTrashIsUnavailableGio'?
        appError('systemTrashIsUnavailableGio'):appError('couldNotMoveToTrash'))
    }
    const absent=await lstat(full).then(()=>false,error=>error.code==='ENOENT')
    if(!absent)throw appError('invalidResponse')
    trashed.push(path)
  }
  return {trashed}
}

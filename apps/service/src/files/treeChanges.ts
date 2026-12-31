import {requireActivityFolder} from '../workspaces/folder'
import {createHash} from 'node:crypto'
import {lstat} from 'node:fs/promises'
import {checkVersions,transferFailure,transferVersion} from './transferVersions'
import {appError,command,type Command,type Data} from '@mirai/contracts'
import {isDeepStrictEqual} from 'node:util'
import type {Store} from '../storage/database'
import {activityFiles,areaOf,entryIdentity,resolveInside} from './files'
import {trashSelection} from './treeTrash'
import {manageFiles} from './manage'

const running=new WeakMap<Store,Map<string,Command>>()
const queues=new WeakMap<Store,Map<string,Promise<unknown>>>()

function destination({action,payload}:Command){
  const path=payload.path
  if(typeof path!=='string'||!path)throw appError('invalidName')
  if(action!=='files.rename')return path
  if(typeof payload.name!=='string')throw appError('invalidName')
  return path.slice(0,path.lastIndexOf('/')+1)+payload.name
}

const names=['files.create','files.mkdir','files.rename']
const transfers=['files.copy','files.duplicate','files.move','files.trash']

function receiptKey(request:Command){
  // The receipt identifies this exact copy without storing the draft text.
  if(request.action==='files.create'&&request.payload.draftCopy===true){
    const {content,...rest}=request.payload
    if(typeof content!=='string')throw appError('invalidContent')
    return {...request,payload:{...rest,contentDigest:createHash('sha256').update(content).digest('hex')}}
  }
  // External clipboard paths do not belong in the activity's saved operation log.
  if(request.action!=='files.copy')return request
  const {sources,...rest}=request.payload
  return {...request,payload:{...rest,sourceDigest:createHash('sha256').update(JSON.stringify(sources??null)).digest('hex')}}
}

async function versions(store:Store,request:Command,result:Data){
  const area=await areaOf(store,request.target)
  const identities:string[]=[]
  const paths=names.includes(request.action)?[destination(request)]:request.action==='files.duplicate'?[String(result.path)]:
    (result.paths??result.trashed) as string[]
  for(const path of paths){
    if(request.action==='files.trash'){
      const {full}=await resolveInside(area,path,'new')
      const absent=await lstat(full).then(()=>false,error=>{if(error.code!=='ENOENT')throw error;return true})
      if(!absent)throw appError('treeItemChanged')
      continue
    }
    const {full}=await resolveInside(area,path)
    if(request.action==='files.rename'&&request.payload.expectedIdentity&&await entryIdentity(full)!==request.payload.expectedIdentity)
      throw appError('treeItemChanged')
    identities.push(await transferVersion(full))
  }
  return identities
}

async function verify(store:Store,request:Command,result:Data){
  try{return isDeepStrictEqual(await versions(store,request,result),result.identities)}
  catch{return false}
}

// Verification never creates an entry. An unrelated item with the right name is insufficient.
export async function treeStatus(store:Store,query:Command){
  const {target,payload:{action,payload,operationId}}=query
  const naming=query.action==='files.nameStatus'
  const trash=query.action==='files.trashStatus'
  if(trash&&action!=='files.trash')throw appError('invalidPaths')
  if(typeof operationId!=='string'||typeof action!=='string'||!(naming?names:transfers).includes(action)
    ||!payload||typeof payload!=='object'||(payload as Data)[naming?'treeName':trash?'treeTrash':'treeTransfer']!==true)throw appError('invalidName')
  const original=command(action,target,payload as Data,operationId)
  const active=running.get(store)?.get(operationId)
  if(active){
    if(!isDeepStrictEqual(original,active))throw appError('operationKeyAlreadyUsedForADifferentRequest')
    return {status:'pending'}
  }
  const result=store.receipt(receiptKey(original))
  if(!result&&original.action==='files.create'&&original.payload.draftCopy===true){
    const {full}=await resolveInside(await areaOf(store,target),destination(original),'new')
    try{await lstat(full);return {status:'changed'}}
    catch(error){
      if((error as NodeJS.ErrnoException).code==='ENOENT')return {status:'unchanged'}
      throw transferFailure(error)
    }
  }
  if(!result)return {status:'unknown'}
  return await verify(store,original,result)?{status:'confirmed',result}:{status:'changed'}
}

async function applyChange(store:Store,request:Command){
  // Register the pending operation before awaiting access. File creation checks at the write itself.
  if(request.action!=='files.create'&&request.target.workspaceId)
    await requireActivityFolder(store,request.target.workspaceId)
  const execute=()=>request.action==='files.create'?activityFiles(store,request):manageFiles(store,request)
  const {action,payload}=request
  const naming=names.includes(action)
  const trash=action==='files.trash'&&payload.treeTrash===true
  if(payload[naming?'treeName':trash?'treeTrash':'treeTransfer']!==true)return execute()
  if(payload.content!==undefined&&!(action==='files.create'&&payload.draftCopy===true))throw appError('invalidContent')
  const key=receiptKey(request)
  const previous=store.receipt(key)
  if(previous){
    if(!await verify(store,request,previous))throw appError('treeItemChanged')
    return previous
  }
  if(naming)destination(request)
  if(action!=='files.trash'&&payload.expectedIdentities!==undefined){
    const paths=payload.paths??[payload.path]
    if(!Array.isArray(paths)||paths.some(path=>typeof path!=='string'))throw appError('invalidPath')
    await checkVersions(store,request,paths)
  }
  let result:Data
  try{result=await (action==='files.trash'?trashSelection(store,request):execute())}
  catch(error){throw transferFailure(error)}
  // A failure after the filesystem accepted the change cannot be treated as a refusal.
  try{
    const identities=await versions(store,request,result)
    if(!trash&&result.error&&action==='files.trash')result={trashed:result.trashed,error:true,issue:{code:'treeTransferStopped',args:[]}}
    return store.once(key,()=>({...result,identities}))
  }catch{throw appError('invalidResponse')}
}

// Serialize changes in the same activity so two windows cannot both claim an empty destination.
export async function treeChange(store:Store,request:Command){
  const active=running.get(store)??new Map<string,Command>()
  const queue=queues.get(store)??new Map<string,Promise<unknown>>()
  running.set(store,active)
  queues.set(store,queue)
  const {operationId,target}=request
  if(active.has(operationId))throw appError('operationInProgress')
  active.set(operationId,request)
  const key=JSON.stringify([target.workspaceId,target.worktreeId])
  const job=(queue.get(key)??Promise.resolve()).catch(()=>{}).then(()=>applyChange(store,request))
  queue.set(key,job)
  try{return await job}
  finally{
    active.delete(operationId)
    if(queue.get(key)===job)queue.delete(key)
  }
}

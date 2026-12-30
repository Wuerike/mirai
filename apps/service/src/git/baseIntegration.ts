import {conflictVersion} from './conflictVersion'
import {ensureNoDrafts} from '../files/transferVersions'
import {createHash,randomUUID} from 'node:crypto'
import {readFile,rename,rm,writeFile} from 'node:fs/promises'
import {existsSync} from 'node:fs'
import {join} from 'node:path'
import {appError,ApplicationError,type BaseOperation,type BasePreviewData,type Command} from '@mirai/contracts'
import type {Store} from '../storage/database'
import {assertWritable} from '../files/manage'
import {baseTarget,checkBase} from '../worktrees/checkBase'
import {git} from '../worktrees/resolveBase'
import {workState} from './basePreview'
import {findStash,protect,release,restore,untrackedRisk} from './baseStash'

const running=new Set<string>()
export const checkoutBusy=(path:string)=>running.has(path)
export async function exclusive<T>(path:string,fn:()=>Promise<T>){
 if(running.has(path))throw appError('baseInProgress')
 running.add(path)
 try{return await fn()}finally{running.delete(path)}
}
const directory=(path:string)=>git(path,'rev-parse','--absolute-git-dir')
const journal=async(path:string)=>join(await directory(path),'mirai-integration.json')
export async function pendingOperation(path:string):Promise<BaseOperation|null>{
 try{return JSON.parse(await readFile(await journal(path),'utf8'))}
 catch(err){if((err as NodeJS.ErrnoException).code==='ENOENT')return null;throw err}
}
async function stashAvailable(path:string,op:BaseOperation){
 if(!op.stash||!(/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/i.test(op.stash)))return false
 const entry=await findStash(path,op.id)
 if(entry?.oid!==op.stash)return false
 await git(path,'cat-file','-e',op.stash+'^{commit}')
 return true
}

export async function recoverySnapshot(path:string,op:BaseOperation){
 const available=op.stash||op.stage==='recovery'?await stashAvailable(path,op):undefined
 const state=await conflictVersion(path)
 const version=createHash('sha256').update(JSON.stringify([state,op.id,op.stage,op.branch,op.head,op.commit,
  op.integrated,op.stash,op.collisions,available])).digest('hex')
 return {...op,version,...available===undefined?{}:{stashAvailable:available}}
}

async function save(path:string,op:BaseOperation,stage:BaseOperation['stage']){
 op.stage=stage
 const file=await journal(path)
 await writeFile(file+'.tmp',JSON.stringify(op))
 await rename(file+'.tmp',file)
}
const stale=()=>appError('baseStale')
const head=(path:string)=>git(path,'rev-parse','HEAD')
const merging=(path:string)=>git(path,'rev-parse','--verify','MERGE_HEAD').catch(()=>'')
const unresolved=(path:string)=>git(path,'ls-files','-u')

export function start(path:string,reference:string,p:BasePreviewData,draft=false,recheck?:()=>void){
 return exclusive(path,async()=>{
  const dir=await directory(path)
  if(await pendingOperation(path)||['MERGE_HEAD','rebase-apply','rebase-merge','CHERRY_PICK_HEAD','REVERT_HEAD','sequencer','index.lock'].some(name=>existsSync(join(dir,name)))||await unresolved(path))throw appError('baseInProgress')
  if(draft)throw stale()
  const current=await checkBase(path,reference)
  const state=await workState(path)
  if(!current.count||current.label!==p.label||current.commit!==p.commit||current.head!==p.head||
    await git(path,'branch','--show-current')!==p.branch||state.revision!==p.revision||state.dirty!==p.dirty)throw stale()
  recheck?.()
  const op:BaseOperation={id:randomUUID(),stage:'protect',head:p.head,branch:p.branch,commit:p.commit,label:p.label}
  if(state.dirty){
   await save(path,op,'protect')
   op.stash=await protect(path,op.id)
  }
  await save(path,op,'integrate')
  return proceed(path,op,'resume')
 })
}

export function advance(path:string,id:string,action:'resume'|'finish'|'abort'|'preserve',check?:()=>Promise<void>){
 return exclusive(path,async()=>{
  const op=await pendingOperation(path)
  if(!op||op.id!==id||action==='preserve'&&op.stage!=='recovery'||
    action==='finish'&&!['merge','restoreConflict'].includes(op.stage))throw stale()
  await check?.()
  return proceed(path,op,action)
 })
}

async function proceed(path:string,op:BaseOperation,action:'resume'|'finish'|'abort'|'preserve'):Promise<BaseOperation|null>{
 if(await git(path,'branch','--show-current')!==op.branch)throw stale()
 if(action==='abort'&&op.stage!=='merge')throw stale()
 if(op.stage==='protect'){
  op.stash=(await findStash(path,op.id))?.oid
  if(!op.stash){
   await rm(await journal(path))
   throw stale()
  }
  await save(path,op,'integrate')
 }
 if(op.stage==='integrate'){
  if(await head(path)===op.head&&!await merging(path)){
   if((await workState(path)).dirty)throw stale()
   try{await git(path,'merge','--ff','--no-edit','--no-overwrite-ignore',op.commit)}
   catch(error){
    if(!await merging(path)){
     if(await head(path)===op.head&&!(await workState(path)).dirty){
      op.integrated=op.head
      await save(path,op,'restore')
      await proceed(path,op,'resume')
     }
     throw error
    }
   }
  }
  if(await merging(path)===op.commit){
   await save(path,op,'merge')
   return op
  }
 }
 if(op.stage==='merge'||op.stage==='aborting'){
  if(await merging(path)){
   if(await head(path)!==op.head||await merging(path)!==op.commit)throw stale()
   if(action==='abort'||op.stage==='aborting'){
    await save(path,op,'aborting')
    await git(path,'merge','--abort')
   }else{
    if(action==='resume')return op
    if(await unresolved(path))throw appError('baseInProgress')
    await git(path,'commit','--no-edit')
   }
  }
 }
 if(['integrate','merge','aborting'].includes(op.stage)){
  const now=await head(path)
  if(op.stage==='aborting'?now!==op.head:now!==op.commit&&await git(path,'log','-1','--format=%P')!==op.head+' '+op.commit)throw stale()
  op.integrated=now
  await save(path,op,'restore')
 }
 if(await head(path)!==op.integrated)throw stale()
 if(op.stage==='recovery'){
  if(action==='preserve'){
   if(!await stashAvailable(path,op))throw stale()
   await rm(await journal(path))
   return null
  }
  return op
 }
 if(op.stage==='applying'){
  if(!await unresolved(path)){await save(path,op,'recovery');return op}
  await save(path,op,'restoreConflict')
  return op
 }
 if(op.stage==='restore'&&op.stash){
  if(!await stashAvailable(path,op)){
   await save(path,op,'recovery')
   return op
  }
  op.collisions=await untrackedRisk(path,op.stash,true)
  if(op.collisions.length){
   await save(path,op,'recovery')
   return op
  }
  await save(path,op,'applying')
  const restored=await restore(path,op.stash).catch(()=>null)
  if(!restored){
   await save(path,op,'recovery')
   return op
  }
  if(restored==='restoreConflict'){
   await save(path,op,'restoreConflict')
   return op
  }
 }
 if(op.stage==='restoreConflict'){
  if(action!=='finish')return op
  if(await unresolved(path))throw appError('baseInProgress')
 }
 if(op.stash){
  op.collisions=await untrackedRisk(path,op.stash,false)
  if(op.collisions.length){
   await save(path,op,'recovery')
   return op
  }
 }
 await save(path,op,'release')
 if(op.stash)await release(path,op.stash,op.id)
 await rm(await journal(path))
 return null
}

type StartReceipt={signature:string;state:'running'|'changed'|'completed'|'unknown';head?:string}
const starts=new WeakMap<Store,Map<string,StartReceipt>>()

async function inspectStart(store:Store,req:Command,path:string,reference:string){
 const {operationId,preview}=req.payload
 const p=preview as BasePreviewData
 if(typeof operationId!=='string'||!operationId||!p||![p.head,p.branch,p.commit,p.label,p.revision].every(s=>typeof s==='string'&&s))throw stale()
 const key=JSON.stringify([path,req.target.workspaceId,req.target.projectId,req.target.worktreeId,operationId])
 const signature=createHash('sha256').update(JSON.stringify([reference,p.label,p.branch,p.head,p.commit,p.revision,p.dirty])).digest('hex')
 const log=starts.get(store)??new Map<string,StartReceipt>()
 starts.set(store,log)
 const prior=log.get(key)
 if(req.action==='base.pending'){
  if(prior&&prior.signature!==signature)return {status:'unknown',op:null}
  if(checkoutBusy(path)||prior?.state==='running')return {status:'running',op:null}
  const op=await pendingOperation(path)
  if(op)return {status:'pending',op}
  if(prior?.state==='completed'&&prior.head===await head(path)&&p.branch===await git(path,'branch','--show-current'))
    return {status:'completed',op:null}
  if(prior?.state==='changed')return {status:'changed',op:null}
  return {status:'unknown',op:null}
 }
 if(prior)throw stale()
 if(log.size>=256){
  const oldest=[...log].find(([,item])=>item.state!=='running')
  if(!oldest)throw appError('baseInProgress')
  log.delete(oldest[0])
 }
 const receipt:StartReceipt={signature,state:'running'}
 log.set(key,receipt)
 const check=()=>{assertWritable(store,req.target);ensureNoDrafts(store,req.target,[''])}
 try{
  check()
  const op=await start(path,reference,p,false,check)
  if(op)receipt.state='unknown'
  else{
   receipt.head=await head(path)
   receipt.state=receipt.head===p.commit||await git(path,'log','-1','--format=%P')===p.head+' '+p.commit?'completed':'unknown'
   if(receipt.state==='unknown')throw stale()
  }
  return {op}
 }catch(error){
  receipt.state=error instanceof ApplicationError&&['baseStale','treeDraftPending'].includes(error.issue.code)?'changed':'unknown'
  throw error
 }
}

export async function integrationCommand(store:Store,req:Command,check?:()=>Promise<void>){
 const {path,reference}=baseTarget(store,req.target)
 assertWritable(store,req.target)
 if((req.action==='base.start'||req.action==='base.pending')&&req.payload.operationId!==undefined)
  return inspectStart(store,req,path,reference)
 if(req.action==='base.pending'){
  const op=await pendingOperation(path)
  return {op:op&&req.payload.inspectRecovery===true?await recoverySnapshot(path,op):op}
 }
 const hasDraft=!!store.sql.prepare("SELECT 1 FROM sqlite_master WHERE name='file_drafts'").get() &&
  !!store.sql.prepare('SELECT 1 FROM file_drafts WHERE worktree_id=? AND content IS NOT NULL').get(req.target.worktreeId!)
 if(hasDraft)throw stale()
 if(req.action==='base.start')return {op:await start(path,reference,req.payload.preview as BasePreviewData)}
 const action=req.action==='base.preserve'?'preserve':req.action==='base.abort'?'abort':req.action==='base.finish'?'finish':'resume'
 return {op:await advance(path,String(req.payload.id),action,check)}
}

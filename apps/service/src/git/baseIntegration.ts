import {randomUUID} from 'node:crypto'
import {readFile,rename,rm,writeFile} from 'node:fs/promises'
import {existsSync} from 'node:fs'
import {join} from 'node:path'
import {appError,type BaseOperation,type BasePreviewData,type Command} from '@mirai/contracts'
import type {Store} from '../storage/database'
import {assertWritable} from '../files/manage'
import {baseTarget,checkBase} from '../worktrees/checkBase'
import {git} from '../worktrees/resolveBase'
import {workState} from './basePreview'
import {findStash,protect,release,restore,untrackedRisk} from './baseStash'

const running=new Set<string>()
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

export function start(path:string,reference:string,p:BasePreviewData,draft=false){
 return exclusive(path,async()=>{
  const dir=await directory(path)
  if(await pendingOperation(path)||['MERGE_HEAD','rebase-apply','rebase-merge','CHERRY_PICK_HEAD','REVERT_HEAD','sequencer','index.lock'].some(name=>existsSync(join(dir,name)))||await unresolved(path))throw appError('baseInProgress')
  if(draft)throw stale()
  const current=await checkBase(path,reference)
  const state=await workState(path)
  if(!current.count||current.label!==p.label||current.commit!==p.commit||current.head!==p.head||
    await git(path,'branch','--show-current')!==p.branch||state.revision!==p.revision||state.dirty!==p.dirty)throw stale()
  const op:BaseOperation={id:randomUUID(),stage:'protect',head:p.head,branch:p.branch,commit:p.commit,label:p.label}
  if(state.dirty){
   await save(path,op,'protect')
   op.stash=await protect(path,op.id)
  }
  await save(path,op,'integrate')
  return proceed(path,op,'resume')
 })
}

export function advance(path:string,id:string,action:'resume'|'finish'|'abort'|'preserve'){
 return exclusive(path,async()=>{
  const op=await pendingOperation(path)
  if(!op||op.id!==id)throw stale()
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

export async function integrationCommand(store:Store,req:Command){
 const {path,reference}=baseTarget(store,req.target)
 assertWritable(store,req.target)
 if(req.action==='base.pending')return {op:await pendingOperation(path)}
 const hasDraft=!!store.sql.prepare("SELECT 1 FROM sqlite_master WHERE name='file_drafts'").get() &&
  !!store.sql.prepare('SELECT 1 FROM file_drafts WHERE worktree_id=? AND content IS NOT NULL').get(req.target.worktreeId!)
 if(hasDraft)throw stale()
 if(req.action==='base.start')return {op:await start(path,reference,req.payload.preview as BasePreviewData)}
 const action=req.action==='base.preserve'?'preserve':req.action==='base.abort'?'abort':req.action==='base.finish'?'finish':'resume'
 return {op:await advance(path,String(req.payload.id),action)}
}

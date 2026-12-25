import {lstat} from 'node:fs/promises'
import {resolveInside} from '../files/files'
import {git} from './actions'
import {git as ref} from '../worktrees/resolveBase'

const queues=new Map<string,Promise<unknown>>()
async function withStack<T>(path:string,action:()=>Promise<T>){
 const key=await ref(path,'rev-parse','--path-format=absolute','--git-common-dir')
 const current=(queues.get(key)??Promise.resolve()).catch(()=>{}).then(action)
 queues.set(key,current)
 try{return await current}
 finally{if(queues.get(key)===current)queues.delete(key)}
}

export async function findStash(path:string,id:string){
 const entries=await git(path,['stash','list','--format=%H %gs'])
 const index=entries.split('\n').findIndex(line=>line.endsWith(': mirai-base-'+id))
 if(index>=0)return {index,oid:entries.split('\n')[index].split(' ')[0]}
}

export function protect(path:string,id:string){
 return withStack(path,async()=>{
  await ref(path,'stash','push','--include-untracked','-m','mirai-base-'+id)
  const entry=await findStash(path,id)
  if(!entry)throw Error('Missing stash: '+id)
  return entry.oid
 })
}

export function release(path:string,oid:string,id:string){
 return withStack(path,async()=>{
  const entry=await findStash(path,id)
  if(!entry || entry.oid!==oid)return
  const selector='stash@{'+entry.index+'}'
  if(await ref(path,'rev-parse',selector)===oid)await git(path,['stash','drop',selector])
 })
}

export async function restore(path:string,oid:string){
 try {
  await git(path,['stash','apply','--index',oid])
  return 'restored' as const
 } catch(error){
  if(await git(path,['ls-files','-u']))return 'restoreConflict' as const
  // A staged patch may fail before Git even attempts its three-way merge.
  if(!await git(path,['status','--porcelain'])){
   try{
    await git(path,['stash','apply',oid])
    return 'restoreConflict' as const
   }catch{
    if(await git(path,['ls-files','-u']))return 'restoreConflict' as const
   }
  }
  throw Error('Stash '+oid+' · '+String(error))
 }
}

// Git may report text conflicts even when it also failed to restore an untracked file.
// Verify every third-parent blob before allowing the stash to be dropped.
export async function untrackedRisk(path:string,oid:string,before:boolean){
 const entries=await git(path,['ls-tree','-rz',oid+'^3'])
 const risk:string[]=[]
 for(const entry of entries.split('\0').filter(Boolean)){
  const tab=entry.indexOf('\t')
  const file=entry.slice(tab+1)
  const [mode,,hash]=entry.slice(0,tab).split(' ')
  try{
   const {full}=await resolveInside({base:path,project:true},file,'new')
   const info=await lstat(full)
   if(before||!info.isFile()||mode==='120000'||await ref(path,'hash-object','--',file)!==hash)risk.push(file)
  }catch(err){
   if(!before||(err as NodeJS.ErrnoException).code!=='ENOENT')risk.push(file)
  }
 }
 return risk
}

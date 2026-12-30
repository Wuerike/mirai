import {appError,type Command,type ConflictFile} from '@mirai/contracts'
import {ensureNoDrafts} from '../files/transferVersions'
import {conflictVersion} from './conflictVersion'
import {createHash,randomUUID} from 'node:crypto'
import {lstat,readFile,writeFile,rename,rm} from 'node:fs/promises'
import {runBinaryTool} from '../environment/process'
import {nativeTools} from '../environment/native'
import {resolveInside,readyCheckout} from '../files/files'
import {assertWritable} from '../files/manage'
import type {Store} from '../storage/database'
import {git} from './actions'
import {exclusive,pendingOperation} from './baseIntegration'

async function validate(path:string,id:string){
 const op=await pendingOperation(path)
 if(!op||op.id!==id||!['merge','restoreConflict'].includes(op.stage))throw appError('baseStale')
 if((await git(path,['rev-parse','HEAD'])).trim()!==(op.integrated??op.head))throw appError('baseStale')
 return op
}

export async function readConflict(path:string,id:string,file:string):Promise<ConflictFile>{
 await validate(path,id)
 const {full}=await resolveInside({base:path,project:true},file,'new')
 const stat=await lstat(full).catch((err:NodeJS.ErrnoException)=>{if(err.code!=='ENOENT')throw err})
 if(stat&&!stat.isFile())throw appError('selectARegularFile')
 const index=await git(path,['ls-files','-u','-z','--',file])
 const objects:Record<number,Buffer>={}
 for(const entry of index.split('\0').filter(Boolean)){
  const match=/^100[67]44 ([0-9a-f]+) ([123])\t([\s\S]+)$/.exec(entry)??/^100755 ([0-9a-f]+) ([123])\t([\s\S]+)$/.exec(entry)
  if(!match||match[3]!==file)throw appError('invalidFile')
  objects[Number(match[2])]=(await runBinaryTool(nativeTools().git,['cat-file','blob',match[1]],{cwd:path,maxBuffer:64*1024*1024})).stdout
 }
 if(!objects[2]&&!objects[3])throw appError('baseStale')
 if(stat)objects[0]=await readFile(full)
 const revision=createHash('sha256').update(id).update(index).update(stat?'file':'absent').update(objects[0]??'').digest('hex')
 const binary=Object.values(objects).some(b=>b.includes(0)||!b.equals(Buffer.from(b.toString())))
 const text=(stage:number)=>objects[stage]?(binary?'':objects[stage].toString()):null
 return {file,revision,binary,ancestor:text(1),mine:text(2),incoming:text(3),result:text(0)}
}

export function resolveFile(path:string,id:string,file:string,revision:string,choice:string,result?:unknown,check?:()=>Promise<void>){
 return exclusive(path,async()=>{
  await check?.()
  const data=await readConflict(path,id,file)
  if(data.revision!==revision)throw appError('baseStale')
  if(choice==='text'&&!data.binary&&typeof result==='string'){
   const {full}=await resolveInside({base:path,project:true},file,'new')
   const temporary=full+'.mirai-'+randomUUID()
   const mode=(await lstat(full).catch(error=>{if(error.code!=='ENOENT')throw error}))?.mode
   try{
    await writeFile(temporary,result,{flag:'wx',mode})
    if((await readConflict(path,id,file)).revision!==revision)throw appError('baseStale')
    await rename(temporary,full)
   }finally{await rm(temporary,{force:true})}
  }else if(choice==='mine'||choice==='incoming'){
   if(data[choice]===null){
    await git(path,['rm','-f','--',file])
    return
   }
   await git(path,['checkout',choice==='mine'?'--ours':'--theirs','--',file])
  }else throw appError('invalidFile')
  await git(path,['add','--',file])
 })
}

export async function conflictCommand(store:Store,req:Command,check?:()=>Promise<void>){
 assertWritable(store,req.target)
 const {path}=readyCheckout(store,req.target)
 const {id,file,revision,choice,result}=req.payload
 const op=await validate(path,String(id))
 if(req.action==='base.resolve')await resolveFile(path,op.id,String(file),String(revision),String(choice),result,async()=>{
  await check?.()
  ensureNoDrafts(store,req.target,[String(file)])
 })
 const files=(await git(path,['diff','--name-only','--diff-filter=U','-z'])).split('\0').filter(Boolean)
 const selected=req.action==='base.read'&&files.includes(String(file))?String(file):files[0]
 return {op,files,version:await conflictVersion(path),data:selected?await readConflict(path,op.id,selected):null}
}

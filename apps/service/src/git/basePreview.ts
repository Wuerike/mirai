import {createHash} from 'node:crypto'
import {lstat,readFile,readlink} from 'node:fs/promises'
import {join} from 'node:path'
import {appError,type BasePreviewData} from '@mirai/contracts'
import {checkBase} from '../worktrees/checkBase'
import {git} from './actions'
import {git as ref} from '../worktrees/resolveBase'
import {runTool} from '../environment/process'
import {nativeTools} from '../environment/native'

export async function forecast(path:string,head:string,commit:string){
 try{
  await runTool(nativeTools().git,['merge-tree','--write-tree','--name-only','-z',head,commit],{cwd:path,timeout:30000})
  return []
 }catch(error){
  const result=error as {code:number;stdout:string}
  if(result.code!==1 || !result.stdout)return null
  const files=result.stdout.split('\0\0')[0].split('\0').slice(1).filter(Boolean)
  return files.length?files:null
 }
}

export async function workState(path:string){
 const status=await git(path,['status','--porcelain','-z','-uall','--no-renames'])
 const hash=createHash('sha256').update(JSON.stringify([status,await git(path,['ls-files','-s','-z']),await git(path,['remote','-v'])]))
 for(const entry of status.split('\0').filter(Boolean)){
  const file=join(path,entry.slice(3))
  const stat=await lstat(file).catch(error=>{if(error.code==='ENOENT'&&entry.slice(0,2).includes('D'))return null;throw appError('baseStale')})
  hash.update(JSON.stringify([stat?.mode,stat?.size]))
  if(stat?.isFile())hash.update(await readFile(file))
  if(stat?.isSymbolicLink())hash.update(await readlink(file,{encoding:'buffer'}))
 }
 return {dirty:!!status,revision:hash.digest('hex')}
}

export async function preview(path:string,reference:string):Promise<BasePreviewData>{
 const {label,commit,head}=await checkBase(path,reference)
 if(!commit||!head)throw appError('refUnavailable',reference)
 const [branch,files,commits,conflicts,state]=await Promise.all([
  ref(path,'branch','--show-current'),
  git(path,['diff','--name-only','-z',head+'...'+commit]),
  git(path,['log','--format=%h %s',head+'..'+commit]),
  forecast(path,head,commit),workState(path)])
 if(!branch)throw appError('detachedHeadNoBranchToPush')
 return {label,commit,head,branch,files:files.split('\0').filter(Boolean),commits:commits.split('\n').filter(Boolean),conflicts,...state}
}

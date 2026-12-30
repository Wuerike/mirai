import { appError,ApplicationError } from "@mirai/contracts"
import { nativeTools } from '../environment/native'
import { runTool, runBinaryTool } from '../environment/process'
import { lstat, readFile, readlink, realpath } from 'node:fs/promises'
import { dirname, join, win32 } from 'node:path'
import type { FileDiffVersions, Target } from '@mirai/contracts'
import type { Store } from '../storage/database'
import { checkoutStatus } from '../git/actions'
import { readyCheckout } from '../files/files'

export async function checkoutDiff(store:Store, target:Target, file?:unknown, side?:unknown,inspect=false) {
  const {path,commit} = readyCheckout(store,target)
  const run = (args:string[]) => runTool(nativeTools().git,['--no-optional-locks','--literal-pathspecs',...args],{cwd:path,timeout:30000,maxBuffer:16*1024*1024})
  const diff = ['diff','--find-renames','--no-ext-diff','--no-textconv','--no-color']
  if(file!==undefined){
    try{return {path,file,...await fileDiff(path,run,diff,file,side===true)}}
    catch(error){
      if(error instanceof ApplicationError&&error.issue.code==='invalidFile')throw error
      throw appError('gitDiffFailed')
    }
  }
  const missing=new Set<string>()
  async function section(label:string,args:string[]){
    try{return (await run(args)).stdout}
    catch{missing.add(label);return ''}
  }
  const [committed,staged,unstaged,untracked]=await Promise.all([
    section('committed',[...diff,commit,'HEAD','--']),section('staged',[...diff,'--cached','HEAD','--']),
    section('working',[...diff,'--']),section('working',['ls-files','--others','--exclude-standard','-z']),
  ])
  const patches=[unstaged]
  let bytes=Buffer.byteLength(unstaged)
  for(const name of untracked.split('\0').filter(Boolean)){
    try{
      const stat=await lstat(join(path,name))
      if(!stat.isFile()&&!stat.isSymbolicLink())continue
      const patch=await addedPatch(run,diff,name)
      bytes+=Buffer.byteLength(patch)
      if(bytes>16*1024*1024){missing.add('working');break}
      patches.push(patch)
    }catch{missing.add('working')}
  }
  const working=patches.join('')
  if(missing.size&&(!inspect||!committed&&!staged&&!working))throw appError('gitDiffFailed')
  return {path,committed,staged,working,...missing.size?{missing:[...missing]}:{}}
}

type Run = (args:string[])=>Promise<{stdout:string}>
async function addedPatch(run:Run,diff:string[],file:string) {
  try { return (await run([...diff,'--no-index','--','/dev/null',file])).stdout }
  catch(error) {
    // With --no-index Git returns 1 for an ordinary difference.
    const result=error as {code?:unknown;stdout?:unknown}
    if (result.code!==1 || typeof result.stdout!=='string') throw error
    return result.stdout
  }
}

const versionLimit = 50 * 1024 * 1024

async function blob(root:string,run:Run,spec:string):Promise<Buffer|null|undefined> {
  // Resolve the path first. An absent entry is an expected result, while an unreadable object is an error.
  const oid=await run(['rev-parse','--verify','--quiet','--end-of-options',spec]).then(result=>result.stdout.trim(),
    error=>{if(error.code===1)return null;throw error})
  if (!oid) return null
  if ((await run(['cat-file','-t',oid])).stdout.trim() !== 'blob' || Number((await run(['cat-file','-s',oid])).stdout)>versionLimit) return undefined
  return (await runBinaryTool(nativeTools().git,['cat-file','blob',oid],{cwd:root,maxBuffer:versionLimit,timeout:30000})).stdout
}

async function workingVersion(root:string,file:string):Promise<Buffer|null|undefined> {
  const base=await realpath(root), full=join(base,file)
  const parent=await realpath(dirname(full)).catch(error=>{if(error.code==='ENOENT')return null;throw error})
  if (!parent) return null
  if (parent!==dirname(full)) throw appError('invalidFile')
  const stat=await lstat(full).catch(error=>{if(error.code==='ENOENT')return null;throw error})
  if (!stat) return null
  if (stat.isSymbolicLink()) return readlink(full,{encoding:'buffer'})
  if (!stat.isFile() || stat.size>versionLimit) return undefined
  return readFile(full)
}

function versions(before:Buffer|null|undefined,after:Buffer|null|undefined,patch:string):FileDiffVersions {
  if (/^Binary files .* differ$/m.test(patch) || before?.subarray(0,8000).includes(0) || after?.subarray(0,8000).includes(0)) return {kind:'binary'}
  if (before===undefined || after===undefined) return {kind:'unavailable'}
  return {kind:'text',original:before?.toString('utf8') ?? null,modified:after?.toString('utf8') ?? null}
}

async function fileDiff(root:string,run:Run,diff:string[],file:unknown,staged:boolean) {
  if (typeof file!=='string' || win32.isAbsolute(file) || file.includes('\0') || (process.platform==='win32' && file.includes('\\')) ||
    file.split('/').some(part=>!part || part==='.' || part==='..' || part.toLowerCase()==='.git')) throw appError('invalidFile')
  const status=await checkoutStatus(root)
  // A conflict has index stages 1–3 and no single index side to present as complete text.
  if (status.conflicts.some(c=>c.path===file))
    return {diff:(await run([...diff,...(staged?['--cached']:[]),'--',file])).stdout,versions:{kind:'unavailable'} as FileDiffVersions}
  const change=(staged?status.staged:status.changes).find(c=>c.path===file)
  const from=change?.from
  const paths=from ? [from,file] : [file]
  async function optional(read:Promise<Buffer|null|undefined>){
    try{return await read}
    catch(error){
      if(error instanceof ApplicationError&&error.issue.code==='invalidFile')throw error
      return undefined
    }
  }
  const before=change?.letter==='A' || change?.letter==='U' ? null : await optional(blob(root,run,(staged?'HEAD:':':')+(from??file)))
  const after=await optional(staged ? blob(root,run,':'+file) : workingVersion(root,file))
  let patch:string
  if (staged) patch=(await run([...diff,'--cached','--',...paths])).stdout
  else {
    const tracked=(await run(['ls-files','-z','--',file])).stdout.length>0
    if (tracked) patch=(await run([...diff,'--',...paths])).stdout
    else if (from) patch=`diff --git a/${from} b/${file}\nsimilarity index 100%\nrename from ${from}\nrename to ${file}\n`
    else if (after===null) patch=''
    else patch=await addedPatch(run,diff,file)
  }
  if(!patch&&change&&(before===undefined||after===undefined))throw appError('gitDiffFailed')
  return {diff:patch,versions:versions(before,after,patch),...(from?{previousPath:from}:{})}
}

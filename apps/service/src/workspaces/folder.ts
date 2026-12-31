import { appError } from "@mirai/contracts"
import { randomUUID } from 'node:crypto'
import { access, constants, lstat, opendir, realpath, stat } from 'node:fs/promises'
import { closeSync, fstatSync, lstatSync, mkdirSync, openSync, readFileSync, realpath as resolveLinks, unlinkSync, writeFileSync } from 'node:fs'
import { promisify } from 'node:util'
import type { BigIntStats } from 'node:fs'
import type { Store } from '../storage/database'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'

export function workspaceRoot() {
  return process.env.MIRAI_WORKSPACE_ROOT ? resolve(process.env.MIRAI_WORKSPACE_ROOT) : join(homedir(),'mirai','workspaces')
}

export function folderIdentity(stat:BigIntStats){
  return [stat.dev,stat.ino,stat.birthtimeNs].join('/')
}

// Match realpathSync at registration. On Windows the native promise API also
// expands short names and changes case, even when no link redirects the path.
const activityRealpath=process.platform==='win32'?promisify(resolveLinks):realpath

// Inspect only the registered root. Never adopt a legacy folder or run a write probe here.
export async function checkActivityFolder(store:Store,id:string){
  const path=store.sql.prepare('SELECT path FROM workspaces WHERE id=? AND ready=1').get(id)?.path
  if(typeof path!=='string')throw appError('activityUnavailable')
  const identity=store.sql.prepare("SELECT 1 FROM sqlite_schema WHERE name='workspace_ownership'").get()
    ?store.sql.prepare('SELECT identity FROM workspace_ownership WHERE workspace=?').get(id)?.identity:undefined
  try{
    const info=await lstat(path,{bigint:true})
    if(!info.isDirectory() || identity!==undefined && identity!==folderIdentity(info) || await activityRealpath(path)!==resolve(path))
      return {path,status:'changed'}
    await access(path,constants.R_OK|constants.X_OK)
    // access() alone does not check Windows directory ACLs.
    const directory=await opendir(path)
    await directory.close()
    return {path,status:'available'}
  }catch(error){
    const code=(error as NodeJS.ErrnoException).code
    return {path,status:code==='ENOENT'||code==='ENOTDIR'?'missing':
      code==='EACCES'||code==='EPERM'?'denied':code==='ELOOP'?'changed':'unknown'}
  }
}

export async function requireActivityFolder(store:Store,id:string){
  const {path,status}=await checkActivityFolder(store,id)
  if(status!=='available')throw appError('activityFolderUnavailable')
  return path
}

export async function usableWorkingDirectory(path:string){
  try{
    if(!(await stat(path)).isDirectory())return false
    await access(path,constants.R_OK|constants.X_OK)
    return true
  }catch(error){
    if(['ENOENT','ENOTDIR','EACCES','EPERM','ELOOP'].includes((error as NodeJS.ErrnoException).code??''))return false
    throw error
  }
}

export function activityFolder(root: string, title: string, reserve = false, claimed?: (path: string) => boolean) {
  const slug = title.normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'') || 'workspace'
  if (reserve) mkdirSync(root,{recursive:true,mode:0o700})
  for (let n=1; ; n++) {
    const suffix = n===1 ? '' : '-'+n
    const path = join(root,slug.slice(0,64-suffix.length).replace(/-$/,'')+suffix)
    if (claimed?.(path)) continue
    if (!reserve) {
      if (!lstatSync(path,{throwIfNoEntry:false})) return path
      continue
    }
    try { mkdirSync(path,{mode:0o700}); return path }
    catch (error) { if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error }
  }
}

type Probe={file:string;token:string;dev:number;ino:number}
const pending=new Map<string,Probe>()

function cleanProbe(directory:string,probe:Probe,retry=false){
  try{
    const current=lstatSync(probe.file,{throwIfNoEntry:false})
    if(current){
      if(!current.isFile()||current.dev!==probe.dev||current.ino!==probe.ino||
        retry&&(current.size!==probe.token.length||readFileSync(probe.file,'utf8')!==probe.token)){
        throw appError('contentsDifferFromTheWrittenData')
      }
      unlinkSync(probe.file)
    }
    pending.delete(directory)
  }catch(error){
    // Do not create another probe until this one is gone. A later check
    // must match both identity and contents before removing anything.
    pending.set(directory,probe)
    throw Object.assign(appError('removeProbeFailed',directory,String(error)),{cause:error})
  }
}

export function verifyDirectoryWrite(directory:string) {
  const previous=pending.get(directory)
  if(previous)cleanProbe(directory,previous,true)
  const file=join(directory,'.mirai-write-'+randomUUID())
  const token=randomUUID()
  let probe:Probe|undefined
  let failure:Error|undefined
  let stage:'createProbeFailed'|'writeProbeFailed'|'rereadProbeFailed'='createProbeFailed'
  try {
    const fd=openSync(file,'wx',0o600)
    try {
      const {dev,ino}=fstatSync(fd)
      probe={file,token,dev,ino}
      stage='writeProbeFailed'
      writeFileSync(fd,token)
    } finally { closeSync(fd) }
    stage='rereadProbeFailed'
    if(readFileSync(file,'utf8')!==token) throw appError('contentsDifferFromTheWrittenData')
  } catch(error) {
    failure=Object.assign(appError(stage,directory,String(error)),{cause:error})
  } finally {
    if(probe){
      try{cleanProbe(directory,probe)}
      catch(error){failure=error as Error}
    }
  }
  if(failure) throw failure
}

export function prepareWorkspaceRoot(path=workspaceRoot()) {
  mkdirSync(path,{recursive:true,mode:0o700})
  verifyDirectoryWrite(path)
  return path
}

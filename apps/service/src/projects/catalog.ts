import { ApplicationError, appError, changedCount, parseStatus } from "@mirai/contracts"
import { createHash, randomUUID } from 'node:crypto'
import { realpath, stat } from 'node:fs/promises'
import { basename,isAbsolute,join } from 'node:path'
import { nativeTools } from '../environment/native'
import { runTool } from '../environment/process'
import type { Command } from '@mirai/contracts'
import type { Store } from '../storage/database'
import { textField } from '../sessions/chats'

const initialized=new WeakSet<Store>()
export function initCatalog(store: Store) {
  if(initialized.has(store))return
  store.sql.exec(`CREATE TABLE IF NOT EXISTS projects (
    id TEXT PRIMARY KEY, name TEXT NOT NULL, path TEXT NOT NULL UNIQUE, reference TEXT NOT NULL
  )`)
  const rename=store.sql.prepare('UPDATE projects SET name=? WHERE id=?')
  for(const row of store.sql.prepare('SELECT id,path,name FROM projects').all()){
    const name=basename(String(row.path))
    if(name && name!==row.name)rename.run(name,row.id)
  }
  initialized.add(store)
}

const hasInclusions=(store:Store)=>!!store.sql.prepare("SELECT 1 FROM sqlite_master WHERE name='inclusions'").get()

export function catalog(store: Store) {
  initCatalog(store)
  const usage=hasInclusions(store) ? '(SELECT json_group_array(DISTINCT workspace_id) FROM inclusions WHERE project_id=projects.id)' : "'[]'"
  return {projects:store.sql.prepare(`SELECT *, ? AS environmentId, ${usage} AS workspaces FROM projects ORDER BY name,id`).all(store.environmentId)
    .map(row=>({...row,workspaces:JSON.parse(String(row.workspaces))}))}
}

export async function readGit(path:string,...args:string[]) {
  const {stdout}=await runTool(nativeTools().git,['--no-optional-locks','-C',path,...args],{
    timeout:30_000,maxBuffer:16*1024*1024,
  })
  return stdout.trimEnd()
}

export async function cloneRoot(raw:unknown) {
  const requested=textField(raw,'Caminho')
  if(!isAbsolute(requested))throw appError('enterTheAbsoluteClonePath')
  const path=await realpath(requested)
  const result=await readGit(path,'rev-parse','--show-toplevel','--absolute-git-dir')
    .catch(()=>{throw appError('notAGitRepository')})
  const [top,gitDir]=result.split(/\r?\n/)
  if(await realpath(top)!==path)throw appError('enterTheGitCloneRoot')
  return {path,gitDir}
}

async function branchesAt(path:string) {
  const output=await readGit(path,'for-each-ref','--format=%(refname)%00%(symref)%00%(HEAD)%00%(symref:short)','refs/heads','refs/remotes')
  const refs=output.split(/\r?\n/).filter(Boolean).map(line=>line.split('\0'))
  const names=refs.filter(([,symref])=>!symref).map(([ref])=>ref)
  const short=(ref:string)=>ref.replace(/^refs\/(heads|remotes)\//,'')
  const unique=new Set<string>(),ambiguous=new Set<string>()
  for(const name of names){if(unique.has(short(name)))ambiguous.add(short(name));unique.add(short(name))}
  const branches=names.map(name=>ambiguous.has(short(name))?name:short(name)).sort()
  const remote=refs.find(([ref])=>ref==='refs/remotes/origin/HEAD')?.[3] ?? ''
  // An unborn branch has no ref yet. Detached HEAD returns an empty string.
  const head=refs.find(([, ,current])=>current==='*')?.[0].slice('refs/heads/'.length) ?? await readGit(path,'branch','--show-current')
  const preferred=[remote,head].find(branch=>branches.includes(branch)) ?? ''
  return {path,name:basename(path),branches,defaultBranch:preferred,current:head}
}

async function directoryIdentity(path:string){
  const {dev,ino,birthtimeNs}=await stat(path,{bigint:true})
  return [dev,ino,birthtimeNs].join(':')
}

export async function cloneBranches(raw:unknown) {
  try{
    const {path,gitDir}=await cloneRoot(raw)
    const result=await branchesAt(path)
    if(result.branches.length||!result.current)return result
    // An orphan branch in an existing repository is not an empty clone.
    if(await readGit(path,'for-each-ref','--count=1','--format=%(refname)'))return result
    const identities=await Promise.all([directoryIdentity(path),directoryIdentity(gitDir)])
    const initialSelection=createHash('sha256').update(JSON.stringify([path,gitDir,result.current,...identities])).digest('hex')
    return {...result,initialSelection}
  }catch(error){throw cloneFailure(error)}
}

function cloneFailure(error:unknown){
  if(error instanceof ApplicationError)return error
  const code=(error as NodeJS.ErrnoException)?.code
  if(code==='ENOENT'||code==='ENOTDIR')return appError('cloneDirectoryUnavailable')
  if(code==='EACCES'||code==='EPERM')return appError('cloneAccessDenied')
  return appError('cloneBranchesUnavailable')
}

function checkRegistration(store:Store,request:Command){
  const {projectId,path}=request.payload
  if(projectId===undefined)return
  initCatalog(store)
  const id=textField(projectId,'Projeto')
  const row=store.sql.prepare('SELECT path,reference FROM projects WHERE id=?').get(id)
  if(!row||row.path!==path)throw appError('unknownProject')
  return row
}

export async function projectRoot(store:Store,request:Command){
  const registered=checkRegistration(store,request)
  const root=await cloneRoot(request.payload.path).catch(error=>{throw cloneFailure(error)})
  if(registered&&root.path!==registered.path)throw appError('enterTheGitCloneRoot')
  checkRegistration(store,request)
  return root
}

export async function projectBranches(store:Store,request:Command){
  const registered=checkRegistration(store,request)
  const result=await cloneBranches(request.payload.path)
  if(registered&&result.path!==registered.path)throw appError('enterTheGitCloneRoot')
  checkRegistration(store,request)
  return result
}

export function webUrl(remote:string) {
  const match=remote.match(/^(?:[\w.-]+@|ssh:\/\/[\w.-]+@|https?:\/\/(?:[^@/]+@)?)([^:/]+)(?::\d+)?[:/](.+?)(?:\.git)?\/?$/)
  return match ? {host:match[1],url:`https://${match[1]}/${match[2]}`} : undefined
}

async function detailsAt({path,gitDir}:{path:string;gitDir:string},reference:unknown) {
  const [base,remote,status,fetchedAt]=await Promise.all([
    branchesAt(path),
    readGit(path,'remote','get-url','origin').then(webUrl).catch(()=>
      readGit(path,'remote').then(names=>names.split('\n').includes('origin')?null:undefined,()=>null)),
    readGit(path,'status','--porcelain=v2','--branch','--ahead-behind','-z').catch(()=>null),
    stat(join(gitDir,'FETCH_HEAD')).then(file=>file.isFile()?file.mtimeMs:null,
      error=>error.code==='ENOENT'?undefined:null),
  ])
  const unavailable:string[]=[]
  if(remote===null)unavailable.push('remote')
  if(fetchedAt===null)unavailable.push('fetchedAt')
  const ref=typeof reference==='string' ? reference : 'HEAD'
  let tag=''
  if(ref==='HEAD'||base.branches.includes(ref)){
    try{tag=await readGit(path,'describe','--tags','--abbrev=0',ref,'--')}
    catch{
      const tags=await readGit(path,'tag','--merged',ref).catch(()=>null)
      if(tags!==''&&base.branches.length)unavailable.push('tag')
    }
  }
  const summary=status?parseStatus(status):undefined
  if(!summary)unavailable.push('changes','upstream')
  // Git omits the counts when a configured upstream no longer exists.
  else if(summary.upstream&&!status?.includes('# branch.ab '))unavailable.push('upstream')
  const upstream=status?.includes('# branch.ab ') ? summary?.upstream ?? '' : ''
  const head=status?.match(/(?:^|\0)# branch\.oid ([a-f0-9]+)\0/)?.[1]??''
  return {...base,head,remote:remote??undefined,upstream,ahead:upstream?summary?.ahead:undefined,behind:upstream?summary?.behind:undefined,
    changes:summary?changedCount(summary):undefined,fetchedAt:fetchedAt??undefined,tag,...unavailable.length?{unavailable}:{}}
}

export async function projectDetails(store:Store,request:Command){
  const root=await projectRoot(store,request)
  // Never combine a completed receipt with facts read while Git was running.
  const status=()=>syncStatus(store,root.path,request.payload.projectId,request.payload.syncOperationId)
  const before=status()
  const details=await detailsAt(root,request.payload.reference).catch(error=>{throw cloneFailure(error)})
  checkRegistration(store,request)
  return {...details,...before.busy?before:status()}
}

type SyncReceipt={path:string;projectId:unknown;action:string;revision:string;state:'running'|'failed'|'completed'}
const receipts=new WeakMap<Store,Map<string,SyncReceipt>>()

function syncStatus(store:Store,path:string,projectId:unknown,id:unknown){
  const log=receipts.get(store)
  const busy=!!log&&[...log.values()].some(item=>item.path===path&&item.state==='running')
  if(typeof id!=='string')return {busy}
  const found=log?.get(id)
  return {busy,syncState:found&&found.path===path&&found.projectId===projectId?found.state:'unknown'}
}

export async function syncProject(store:Store,request:Command){
  const root=await projectRoot(store,request)
  const {path}=root
  const {projectId,reference,expectedHead,expectedCurrent,expectedUpstream}=request.payload
  const {operationId,action}=request
  const log=receipts.get(store)??new Map<string,SyncReceipt>()
  receipts.set(store,log)
  const previous=log.get(operationId)
  const revision=JSON.stringify([reference,expectedHead,expectedCurrent,expectedUpstream])
  if(previous&&(previous.path!==path||previous.projectId!==projectId||previous.action!==action||
    previous.revision!==revision))throw appError('invalidProject')
  if(syncStatus(store,path,projectId,operationId).busy)throw appError('operationInProgress')
  const pulling=action==='project.pull'
  const args=pulling?['pull','--ff-only']:['fetch','--all','--prune','--tags']
  if(!previous){
    const receipt:SyncReceipt={path,projectId,action,revision,state:'running'}
    log.set(operationId,receipt)
    try{
      if(projectId!==undefined){
        const status=await readGit(path,'status','--porcelain=v2','--branch','--ahead-behind','-z').catch(()=>{throw appError('cloneBranchesUnavailable')})
        const head=status.match(/(?:^|\0)# branch\.oid ([a-f0-9]+)\0/)?.[1]??''
        const {branch,upstream}=parseStatus(status)
        const tracked=status.includes('# branch.ab ')?upstream??'':''
        if(head!==expectedHead||(branch??'')!==expectedCurrent||tracked!==expectedUpstream||
          (pulling&&(!tracked||!head||!branch)))throw appError('invalidProject')
        checkRegistration(store,request)
      }
      await runTool(nativeTools().git,['-C',path,...args],{timeout:120_000,
        env:{GIT_SSH_COMMAND:'ssh -o BatchMode=yes',...process.env,GIT_TERMINAL_PROMPT:'0'}})
      receipt.state='completed'
    }catch(error){
      receipt.state='failed'
      if(error instanceof ApplicationError)throw error
      throw appError('remoteGitFailed',args[0],'')
    }finally{
      // Limit history without evicting any operation still in flight.
      if(log.size>128)for(const [key,item] of log){
        if(item.state!=='running')log.delete(key)
        if(log.size<=128)break
      }
    }
  }else if(previous.state==='failed')throw appError('remoteGitFailed',args[0],'')
  const details=await detailsAt(root,reference).catch(error=>{throw cloneFailure(error)})
  checkRegistration(store,request)
  return {...details,...syncStatus(store,path,projectId,operationId)}
}

export async function saveProject(store: Store, request: Command) {
  initCatalog(store)
  const previous=store.receipt(request)
  if(previous)return previous
  const reference=textField(request.payload.reference,'Referência')
  checkRegistration(store,request)
  const {path,name,branches}=await cloneBranches(request.payload.path)
  return store.once(request,()=>{
    const registered=checkRegistration(store,request)
    if(registered&&(registered.path!==path||registered.reference!==request.payload.previousReference))throw appError('invalidProject')
    if(!branches.includes(reference))throw appError('selectAnAvailableBranchInTheClone')
    const existing=store.sql.prepare('SELECT id FROM projects WHERE path=?').get(path)
    // Folder registration may race another window. Never
    // overwrite its chosen branch or follow a newly redirected path.
    if(request.payload.registerOnly===true&&(existing||path!==request.payload.path))throw appError('invalidProject')
    const id=String(existing?.id ?? randomUUID())
    store.sql.prepare(`INSERT INTO projects VALUES (?,?,?,?) ON CONFLICT(path)
      DO UPDATE SET name=excluded.name, reference=excluded.reference`).run(id,name,path,reference)
    return {id}
  })
}

export function removeProject(store: Store, request: Command) {
  initCatalog(store)
  return store.once(request,()=>{
    const id=textField(request.payload.projectId,'Projeto')
    const project=store.sql.prepare('SELECT path FROM projects WHERE id=?').get(id)
    if(!project||(request.payload.path!==undefined&&project.path!==request.payload.path))throw appError('unknownProject')
    if(syncStatus(store,String(project.path),id,undefined).busy)throw appError('operationInProgress')
    const used=hasInclusions(store) &&
      store.sql.prepare('SELECT COUNT(DISTINCT workspace_id) AS n FROM inclusions WHERE project_id=?').get(id)!.n
    if(used)throw appError(Number(used)>1?'projectInUseMany':'projectInUseOne',used)
    store.sql.prepare('DELETE FROM projects WHERE id=?').run(id)
    return {removed:true}
  })
}

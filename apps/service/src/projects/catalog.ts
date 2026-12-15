import { appError, changedCount, parseStatus } from "@mirai/contracts"
import { randomUUID } from 'node:crypto'
import { realpath, stat } from 'node:fs/promises'
import { basename,isAbsolute,join } from 'node:path'
import { nativeTools } from '../environment/native'
import { runTool } from '../environment/process'
import type { Command } from '@mirai/contracts'
import type { Store } from '../storage/database'
import { textField } from '../sessions/delegate'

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

async function readGit(path:string,...args:string[]) {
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

export async function cloneBranches(raw:unknown) {
  return branchesAt((await cloneRoot(raw)).path)
}

export function webUrl(remote:string) {
  const match=remote.match(/^(?:[\w.-]+@|ssh:\/\/[\w.-]+@|https?:\/\/(?:[^@/]+@)?)([^:/]+)(?::\d+)?[:/](.+?)(?:\.git)?\/?$/)
  return match ? {host:match[1],url:`https://${match[1]}/${match[2]}`} : undefined
}

const quietGit=(path:string,...args:string[])=>readGit(path,...args).catch(()=>'')
const origin=async(path:string)=>webUrl(await quietGit(path,'remote','get-url','origin'))

async function detailsAt({path,gitDir}:{path:string;gitDir:string},reference:unknown) {
  const [base,remote,status,fetchedAt]=await Promise.all([
    branchesAt(path),origin(path),
    quietGit(path,'status','--porcelain=v2','--branch','--ahead-behind','-z'),
    stat(join(gitDir,'FETCH_HEAD')).then(file=>file.mtimeMs,()=>undefined),
  ])
  const ref=typeof reference==='string' && base.branches.includes(reference) ? reference : 'HEAD'
  const tag=await quietGit(path,'describe','--tags','--abbrev=0',ref,'--')
  const summary=parseStatus(status)
  // Git omits the counts when the configured upstream no longer exists.
  const upstream=status.includes('# branch.ab ') ? summary.upstream ?? '' : ''
  return {...base,remote,upstream,ahead:upstream ? summary.ahead : undefined,behind:upstream ? summary.behind : undefined,
    changes:changedCount(summary),fetchedAt,tag}
}

export async function projectDetails(raw:unknown,reference:unknown) {
  return detailsAt(await cloneRoot(raw),reference)
}

export async function openPulls(raw:unknown) {
  const {path}=await cloneRoot(raw)
  const remote=await origin(path)
  if(remote?.host!=='github.com')throw appError('theOriginRemoteIsNotOnGithub')
  let output=''
  try {
    output=(await runTool(nativeTools().gh,['pr','list','-R',remote.url.replace('https://',''),'--state','open','--limit','5',
      '--json','number,title,author,headRefName,url,isDraft,updatedAt'],{timeout:30_000,env:{...process.env,GH_PROMPT_DISABLED:'1'}})).stdout
  } catch(err) {
    if((err as NodeJS.ErrnoException).code==='ENOENT')throw appError('installTheGithubCliGhToSeePull')
    const detail=String((err as {stderr?:string}).stderr ?? '').trim().split(/\r?\n/).pop()
    throw appError('pullsUnavailable', detail ? ': '+detail : '')
  }
  const pulls=JSON.parse(output) as {number:number;title:string;author:{login:string};headRefName:string;url:string;isDraft:boolean;updatedAt:string}[]
  return {pulls:pulls.map(p=>({number:p.number,title:p.title,author:p.author.login,branch:p.headRefName,url:p.url,draft:p.isDraft,
    updatedAt:Date.parse(p.updatedAt)}))}
}

async function remoteGit(raw:unknown,reference:unknown,action:string,args:string[]) {
  const root=await cloneRoot(raw)
  try {
    await runTool(nativeTools().git,['-C',root.path,...args],{timeout:120_000,
      env:{GIT_SSH_COMMAND:'ssh -o BatchMode=yes',...process.env,GIT_TERMINAL_PROMPT:'0'}})
  } catch(err) {
    const detail=String((err as {stderr?:string}).stderr ?? '').trim().split(/\r?\n/).pop()
    throw appError('remoteGitFailed', action, detail ? ': '+detail : '')
  }
  return detailsAt(root,reference)
}

export const fetchBranches=(raw:unknown,reference:unknown)=>remoteGit(raw,reference,'fetch',['fetch','--all','--prune','--tags'])
export const pullBranch=(raw:unknown,reference:unknown)=>remoteGit(raw,reference,'pull',['pull','--ff-only'])

export async function saveProject(store: Store, request: Command) {
  initCatalog(store)
  const previous=store.receipt(request)
  if(previous)return previous
  const reference=textField(request.payload.reference,'Referência')
  const {path,name,branches}=await cloneBranches(request.payload.path)
  return store.once(request,()=>{
    if(!branches.includes(reference))throw appError('selectAnAvailableBranchInTheClone')
    const existing=store.sql.prepare('SELECT id FROM projects WHERE path=?').get(path)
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
    if(!store.sql.prepare('SELECT id FROM projects WHERE id=?').get(id))throw appError('unknownProject')
    const used=hasInclusions(store) &&
      store.sql.prepare('SELECT COUNT(DISTINCT workspace_id) AS n FROM inclusions WHERE project_id=?').get(id)!.n
    if(used)throw appError(Number(used)>1?'projectInUseMany':'projectInUseOne',used)
    store.sql.prepare('DELETE FROM projects WHERE id=?').run(id)
    return {removed:true}
  })
}

import { randomUUID } from 'node:crypto'
import { realpathSync, statSync } from 'node:fs'
import { basename,isAbsolute,join } from 'node:path'
import { nativeTools } from '../environment/native'
import { execFile, execFileSync } from 'node:child_process'
import { promisify } from 'node:util'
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

export function cloneBranches(raw:unknown) {
  const requested=textField(raw,'Caminho')
  if(!isAbsolute(requested))throw Error('Informe o caminho absoluto do clone')
  const path=realpathSync(requested)
  const git=(...args:string[])=>execFileSync(nativeTools().git,['-C',path,...args],{encoding:'utf8',
    stdio:['ignore','pipe','pipe']}).trimEnd()
  let top=''
  try { top=git('rev-parse','--show-toplevel') } catch { throw Error('Não é um repositório Git') }
  if(realpathSync(top)!==path)throw Error('Informe a raiz do clone Git')
  const names=git('for-each-ref','--format=%(refname)%00%(symref)','refs/heads','refs/remotes')
    .split(/\r?\n/).filter(Boolean).map(line=>line.split('\0')).filter(([,symref])=>!symref).map(([ref])=>ref)
  const short=(ref:string)=>ref.replace(/^refs\/(heads|remotes)\//,'')
  const unique=new Set<string>(),ambiguous=new Set<string>()
  for(const name of names){if(unique.has(short(name)))ambiguous.add(short(name));unique.add(short(name))}
  const branches=names.map(name=>ambiguous.has(short(name))?name:short(name)).sort()
  const remote=git('for-each-ref','--format=%(symref:short)','refs/remotes/origin/HEAD')
  const head=git('branch','--show-current')
  const preferred=[remote,head].find(branch=>branches.includes(branch)) ?? ''
  return {path,name:basename(path),branches,defaultBranch:preferred,current:head}
}

export function webUrl(remote:string) {
  const match=remote.match(/^(?:[\w.-]+@|ssh:\/\/[\w.-]+@|https?:\/\/(?:[^@/]+@)?)([^:/]+)(?::\d+)?[:/](.+?)(?:\.git)?\/?$/)
  return match ? {host:match[1],url:`https://${match[1]}/${match[2]}`} : undefined
}

const quietGit=(path:string)=>(...args:string[])=>{
  try { return execFileSync(nativeTools().git,['-C',path,...args],{encoding:'utf8',stdio:['ignore','pipe','ignore']}).trimEnd() }
  catch { return '' }
}

export function projectDetails(raw:unknown,reference:unknown) {
  const base=cloneBranches(raw)
  const git=quietGit(base.path)
  const ref=typeof reference==='string' && base.branches.includes(reference) ? reference : 'HEAD'
  const upstream=git('rev-parse','--abbrev-ref','@{upstream}')
  const [ahead,behind]=upstream ? git('rev-list','--left-right','--count','HEAD...@{upstream}').split(/\s+/).map(Number) : []
  let fetchedAt:number|undefined
  try { fetchedAt=statSync(join(git('rev-parse','--absolute-git-dir'),'FETCH_HEAD')).mtimeMs } catch { fetchedAt=undefined }
  return {...base,remote:webUrl(git('remote','get-url','origin')),upstream,ahead,behind,
    changes:git('status','--porcelain').split('\n').filter(Boolean).length,fetchedAt,tag:git('describe','--tags','--abbrev=0',ref,'--')}
}

export async function openPulls(raw:unknown) {
  const {path}=cloneBranches(raw)
  const remote=webUrl(quietGit(path)('remote','get-url','origin'))
  if(remote?.host!=='github.com')throw Error('O remote origin não está no GitHub')
  let output=''
  try {
    output=(await promisify(execFile)(nativeTools().gh,['pr','list','-R',remote.url.replace('https://',''),'--state','open','--limit','5',
      '--json','number,title,author,headRefName,url,isDraft,updatedAt'],{timeout:30_000,env:{...process.env,GH_PROMPT_DISABLED:'1'}})).stdout
  } catch(err) {
    if((err as NodeJS.ErrnoException).code==='ENOENT')throw Error('Instale o GitHub CLI (gh) para ver os pull requests')
    const detail=String((err as {stderr?:string}).stderr ?? '').trim().split(/\r?\n/).pop()
    throw Error('Não foi possível listar os pull requests'+(detail ? ': '+detail : ''))
  }
  const pulls=JSON.parse(output) as {number:number;title:string;author:{login:string};headRefName:string;url:string;isDraft:boolean;updatedAt:string}[]
  return {pulls:pulls.map(p=>({number:p.number,title:p.title,author:p.author.login,branch:p.headRefName,url:p.url,draft:p.isDraft,
    updatedAt:Date.parse(p.updatedAt)}))}
}

async function remoteGit(raw:unknown,reference:unknown,action:string,args:string[]) {
  const {path}=cloneBranches(raw)
  try {
    await promisify(execFile)(nativeTools().git,['-C',path,...args],{timeout:120_000,
      env:{GIT_SSH_COMMAND:'ssh -o BatchMode=yes',...process.env,GIT_TERMINAL_PROMPT:'0'}})
  } catch(err) {
    const detail=String((err as {stderr?:string}).stderr ?? '').trim().split(/\r?\n/).pop()
    throw Error('Não foi possível fazer '+action+(detail ? ': '+detail : ''))
  }
  return projectDetails(path,reference)
}

export const fetchBranches=(raw:unknown,reference:unknown)=>remoteGit(raw,reference,'fetch',['fetch','--all','--prune','--tags'])
export const pullBranch=(raw:unknown,reference:unknown)=>remoteGit(raw,reference,'pull',['pull','--ff-only'])

export function saveProject(store: Store, request: Command) {
  initCatalog(store)
  return store.once(request,()=>{
    const reference=textField(request.payload.reference,'Referência')
    const {path,name,branches}=cloneBranches(request.payload.path)
    if(!branches.includes(reference))throw Error('Selecione uma branch disponível no clone')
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
    if(!store.sql.prepare('SELECT id FROM projects WHERE id=?').get(id))throw Error('Projeto desconhecido')
    const used=hasInclusions(store) &&
      store.sql.prepare('SELECT COUNT(DISTINCT workspace_id) AS n FROM inclusions WHERE project_id=?').get(id)!.n
    if(used)throw Error('Projeto em uso por '+used+(Number(used)>1?' atividades':' atividade'))
    store.sql.prepare('DELETE FROM projects WHERE id=?').run(id)
    return {removed:true}
  })
}

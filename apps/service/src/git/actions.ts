import {ensureNoDrafts} from '../files/transferVersions'
import {checkoutBusy} from './baseIntegration'
import { appError, isRecord,ApplicationError } from "@mirai/contracts"
import { runTool } from '../environment/process'
import { createHash } from 'node:crypto'
import { lstat, readlink } from 'node:fs/promises'
import { join, win32 } from 'node:path'
import { parseStatus, type Command, type Status } from '@mirai/contracts'
import { nativeTools, platform } from '../environment/native'
import { readyCheckout } from '../files/files'
import { assertWritable } from '../files/manage'
import type { Store } from '../storage/database'

/** Runs git in a checkout; a failure carries the last line git printed, which names what went wrong. */
export async function git(cwd: string, args: string[], { network = false, action = 'gitRun', remote=false }: {network?:boolean;remote?:boolean; action?:'gitRun'|'gitStatus'|'gitStage'|'gitUnstage'|'gitDiscard'|'gitCommit'|'gitPull'|'gitPush'} = {}) {
  try {
    // Paths from the window are names, never patterns: `[ab].md` is that file, not a.md and b.md.
    const {stdout} = await runTool(nativeTools().git, ['-c', 'core.quotepath=off', '--literal-pathspecs', ...args], {
      cwd, timeout: network ? 120_000 : 30_000, maxBuffer: 16 * 1024 * 1024,
      env: { GIT_SSH_COMMAND: 'ssh -o BatchMode=yes', ...process.env, GIT_TERMINAL_PROMPT: '0' },
    })
    return stdout
  } catch (error) {
    const {stderr = '', stdout = ''} = error as {stderr?:string; stdout?:string}
    if(remote){
      const lines=stderr+'\n'+stdout
      if(/authentication failed|permission denied|could not read username|access denied|403 forbidden/i.test(lines))throw appError('gitRemoteAccess')
      if(/non-fast-forward|not possible to fast-forward|fetch first|divergent branches/i.test(lines))throw appError('gitRemoteDiverged')
      if(/could not resolve|failed to connect|could not read from remote|does not appear to be a git repository|repository .* not found/i.test(lines))throw appError('gitRemoteUnavailable')
      throw appError(action,'')
    }
    const detail = `${stderr}\n${stdout}`.trim().split(/\r?\n/).filter(Boolean).pop()
    throw appError(action, detail ? `: ${detail}` : '')
  }
}

type Inspection={raw:string;partial:boolean;config?:Map<string,string[]>}
async function rawStatus(path: string, deletedIndexBlobs?: Map<string,string>, deletedIndexLinks?: Map<string,string>, inspection?:Inspection) {
  const raw=await git(path, ['--no-optional-locks','status','--find-renames','--porcelain=v2','-z','--branch','--untracked-files=all'],
    {action:'gitStatus'})
  if(inspection)inspection.raw=raw
  return parseStatus(raw, deletedIndexBlobs, deletedIndexLinks)
}

export async function checkoutStatus(path: string,inspection?:Inspection): Promise<Status> {
  const blobs = new Map<string,string>()
  const links = new Map<string,string>()
  const status = await rawStatus(path, blobs, links,inspection)
  const fresh = status.changes.filter(change => change.letter === 'U')
  if ((!blobs.size && !links.size) || !fresh.length) return status
  if(inspection)inspection.partial=true
  const removed = new Map<string,string[]>(), added = new Map<string,string[]>()
  const record = (map: Map<string,string[]>, hash: string, name: string) => {
    const names = map.get(hash)
    if (names) names.push(name)
    else map.set(hash,[name])
  }
  for (const [name, hash] of blobs) record(removed,hash,name)
  // Links and regular files may have identical blob IDs, but Git does not pair them.
  for (const [name, hash] of links) record(removed,'link:'+hash,name)
  const linkHashLength = links.values().next().value?.length
  // Bound argument length across platforms. Hashing uses Git's clean conversion, without writing objects.
  for (let start=0; start<fresh.length; start+=8) {
    const names: string[] = []
    for (const {path:name} of fresh.slice(start,start+8)) {
      const stat = await lstat(join(path,name)).catch(()=>undefined)
      if (!stat) return status
      if (stat.isFile() && blobs.size) names.push(name)
      if (stat.isSymbolicLink() && linkHashLength) {
        // Git stores the raw target bytes as a blob, even for a dangling link.
        const target = await readlink(join(path,name),{encoding:'buffer'}).catch(()=>undefined)
        if (!target) return status
        const hash = createHash(linkHashLength===64 ? 'sha256' : 'sha1')
          .update('blob '+target.length+'\0').update(target).digest('hex')
        record(added,'link:'+hash,name)
      }
    }
    if (!names.length) continue
    const output = await git(path,['hash-object','--',...names]).catch(()=>undefined)
    if (!output) return status
    output.trimEnd().split(/\r?\n/).forEach((hash,i) => { record(added,hash,names[i]) })
  }
  if(inspection)inspection.partial=false
  const sources = new Set<string>(), moves = new Map<string,string>()
  for (const [hash, olds] of removed) {
    const news = added.get(hash)
    if (olds.length === 1 && news?.length === 1) {
      sources.add(olds[0]); moves.set(news[0],olds[0])
    }
  }
  status.changes = status.changes.filter(c => !sources.has(c.path)).map(c =>
    moves.has(c.path) ? {path:c.path, letter:'R', from:moves.get(c.path)} : c)
  return status
}

const pathList = (value: unknown) => {
  if (value === undefined) return []
  if (!Array.isArray(value) || value.some(p => typeof p !== 'string' || !p || p.includes('\0') || win32.isAbsolute(p) ||
    (process.platform==='win32' && p.includes('\\')) || p.split('/').some(part => !part || part === '.' || part === '..')))
    throw appError('invalidPaths')
  return value as string[]
}

// Scope receipts to a running service and checkout. No file names or contents are kept.
type Receipt={signature:string;version?:string;refused?:boolean;commit?:string;before?:string;declined?:boolean}
const receipts=new WeakMap<Store,Map<string,Receipt>>()
function digest(values:unknown[]){
  return createHash('sha256').update(JSON.stringify(values)).digest('hex')
}

export function originVersion(url:string){
  return createHash('sha256').update(url).digest('hex')
}

async function inspectIndex(path:string,inspection:Inspection={raw:'',partial:false}){
  const status=await checkoutStatus(path,inspection)
  const config=new Map<string,string[]>()
  // Only retain routing settings for this read. URLs and credentials never go to the renderer.
  for(const line of (await git(path,['config','--null','--list'],{action:'gitStatus'})).split('\0')){
    const [key,...values]=line.split('\n')
    if(!/^(branch\.|remote\.|push\.|url\.)/.test(key))continue
    config.set(key,[...config.get(key)??[],values.join('\n')])
  }
  inspection.config=config
  const hash=createHash('sha256').update(inspection.raw).update(JSON.stringify([...config]))
  // Porcelain includes index blob IDs, but a second edit in the worktree can keep the same letter.
  const changes=[...status.changes,...status.conflicts]
  for(let start=0;start<changes.length;start+=32){
    const stamps=await Promise.all(changes.slice(start,start+32).map(async change=>{
      try{
        const info=await lstat(join(path,change.path),{bigint:true})
        return [info.dev,info.ino,info.size,info.mode,info.ctimeNs,info.mtimeNs].join(':')
      }catch(error){
        if((error as NodeJS.ErrnoException).code==='ENOENT'&&['D','C'].includes(change.letter))return 'absent'
        inspection.partial=true
        return 'unknown'
      }
    }))
    hash.update(JSON.stringify(stamps))
  }
  return {...status,originVersion:originVersion(config.get('remote.origin.url')?.[0]??''),version:hash.digest('hex'),partial:inspection.partial}
}

function branchOid(inspection:Inspection){
  const oid=inspection.raw.match(/(?:^|\0)# branch\.oid ([^\0]+)/)?.[1]
  if(!oid)throw appError('gitStatus','')
  return oid
}

// A hook may reject a commit after staging succeeds. Only a successful command
// with a verified parent can acknowledge a lost reply.
async function commitIndex(store:Store,request:Command,path:string,before:string,receipt:Receipt){
  const {payload}=request
  if(typeof payload.message!=='string'||!payload.message.trim())throw appError('enterACommitMessage')
  if(payload.all!==true&&payload.all!==false)throw appError('invalidCommandOrIncompatibleVersion')
  try{
    await git(path,['var','GIT_AUTHOR_IDENT'])
    await git(path,['var','GIT_COMMITTER_IDENT'])
  }catch{throw appError('gitCommitIdentity')}
  receipt.before=before
  await applyGit(store,request,path)
  const [head,parent]=(await git(path,['rev-list','--parents','-n','1','HEAD'],{action:'gitStatus'})).trim().split(' ')
  if(!head||head===before||(parent??'(initial)')!==before)throw appError('gitStatus','')
  receipt.commit=head
}

async function syncRemote(store:Store,request:Command,path:string,status:Status,inspection:Inspection,receipt:Receipt){
  const push=request.action==='git.push'
  const branch=status.branch
  if(!branch)throw appError('detachedHeadNoBranchToPush')
  const config=inspection.config!
  const values=(key:string)=>config.get(key)??[]
  const remote=values('branch.'+branch+'.remote').at(-1)??'origin'
  const merge=values('branch.'+branch+'.merge')
  const ref='refs/heads/'+branch
  if(!remote||remote.startsWith('-')||remote==='.'||merge.length>1||values('remote.'+remote+'.url').length>1)
    throw appError('gitRemoteTarget')
  if(!values('remote.'+remote+'.url').length)throw appError('gitRemoteUnavailable')
  if(push){
    const destination=values('branch.'+branch+'.pushremote').at(-1)??values('remote.pushdefault').at(-1)??remote
    if(destination!==remote||!status.upstream&&remote!=='origin'||merge.length&&merge[0]!==ref||
      values('remote.'+remote+'.pushurl').length>1||values('remote.'+remote+'.push').length||
      values('remote.'+remote+'.mirror').length||['nothing','matching'].includes(values('push.default').at(-1)??''))
      throw appError('gitRemoteTarget')
  }else{
    if(!status.upstream||merge.length!==1||!merge[0].startsWith('refs/heads/'))throw appError('gitRemoteTarget')
    ensureNoDrafts(store,request.target,[''])
  }
  receipt.declined=false
  try{
    if(push)await git(path,['push','--no-follow-tags',...status.upstream?[]:['-u'],'--',remote,ref+':'+ref],
      {network:true,remote:true,action:'gitPush'})
    else await git(path,['pull','--no-rebase','--ff-only','--no-autostash','--',remote,merge[0]],
      {network:true,remote:true,action:'gitPull'})
  }catch(error){
    if(error instanceof ApplicationError&&['gitRemoteAccess','gitRemoteDiverged','gitRemoteUnavailable'].includes(error.issue.code))receipt.declined=true
    throw error
  }
}

async function indexRequest(store:Store,request:Command,path:string){
  const {target,payload,action}=request
  const read=action==='git.status'
  const input=read&&isRecord(payload.payload)?payload.payload:payload
  const files=pathList(input.paths)
  const id=payload.operationId??request.operationId
  const key=digest([path,target.workspaceId,target.projectId,target.worktreeId,id])
  const operation=read?payload.action:action
  const commit=operation==='git.commit'
  const remote=operation==='git.push'||operation==='git.pull'
  const signature=digest([operation,commit?[input.message,input.all]:files,input.expectedVersion])
  const log=receipts.get(store)??new Map<string,Receipt>()
  if(!receipts.has(store))receipts.set(store,log)
  const running=read&&checkoutBusy(path)
  const inspection:Inspection={raw:'',partial:false}
  const current=await inspectIndex(path,inspection)
  const head=branchOid(inspection)
  const previous=log.get(key)
  const confirmed=commit?!!previous?.commit&&previous.commit===head:previous?.version===current.version
  if(read){
    const busy=running||checkoutBusy(path)
    if(!payload.operationId)return {...current,busy}
    // A restored file may have been recreated with the same contents.
    // An identical index cannot establish that a discard never ran.
    const needsReceipt=commit||operation==='git.discard'
    const result=busy?'pending':current.partial||needsReceipt&&!previous||previous&&previous.signature!==signature?'unknown':
      confirmed?'confirmed':remote&&!previous?.declined&&!previous?.refused?'unknown':previous?.commit?'unknown':previous?.version||previous?.refused?'changed':
      current.version===input.expectedVersion?'unchanged':previous?.declined||previous?.before===head?'changed':'unknown'
    return {...current,busy,result}
  }
  assertWritable(store,target)
  if(previous){
    if(previous.signature===signature&&confirmed&&!current.partial)return {...current,result:'confirmed'}
    throw appError('treeItemChanged')
  }
  if(typeof id!=='string'||!id||!commit&&!remote&&!files.length)throw appError('treeItemChanged')
  if(log.size>=256)log.delete(log.keys().next().value!)
  log.set(key,{signature,refused:true})
  if(current.partial||input.expectedVersion!==current.version)throw appError('treeItemChanged')
  if(remote){
    const receipt:Receipt={signature,declined:true}
    log.set(key,receipt)
    await syncRemote(store,request,path,current,inspection,receipt)
    const next=await inspectIndex(path)
    if(next.partial)throw appError('gitStatus','')
    receipt.version=next.version
    return {...next,result:'confirmed'}
  }
  if(commit){
    if(current.conflicts.length||payload.all===true&&current.staged.length)throw appError('treeItemChanged')
    const receipt:Receipt={signature}
    log.set(key,receipt)
    await commitIndex(store,request,path,head,receipt)
    const after:Inspection={raw:'',partial:false}
    const next=await inspectIndex(path,after)
    if(next.partial||branchOid(after)!==receipt.commit)throw appError('gitStatus','')
    return {...next,result:'confirmed'}
  }
  const side=action==='git.unstage'?current.staged:action==='git.stage'?[...current.changes,...current.conflicts]:current.changes
  const selected=new Set(files)
  const allowed=new Set(side.filter(c=>selected.has(c.path)).flatMap(c=>c.from?[c.path,c.from]:[c.path]))
  if(files.some(file=>!allowed.has(file))||action==='git.discard'&&allowed.size!==selected.size)throw appError('treeItemChanged')
  log.set(key,{signature})
  await applyGit(store,request,path,current)
  const next=await inspectIndex(path)
  if(next.partial)throw appError('gitStatus','')
  log.set(key,{signature,version:next.version})
  return {...next,result:'confirmed'}
}

/** The Alterações tab: status, stage, unstage, discard, commit, pull and push of one project's checkout. */
export async function checkoutGit(store: Store, request:Command) {
  const {action,target,payload}=request
  const { path } = readyCheckout(store, target)
  if(action==='git.status'&&payload.inspectIndex===true||
    ['git.stage','git.unstage','git.discard','git.commit','git.push','git.pull'].includes(action)&&(payload.expectedVersion!==undefined||payload.operationId!==undefined))
    return indexRequest(store,request,path)
  if (action === 'git.status') return { ...await checkoutStatus(path) }
  await applyGit(store,request,path)
  return {...await checkoutStatus(path)}
}

async function applyGit(store:Store,{action,target,payload}:Command,path:string,inspected?:Status){
  assertWritable(store, target)
  let files = pathList(payload.paths)
  if (files.length && (action === 'git.stage' || action === 'git.unstage')) {
    const status = inspected??await checkoutStatus(path)
    const side = action === 'git.stage' ? status.changes : status.staged
    const selected = new Set(files)
    for (const change of side) {
      if (change.from && selected.has(change.path)) selected.add(change.from)
    }
    files = [...selected]
  }
  if (action === 'git.stage') await git(path, ['add', '-A', '--', ...(files.length ? files : ['.'])], { action: 'gitStage' })
  else if (action === 'git.unstage') {
    const header=await git(path,['--no-optional-locks','status','--porcelain=v2','--branch','--untracked-files=no'],{action:'gitUnstage'})
    const oid=header.match(/^# branch\.oid (.+)$/m)?.[1]
    if(!oid)throw appError('gitUnstage','')
    // Before the first commit there is no HEAD to restore the index from: unstaging is removing from the index.
    if (oid!=='(initial)') await git(path, ['restore', '--staged', '--', ...(files.length ? files : ['.'])], { action: 'gitUnstage' })
    else await git(path, ['rm', '-r', '-q', '--cached', '--', ...(files.length ? files : ['.'])], { action: 'gitUnstage' })
  }
  else if (action === 'git.discard') {
    if (!files.length) throw appError('selectAtLeastOneFile')
    const status = await rawStatus(path)
    ensureNoDrafts(store,target,files)
    const untracked = new Set(status.changes.filter(c => c.letter === 'U').map(c => c.path))
    const tracked = files.filter(f => !untracked.has(f))
    if (tracked.length) await git(path, ['restore', '--worktree', '--', ...tracked], { action: 'gitDiscard' })
    // Only paths git itself reports as untracked reach the trash, so a name from the window cannot point elsewhere.
    const fresh = files.filter(f => untracked.has(f)).map(f => join(path, f))
    if (fresh.length) {
      const moved = await platform.trash(fresh)
      if (moved.error||moved.count!==fresh.length) throw appError('gitDiscard','')
    }
  }
  else if (action === 'git.commit') {
    const message = typeof payload.message === 'string' ? payload.message.trim() : ''
    if (!message) throw appError('enterACommitMessage')
    if (payload.all === true) await git(path, ['add', '-A'], { action: 'gitStage' })
    if (!(await checkoutStatus(path)).staged.length) throw appError('nothingToCommit')
    await git(path, ['commit', '-q', '-m', message], { action: 'gitCommit' })
  }
  else if (action === 'git.pull') await git(path, ['pull', '--ff-only'], { network: true, action: 'gitPull' })
  else if (action === 'git.push') {
    const status = await checkoutStatus(path)
    if (!status.branch) throw appError('detachedHeadNoBranchToPush')
    await git(path, status.upstream ? ['push'] : ['push', '-u', 'origin', status.branch], { network: true, action: 'gitPush' })
  }
  else throw appError('unknownGitAction')
}

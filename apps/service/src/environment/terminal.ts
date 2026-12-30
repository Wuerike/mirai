import { appError, validTerminalReview } from "@mirai/contracts"
import { basename, sep } from 'node:path'
import { readdirSync, readFileSync, readlinkSync } from 'node:fs'
import { createHmac, randomBytes, randomUUID } from 'node:crypto'
import { spawn, type IPty } from '@lydell/node-pty'
import type { Command,Data,Target } from '@mirai/contracts'
import type { Store } from '../storage/database'
import { nativeTools } from './native'
import { readyCheckout } from '../files/files'
import { archived } from '../lifecycle/archive'

/** A Claude Code process seen under the terminal's shell; `endedAt` once it is gone. */
export interface TerminalClaude { pid:number; startedAt:number; endedAt?:number; sessionId?:string; cwd?:string }
interface Session {
  id:string; pty:IPty; target:Target; path:string; name:string
  accepted:Map<string,string>
  submitted?:{id:string;fingerprint:string}
  readers: Map<string, { owner: object; wake: () => void }>; end:number; history:string; exitCode?:number; closing?:boolean; review?:string; claude?:TerminalClaude
}
const sessions = new WeakMap<Store,Map<string,Session>>()
const maxHistory = 512 * 1024

// Keep only bounded, process-local acknowledgements. Keystrokes and edits must not enter the operations table.
const inputKey=randomBytes(32)
function writeInput(session:Session,{operationId,action,payload}:Command){
  const review=action==='terminal.submitReview'
  const execute=action==='terminal.create'
  if(typeof payload.input!=='string')throw appError('invalidTerminalInput')
  const fingerprint=createHmac('sha256',inputKey).update(action).update(payload.input).digest('hex')
  const previous=session.submitted?.id===operationId?session.submitted.fingerprint:session.accepted.get(operationId)
  if(previous){
    if(previous!==fingerprint)throw appError('operationKeyAlreadyUsedForADifferentRequest')
    return
  }
  if(review&&session.review===undefined)throw appError('revisionUnavailable')
  if(review&&!validTerminalReview(payload.input))throw appError('invalidTerminalInput')
  session.pty.write(review||execute?payload.input.replace(/\r?\n/g,'\r')+'\r':payload.input)
  if(review){
    session.review=undefined
    // A reviewed command has a single receipt for this terminal, independent of later keystrokes.
    session.submitted={id:operationId,fingerprint}
    return
  }
  session.accepted.set(operationId,fingerprint)
  if(session.accepted.size>512)session.accepted.delete(session.accepted.keys().next().value!)
}

function dimension(value:unknown) {
  if (typeof value !== 'number' || !Number.isInteger(value) || value<1 || value>4096) throw appError('invalidDimension')
  return value
}

function info(session:Session) {
  return {id:session.id,pid:session.pty.pid,path:session.path,name:session.name,target:session.target,
    ...session.claude ? {claude:session.claude} : {}}
}

function startTerminal(registry: Map<string,Session>, target: Target, path: string, name: string, id: string) {
  // The bundled ConPTY closes without node-pty forking a visible console-list helper.
  const tools=nativeTools()
  const pty=spawn(tools.shell,[],{useConptyDll:process.platform==='win32',
    cwd:tools.cwd(path),name:'xterm-256color',cols:80,rows:24,env:process.env})
  const created:Session={id,pty,accepted:new Map(),readers:new Map(),end:0,history:'',path,target,name}
  registry.set(id,created)
  pty.onData(data=>{
    created.history=(created.history+data).slice(-maxHistory)
    created.end+=data.length
    for (const reader of created.readers.values()) reader.wake()
  })
  const watch=setInterval(()=>watchClaude(created),1000)
  watch.unref()
  pty.onExit(({exitCode})=>{
    if (!Number.isInteger(exitCode) || created.exitCode!==undefined) return
    clearInterval(watch)
    created.exitCode=exitCode
    for (const reader of created.readers.values()) reader.wake()
    watchClaude(created)
    if (created.closing) registry.delete(id)
  })
  return created
}

function registryFor(store: Store) {
  const existing=sessions.get(store)
  if (existing) return existing
  const pool=new Map<string,Session>()
  sessions.set(store,pool)
  return pool
}

const read=(path:string)=>{ try { return readFileSync(path,'utf8') } catch { return '' } }
let boot:number|undefined
/** Clock ticks are 1/100 s on Linux (CLK_TCK); /proc/stat gives the boot time in seconds. */
function startedAt(pid:number) {
  boot ??= Number(/^btime (\d+)/m.exec(read('/proc/stat'))?.[1])*1000
  const stat=read(`/proc/${pid}/stat`), ticks=Number(stat.slice(stat.lastIndexOf(')')+2).split(' ')[19])
  const at=boot+ticks*10
  return Number.isFinite(at) ? at : Date.now()
}
function children(pid:number):number[] {
  let tasks:string[]=[]
  try { tasks=readdirSync(`/proc/${pid}/task`) } catch { return [] }
  return tasks.flatMap(task=>read(`/proc/${pid}/task/${task}/children`).split(' ').filter(Boolean).map(Number))
}
const argv=(pid:number)=>read(`/proc/${pid}/cmdline`).split('\0').filter(Boolean)
/** `claude …`, or a node/bun running Claude Code's CLI script. */
function isClaude(args:string[]) {
  const program=basename(args[0] ?? '')
  return program==='claude' || (/^(node|nodejs|bun)$/.test(program) && /claude/.test(args[1] ?? ''))
}
function findClaude(pid:number,depth=0):number|undefined {
  for(const child of children(pid)) {
    if(isClaude(argv(child))) return child
    const deeper=depth<4 ? findClaude(child,depth+1) : undefined
    if(deeper) return deeper
  }
}
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
/** The conversation named on the command line: `--resume`, `-r` or `--session-id`; a fork writes another one. */
function namedSession(args:string[]) {
  if(args.includes('--fork-session')) return undefined
  for(const [i,arg] of args.entries()) {
    const [flag,value=args[i+1]]=arg.includes('=') ? arg.split('=',2) : [arg]
    if(['--resume','-r','--session-id'].includes(flag) && uuid.test(value ?? '')) return value
  }
}
/** Follows the Claude Code process under the terminal's shell, by `/proc`. */
function watchClaude(session:Session) {
  if(session.exitCode!==undefined) { if(session.claude && !session.claude.endedAt) session.claude.endedAt=Date.now(); return }
  const pid=findClaude(session.pty.pid), seen=session.claude
  if(pid && pid!==seen?.pid) {
    let cwd:string|undefined
    try { cwd=readlinkSync(`/proc/${pid}/cwd`) } catch { /* gone already */ }
    const sessionId=namedSession(argv(pid))
    session.claude={pid,startedAt:startedAt(pid),...sessionId ? {sessionId} : {},...cwd ? {cwd} : {}}
  } else if(!pid && seen && seen.endedAt===undefined) seen.endedAt=Date.now()
}

/** The terminal's Claude Code, freshly read, with where the terminal runs. */
export function terminalClaude(store:Store,target:Target,id:string) {
  const session=sessions.get(store)?.get(id)
  if(!session || !canAccess(session,target)) throw appError('terminalUnavailableForThisTarget')
  watchClaude(session)
  return {claude:session.claude,path:session.path,target:session.target,name:session.name}
}
function sameScope(s:Session,target:Target) {
  return s.target.workspaceId===target.workspaceId && (!!target.workspaceId || s.target.sessionId===target.sessionId)
}
function canAccess(s: Session, target: Target) {
  return sameScope(s,target) && (!target.worktreeId || target.worktreeId===s.target.worktreeId)
}

export function openTerminals(store:Store,target:Target) {
  return Array.from(sessions.get(store)?.values() ?? []).filter(s=>sameScope(s,target) && s.exitCode===undefined && !s.closing).map(info)
}

export function liveTerminalCount(store:Store) {
  // A close request does not guarantee that the process has exited yet.
  return Array.from(sessions.get(store)?.values() ?? []).filter(s=>s.exitCode===undefined).length
}

function location(store:Store,target:Target) {
  if(target.workspaceId && archived(store,target.workspaceId)) throw appError('activityArchived')
  if(target.projectId || target.worktreeId) return readyCheckout(store,target).path
  if(target.sessionId) {
    const row=store.sql.prepare('SELECT workspace,cwd,conversation,ended_at FROM chat_sessions WHERE id=?').get(target.sessionId)
    if(!row || row.workspace!==target.workspaceId) throw appError('sessionUnavailable')
    if(target.conversationId&&row.conversation!==target.conversationId)throw appError('invalidConversationTarget')
    if(target.conversationId&&row.ended_at!==null)throw appError('sessionEnded')
    return String(row.cwd)
  }
  const row=store.sql.prepare('SELECT path FROM workspaces WHERE id=? AND ready=1').get(target.workspaceId ?? '')
  if(!row) throw appError('activityUnavailable')
  return String(row.path)
}

export function terminal(store:Store, req:Command, owner:object = store) {
  const {action,target,payload}=req
  if(action==='terminal.languages'){
    const shell=basename(nativeTools().shell).toLowerCase()
    const languages=['bash','sh','dash','ksh','zsh'].includes(shell) ? ['shell','sh',shell] : [shell]
    return {languages}
  }
  const pool=registryFor(store)
  if(action==='terminal.list') {
    for(const session of pool.values()) if(sameScope(session,target)) watchClaude(session)
    return {terminals:openTerminals(store,target)}
  }
  if(action==='terminal.create' || action==='terminal.open') {
    const path=location(store,target)
    // The original API reattaches a checkout terminal. New callers create a distinct one.
    if(action==='terminal.open') {
      const existing=openTerminals(store,target).find(s=>s.path===path)
      if(existing)return store.once(req,()=>existing)
    }
    const pending:{session?:Session}={}
    let result:Data
    try{
      result=store.once(req,()=>{
        const content=payload.command
        if(payload.intent==='review'&&!validTerminalReview(content))throw appError('invalidTerminalAction')
        if(content!==undefined && (typeof content!=='string' || payload.intent!=='review'&&payload.intent!=='execute'))
          throw appError('invalidTerminalAction')
        const last=store.sql.prepare(`SELECT json_extract(payload,'$.number') AS number FROM events WHERE kind='terminal.created'
          AND json_extract(target,'$.workspaceId') IS ? AND (? IS NOT NULL OR json_extract(target,'$.sessionId') IS ?)
          ORDER BY sequence DESC LIMIT 1`).get(target.workspaceId ?? null,target.workspaceId ?? null,target.sessionId ?? null)
        let number=Number(last?.number ?? 0)+1
        const names=new Set(openTerminals(store,target).map(term=>term.name))
        while(names.has(String(number))) number++
        const id=randomUUID()
        store.append(req,'terminal.created',{id,number})
        const created=startTerminal(pool,target,path,String(number),id)
        pending.session=created
        if(typeof content==='string'&&payload.intent==='review')created.review=content
        return info(created)
      })
    }catch(error){
      // The SQL transaction can roll back after spawn. Do not leave an unrecorded process.
      const created=pending.session
      if(created){
        try{created.pty.kill();created.closing=true}
        catch{throw appError('theTerminalIsStillRunning')}
      }
      throw error
    }
    // Only the first execution can deliver input, and only after its receipt commits.
    if(pending.session&&typeof payload.command==='string'&&payload.intent==='execute')
      writeInput(pending.session,{...req,payload:{input:payload.command}})
    return result
  }
  if(action==='terminal.status'){
    if(typeof payload.id!=='string'||!uuid.test(payload.id))throw appError('invalidTerminal')
    const current=pool.get(payload.id)
    if(current&&!canAccess(current,target))throw appError('terminalUnavailableForThisTarget')
    const status=!current||current.exitCode!==undefined?'ended':current.closing?'closing':'running'
    if(payload.operationId===undefined)return {status}
    if(typeof payload.operationId!=='string'||!payload.operationId)throw appError('invalidOperation')
    return {status,reviewPending:current?.review!==undefined,...(current?.submitted?.id===payload.operationId||current?.accepted.has(payload.operationId))&&{accepted:true}}
  }
  const session=pool.get(String(payload.id))
  if(!session || !canAccess(session,target))
    throw appError('terminalUnavailableForThisTarget')
  if (action === 'terminal.cancelRead') {
    const reader = session.readers.get(String(payload.reader))
    if (reader?.owner === owner) reader.wake()
    return {}
  }
  if(action==='terminal.read') {
    const after=payload.after ?? 0
    if(typeof after!=='number' || !Number.isSafeInteger(after) || after<0 || after>session.end)throw appError('invalidCursor')
    const snapshot = () => {
      const start = session.end - session.history.length
      return { output: session.history.slice(Math.max(0, after - start)), end: session.end, exitCode: session.exitCode, review: session.review }
    }
    if (payload.wait !== true || after < session.end || session.exitCode !== undefined) return snapshot()
    const reader = payload.reader
    if (typeof reader !== 'string' || !reader || reader.length > 128 || session.readers.has(reader)) throw appError('invalidTerminalReader')
    return new Promise<Data>(resolve => {
      const wake = () => {
        clearTimeout(timeout)
        session.readers.delete(reader)
        resolve(snapshot())
      }
      const timeout = setTimeout(wake, 30000)
      timeout.unref()
      session.readers.set(reader, { owner, wake })
    })
  }
  if(action==='terminal.close'){
    if(!session.closing && session.exitCode===undefined){session.pty.kill();session.closing=true}
    else if(session.exitCode!==undefined)pool.delete(session.id)
  }else{
    if(session.closing || session.exitCode!==undefined)throw appError('terminalClosed')
    if(action==='terminal.rename') {
      const name=typeof payload.name==='string' ? payload.name.trim() : ''
      if(!name || /[\r\n]/.test(name)) throw appError('invalidTerminalName')
      let changed=false
      const result=store.once(req,()=>{
        if(payload.previousName!==undefined&&payload.previousName!==session.name)throw appError('invalidTerminalName')
        store.append(req,'terminal.renamed',{id:session.id,name})
        changed=true
        return {...info(session),name}
      })
      // A failed commit or a replayed receipt must leave the live terminal alone.
      if(changed)session.name=name
      return result
    }
    if(action==='terminal.submitReview'){
      writeInput(session,req)
      return {accepted:true}
    }
    if(action==='terminal.write')writeInput(session,req)
    if(action==='terminal.resize')session.pty.resize(dimension(payload.cols),dimension(payload.rows))
  }
  return {}
}

export function terminalInUse(store:Store,id:string,path:string|null) {
  return Array.from(sessions.get(store)?.values() ?? []).some(s=>s.exitCode===undefined &&
    (s.target.worktreeId===id || (path!==null && (s.path===path || s.path.startsWith(path+sep)))))
}

export function releaseTerminalReaders(store: Store, owner: object) {
  for (const session of sessions.get(store)?.values() ?? []) {
    for (const reader of session.readers.values()) if (reader.owner === owner) reader.wake()
  }
}

export function closeTerminals(store:Store) {
  for(const session of sessions.get(store)?.values() ?? []) if(session.exitCode===undefined)session.pty.kill()
  sessions.delete(store)
}

export function hasWorkspaceProcess(store:Store,id:string){
  return [...(sessions.get(store)?.values() ?? [])].some(session=>session.target.workspaceId===id && session.exitCode===undefined)
}

export function endWorkspaceTerminals(store:Store,id:string) {
  return endTerminals(store,id)
}

export async function endTerminals(store:Store,id?:string) {
  const pool=sessions.get(store)
  if(!pool)return
  const live=[...pool.values()].filter(s=>(id===undefined || s.target.workspaceId===id) && s.exitCode===undefined)
  await Promise.all(live.map(session=>
    new Promise<void>((resolve,reject)=>{
      const timer=setTimeout(()=>{listener.dispose();reject(appError('theTerminalIsStillRunning'))},10000)
      const listener=session.pty.onExit(()=>{clearTimeout(timer);listener.dispose();pool.delete(session.id);resolve()})
      if(!session.closing){
        session.closing=true
        session.pty.kill()
      }
    })))
}

import { appError } from "@mirai/contracts"
import { basename, sep } from 'node:path'
import { readdirSync, readFileSync, readlinkSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { stripVTControlCharacters } from 'node:util'
import { spawn, type IPty } from '@lydell/node-pty'
import type { Command,Data,ProviderName,Target } from '@mirai/contracts'
import type { Store } from '../storage/database'
import type { AgentProgram } from '../providers/program'
import { nativeTools } from './native'
import { readyCheckout } from '../files/files'
import { archived } from '../lifecycle/archive'
import { readSessionView, recordSessionTerminalExit, reserveSessionViewTerminal } from '../sessions/sessionViewState'

/** A Claude Code process seen under the terminal's shell; `endedAt` once it is gone. */
export interface TerminalClaude { pid:number; startedAt:number; endedAt?:number; sessionId?:string; cwd?:string }
interface Session {
  id:string; pty:IPty; target:Target; path:string; name:string
  startupReader?:true|{owner:object;reader:string}
  readers: Map<string, { owner: object; wake: () => void }>; end:number; history:string; exitCode?:number; closing?:boolean; inputClosed?:true; review?:string; claude?:TerminalClaude; managed?:true; generation?:string
}
const sessions = new WeakMap<Store,Map<string,Session>>()
const maxHistory = 512 * 1024
// Device, keyboard, window, focus, DEC mode, and OSC color reports.
// biome-ignore lint/suspicious/noControlCharactersInRegex: these are terminal device replies.
const startupReplies=/^(?:\x1b\[[?=>\d;:]*[Rcntu]|\x1b\[[IO]|\x1b\[[?\d;]*\$y|\x1b\](?:4;\d+|1[012]);rgb:[0-9a-fA-F/]+(?:\x07|\x1b\\))+(?![\s\S])/

function dimension(value:unknown) {
  if (typeof value !== 'number' || !Number.isInteger(value) || value<1 || value>4096) throw appError('invalidDimension')
  return value
}

function info(session:Session) {
  return {id:session.id,pid:session.pty.pid,path:session.path,name:session.name,target:session.target,
    ...(session.managed && {managed:session.managed}),...session.claude ? {claude:session.claude} : {}}
}

type WindowsConpty = IPty & {_agent?:{
  exitCode?:number
  inSocket?:{destroy(): unknown;once(event:'error',listener:()=>void): unknown}
  _conoutSocketWorker?:{dispose(): void}
}}

function releaseManagedConpty(pty: WindowsConpty) {
  // The pinned Windows adapter only disposes its output worker from the kill path
  // after subsequent output. A natural exit leaves that worker listening.
  pty._agent?.inSocket?.destroy()
  pty._agent?._conoutSocketWorker?.dispose()
}

function startTerminal(registry: Map<string,Session>, target: Target, path: string, name: string, id: string,
  program: Pick<AgentProgram,'command'|'processCwd'|'env'>, args: string[], managed?: true,onExit?:(code:number)=>void) {
  // The bundled ConPTY closes without node-pty forking a visible console-list helper.
  const pty=spawn(program.command,args,{useConptyDll:process.platform==='win32',
    cwd:nativeTools().cwd(program.processCwd),name:'xterm-256color',cols:80,rows:24,env:program.env})
  const created:Session={id,pty,readers:new Map(),end:0,history:'',path,target,name,managed}
  registry.set(id,created)
  pty.onData(data=>{
    created.history=(created.history+data).slice(-maxHistory)
    created.end+=data.length
    for (const reader of created.readers.values()) reader.wake()
  })
  // Only ordinary shell terminals need process-tree discovery.
  const watch=managed ? undefined : setInterval(()=>watchClaude(created),1000)
  watch?.unref()
  const conpty=managed&&process.platform==='win32'?pty as WindowsConpty:undefined
  // A write already queued when the CLI exits may fail on the ConPTY input socket.
  conpty?._agent?.inSocket?.once('error',()=>{created.inputClosed=true})
  let confirmExit:NodeJS.Timeout|undefined
  function exited(exitCode:number) {
    if (created.exitCode!==undefined) return
    clearInterval(watch)
    clearInterval(confirmExit)
    created.exitCode=exitCode
    if (conpty) releaseManagedConpty(conpty)
    onExit?.(exitCode)
    for (const reader of created.readers.values()) reader.wake()
    if (!managed) watchClaude(created)
    if (created.closing) registry.delete(id)
  }
  pty.onExit(({exitCode})=>{
    if (Number.isInteger(exitCode)) {
      exited(exitCode)
      return
    }
    if (!conpty?._agent || confirmExit || created.exitCode!==undefined) return
    created.inputClosed=true
    // The output pipe can close before ConPTY receives the native process exit.
    // Keep ownership with the terminal until the native status is available.
    const deadline=Date.now()+5000
    confirmExit=setInterval(()=>{
      const code=conpty._agent?.exitCode
      if (code!==undefined && Number.isInteger(code)) exited(code)
      else if (Date.now()>=deadline) clearInterval(confirmExit)
    },25).unref()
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
  if(!session || session.managed || !canAccess(session,target)) throw appError('terminalUnavailableForThisTarget')
  watchClaude(session)
  return {claude:session.claude,path:session.path,target:session.target,name:session.name}
}
function sameScope(s:Session,target:Target) {
  return s.target.workspaceId===target.workspaceId && (!!target.workspaceId || s.target.sessionId===target.sessionId)
}
function canAccess(s: Session, target: Target) {
  return sameScope(s,target) && (!s.managed || (
    s.target.environmentId===target.environmentId && s.target.sessionId===target.sessionId &&
    s.target.conversationId===target.conversationId
  )) && (!target.worktreeId || target.worktreeId===s.target.worktreeId)
}

export function spawnSessionTerminal(store: Store, target: Target, name: string, program: AgentProgram, args: string[],
  link?:{generation:string;onExit:()=>void}) {
  store.checkTarget({target})
  const row=store.sql.prepare('SELECT workspace,conversation,cwd,ended_at FROM chat_sessions WHERE id=?').get(target.sessionId ?? '')
  if (!row || row.workspace!==target.workspaceId || row.conversation!==target.conversationId ||
      row.ended_at!==null || row.cwd!==program.processCwd || target.worktreeId || target.projectId)
    throw appError('terminalUnavailableForThisTarget')
  if (target.workspaceId && archived(store,target.workspaceId)) throw appError('activityArchived')
  const id=randomUUID()
  const generation=link?.generation
  if (generation) reserveSessionViewTerminal(store,target.sessionId!,generation,id,!program.fromWindows&&!program.distribution)
  const session=startTerminal(registryFor(store),target,String(row.cwd),name,id,program,[...program.prefix,...args],true,(exitCode)=>{
    if (link && store.sql.isOpen) {
      recordSessionTerminalExit(store,target.sessionId!,link.generation,id,exitCode)
      link.onExit()
    }
  })
  session.generation=generation
  // ConPTY assigns the process ID asynchronously after connecting its pipes.
  return { ...info(session), get pid(){ return session.pty.pid } }
}

export function releaseSessionTerminal(store: Store, target: Target, id: string) {
  const pool=sessions.get(store), session=pool?.get(id)
  if (session?.managed && session.exitCode!==undefined && canAccess(session,target)) pool?.delete(id)
}

export function abortSessionTerminalStartup(store: Store, target: Target, id: string, generation: string) {
  const session=sessions.get(store)?.get(id), view=readSessionView(store,target.sessionId!)
  if (session?.generation===generation && view?.generation===generation && view.phase==='opening' &&
      view.terminalId===id && canAccess(session,target) && session.exitCode===undefined) session.pty.kill()
}

function hasInteractiveDisplay(provider:ProviderName,output:string) {
  // Copilot reports input state over OSC, including when it is waiting for a choice.
  if(provider==='copilot')return output.includes('\x1b]7501;state=idle:app=copilot\x07')||
    output.includes('\x1b]7501;state=idle:app=copilot\x1b\\')
  // Ignore ConPTY's own focus reports, window titles, and plain startup diagnostics.
  if(!output.includes('\x1b[?2004h'))return false
  const display=stripVTControlCharacters(output)
  if(provider==='claude')return display.includes('❯')
  if(provider==='codex')return display.includes('›') || /do you trust|trust this (directory|folder)/i.test(display)
  // OpenTUI paints the input and its footer in synchronized frames.
  return output.includes('\x1b[?2026h')&&/(?:ask\s*anything|agents|commands)/i.test(display)
}

export function managedTerminalStatus(store: Store, target: Target, id: string, provider?:ProviderName) {
  const session=sessions.get(store)?.get(id)
  if (session?.managed && canAccess(session,target)) return {pid:session.pty.pid,exitCode:session.exitCode,
    ...(provider&&{ready:hasInteractiveDisplay(provider,session.history)})}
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
    const row=store.sql.prepare('SELECT workspace,cwd FROM chat_sessions WHERE id=?').get(target.sessionId)
    if(!row || row.workspace!==target.workspaceId) throw appError('sessionUnavailable')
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
    for(const session of pool.values()) if(!session.managed && sameScope(session,target)) watchClaude(session)
    return {terminals:openTerminals(store,target).filter(item=>!item.managed)}
  }
  if(action==='terminal.create' || action==='terminal.open') {
    const path=location(store,target)
    // The original API reattaches a checkout terminal. New callers create a distinct one.
    if(action==='terminal.open') {
      const existing=openTerminals(store,target).find(s=>s.path===path && !s.managed)
      if(existing)return existing
    }
    return store.once(req,()=>{
      const content=payload.command
      if(content!==undefined && (typeof content!=='string' || !['review','execute'].includes(String(payload.intent))))
        throw appError('invalidTerminalAction')
      const last=store.sql.prepare(`SELECT json_extract(payload,'$.number') AS number FROM events WHERE kind='terminal.created'
        AND json_extract(target,'$.workspaceId') IS ? AND (? IS NOT NULL OR json_extract(target,'$.sessionId') IS ?)
        ORDER BY sequence DESC LIMIT 1`).get(target.workspaceId ?? null,target.workspaceId ?? null,target.sessionId ?? null)
      let number=Number(last?.number ?? 0)+1
      const names=new Set(openTerminals(store,target).filter(item=>!item.managed).map(term=>term.name))
      while(names.has(String(number))) number++
      const id=randomUUID()
      store.append(req,'terminal.created',{id,number})
      const tools=nativeTools()
      const created=startTerminal(pool,target,path,String(number),id,{command:tools.shell,processCwd:path,env:process.env},[])
      if(typeof content==='string'){
        if(payload.intent==='review')created.review=content
        else created.pty.write(content.replace(/\r?\n/g,'\r')+'\r')
      }
      return info(created)
    })
  }
  const session=pool.get(String(payload.id))
  if(!session || !canAccess(session,target))
    throw appError('terminalUnavailableForThisTarget')
  if (action === 'terminal.cancelRead') {
    const reader = session.readers.get(String(payload.reader))
    if (reader?.owner === owner) reader.wake()
    if(session.startupReader!==true&&session.startupReader?.owner===owner&&session.startupReader.reader===payload.reader)
      session.startupReader=undefined
    return {}
  }
  if(action==='terminal.read') {
    const after=payload.after ?? 0
    if(typeof after!=='number' || !Number.isSafeInteger(after) || after<0 || after>session.end)throw appError('invalidCursor')
    const initial=!!(session.managed&&!session.startupReader&&session.exitCode===undefined&&after===0&&payload.wait!==true
      &&typeof payload.reader==='string'&&payload.reader.length>0&&payload.reader.length<=128)
    if(initial)session.startupReader={owner,reader:String(payload.reader)}
    const snapshot = () => {
      const start = session.end - session.history.length
      return { output: session.history.slice(Math.max(0, after - start)), end: session.end, exitCode: session.exitCode, review: session.review, ...(initial&&{answerStartupQueries:true}) }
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
    if(session.managed && (session.exitCode===undefined || session.generation))throw appError('theTerminalIsStillRunning')
    if(!session.closing && session.exitCode===undefined){session.pty.kill();session.closing=true}
    else if(session.exitCode!==undefined)pool.delete(session.id)
  }else{
    if(session.closing || session.inputClosed || session.exitCode!==undefined)throw appError('terminalClosed')
    let startupWrite=false
    if (session.generation && ['terminal.write','terminal.submitReview'].includes(action)) {
      const view=readSessionView(store,target.sessionId!)
      if (view?.terminalId!==session.id || view.generation!==session.generation)
        throw appError('operationInProgress')
      const startup=session.startupReader
      startupWrite=view.phase==='opening' && action==='terminal.write' && startup!==true &&
        !!startup && startup.owner===owner && startup.reader===payload.reader &&
        typeof payload.input==='string' && startupReplies.test(payload.input)
      if (view.phase!=='terminal' && !startupWrite) throw appError('operationInProgress')
    }
    if(action==='terminal.rename') {
      const name=typeof payload.name==='string' ? payload.name.trim() : ''
      if(!name || /[\r\n]/.test(name)) throw appError('invalidTerminalName')
      return store.once(req,()=>{
        store.append(req,'terminal.renamed',{id:session.id,name})
        session.name=name
        return info(session)
      })
    }
    if(action==='terminal.submitReview'){
      return store.once(req,()=>{
        if(session.review===undefined || typeof payload.input!=='string')throw appError('revisionUnavailable')
        session.pty.write(payload.input.replace(/\r?\n/g,'\r')+'\r')
        session.review=undefined
        return {}
      })
    }
    if(action==='terminal.resize')session.pty.resize(dimension(payload.cols),dimension(payload.rows))
    if(action==='terminal.write'){
      if(typeof payload.input!=='string')throw appError('invalidTerminalInput')
      if(session.managed&&!startupWrite)session.startupReader=true
      session.pty.write(payload.input)
    }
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
    if(session.startupReader!==true&&session.startupReader?.owner===owner)session.startupReader=undefined
  }
}

export function closeTerminals(store:Store) {
  for(const session of sessions.get(store)?.values() ?? []) if(session.exitCode===undefined)session.pty.kill()
  sessions.delete(store)
}

export async function closeManagedTerminals(store:Store) {
  const live=[...sessions.get(store)?.values() ?? []].filter(s=>s.generation && s.exitCode===undefined)
  await Promise.all(live.map(session=>new Promise<void>(resolve=>{
    const timer=setTimeout(finish,5000)
    const listener=session.pty.onExit(finish)
    function finish() { clearTimeout(timer);listener.dispose();resolve() }
    try { session.pty.kill() } catch { finish() }
  })))
}

export function hasWorkspaceProcess(store:Store,id:string){
  return [...(sessions.get(store)?.values() ?? [])].some(session=>session.target.workspaceId===id && session.exitCode===undefined)
}

export async function endWorkspaceTerminals(store:Store,id:string) {
  const pool=sessions.get(store)
  if(!pool)return
  const live=[...pool.values()].filter(s=>s.target.workspaceId===id && s.exitCode===undefined)
  if(live.some(session=>session.managed))throw appError('theTerminalIsStillRunning')
  await Promise.all(live.map(session=>
    new Promise<void>((resolve,reject)=>{
      const timer=setTimeout(()=>{listener.dispose();reject(appError('theTerminalIsStillRunning'))},10000)
      const listener=session.pty.onExit(()=>{clearTimeout(timer);listener.dispose();pool.delete(session.id);resolve()})
      session.closing=true
      session.pty.kill()
    })))
}

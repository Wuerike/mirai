import { appError, isRecord, type Data } from '@mirai/contracts'
import { constants } from 'node:fs'
import { lstat, open, realpath } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join, posix, resolve, win32 } from 'node:path'
import { createInterface } from 'node:readline'
import type { NativeViewHistory } from '../sessions/importNativeHistory'
import { runAgentProgram, type AgentProgram } from './program'

export const claudeSessionId=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i

interface ClaudeHistoryMessage {
  type:'user'|'assistant'
  uuid:string
  session_id:string
  parent_tool_use_id:string|null
  parentUuid?: string
  isApiErrorMessage?: boolean
  isMeta?: boolean
  timestamp?: string
  message:Data
}

interface ClaudeHistory {
  sessionId:string
  customTitle?:string
  summary?:string
  messages:ClaudeHistoryMessage[]
}

function projectKey(cwd:string) {
  const key=cwd.replace(/[^A-Za-z0-9]/g,'-')
  if(key.length<=200)return key
  let hash=0
  for(let i=0;i<cwd.length;i++)hash=Math.imul(31,hash)+cwd.charCodeAt(i)|0
  return key.slice(0,200)+'-'+Math.abs(hash).toString(36)
}

function claudeProfile(cwd:string,env:NodeJS.ProcessEnv) {
  return env.CLAUDE_CONFIG_DIR ? resolve(cwd,env.CLAUDE_CONFIG_DIR)
    : join((process.platform==='win32'?env.USERPROFILE:env.HOME)||homedir(),'.claude')
}

interface ClaudeTranscriptLocation {
  canonical:string
  profile:string
}

async function localTranscriptLocation(cwd:string,env:NodeJS.ProcessEnv) {
  return {canonical:await realpath(cwd),profile:claudeProfile(cwd,env)}
}

export async function claudeTranscriptLocation(program:AgentProgram):Promise<ClaudeTranscriptLocation> {
  if(program.fromWindows)throw appError('agentTerminalOriginUnavailable')
  if(!program.distribution)return localTranscriptLocation(program.cwd,program.env)
  const guest={...program,prefix:program.prefix.slice(0,-1)}
  const result=await runAgentProgram(guest,['sh','-c',
    'printf "%s\\n" "$(pwd -P)" "$(realpath -m -- "${CLAUDE_CONFIG_DIR:-$HOME/.claude}")"'])
  const [canonical,profile,...extra]=result.split(/\r?\n/)
  const safeGuestPath=(value:string|undefined)=>!!value?.startsWith('/')&&!value.includes('\\')
  if(!safeGuestPath(canonical)||!safeGuestPath(profile)||extra.length)throw appError('agentTerminalOriginUnavailable')
  return {canonical,profile:'\\\\wsl.localhost\\'+program.distribution+profile.replaceAll('/','\\')}
}

async function projectFolder({canonical,profile}:ClaudeTranscriptLocation) {
  const projects=join(profile,'projects')
  if(!await lstat(projects).then(info=>info.isDirectory(),()=>false))return
  const folder=join(await realpath(projects),projectKey(canonical))
  if(await lstat(folder).then(info=>info.isDirectory(),()=>false))return folder
}

async function read(cwd:string,folder:string,sessionId:string,onRejected?:()=>void):Promise<ClaudeHistory|undefined>{
  if(!claudeSessionId.test(sessionId))return
  const file=join(folder,sessionId+'.jsonl')
  const {isAbsolute,relative,sep}=cwd.startsWith('/')?posix:win32
  const reject=(reason:string):undefined=>{
    console.warn('Claude history %s: %s',sessionId,reason)
    if(named)onRejected?.()
    return undefined
  }
  const named=await lstat(file).catch(()=>undefined)
  if(!named)return reject('transcript not found or inaccessible')
  if(!named.isFile()||named.nlink!==1)return reject('transcript is not a regular file with one link')
  const noFollow=process.platform==='win32'?0:constants.O_NOFOLLOW|constants.O_NONBLOCK
  const handle=await open(file,constants.O_RDONLY|noFollow).catch(()=>undefined)
  if(!handle)return reject('transcript could not be opened')
  try{
    const saved=await handle.stat()
    if(!saved.isFile()||!saved.size||saved.nlink!==1||saved.dev!==named.dev||saved.ino!==named.ino||await realpath(file).catch(()=>undefined)!==file)
      return reject('transcript is empty or its file identity changed')
    const messages:ClaudeHistoryMessage[]=[]
    let customTitle:string|undefined,summary:string|undefined,valid=true
    const input=handle.createReadStream({autoClose:false,end:saved.size-1})
    const lines=createInterface({input,crlfDelay:Infinity})
    try{
      for await(const line of lines){
        if(!line.trim())continue
        let row:unknown
        try{row=JSON.parse(line)}catch{valid=false;continue}
        if(!isRecord(row)){valid=false;continue}
        if(row.sessionId!==undefined&&row.sessionId!==sessionId)valid=false
        if(row.type==='user'||row.type==='assistant'){
          if(row.isSidechain===true)continue
          if(row.sessionId!==sessionId)return reject('message belongs to another session')
          if(typeof row.cwd!=='string'||!isAbsolute(row.cwd))return reject('message has no absolute working directory')
          const fromProject=relative(cwd,row.cwd)
          if(fromProject==='..'||fromProject.startsWith('..'+sep)||isAbsolute(fromProject))return reject('message is outside the project directory')
          if(typeof row.uuid!=='string'||!isRecord(row.message)||row.message.role!==row.type){valid=false;continue}
          const content=row.message.content
          if((row.type==='assistant'&&typeof row.message.id!=='string')||
            !(row.type==='user'&&typeof content==='string')&&!(Array.isArray(content)&&content.every(block=>isRecord(block)&&typeof block.type==='string'))){
            valid=false
            continue
          }
          messages.push({type:row.type,uuid:row.uuid,session_id:sessionId,
            parent_tool_use_id:typeof row.parent_tool_use_id==='string'?row.parent_tool_use_id:null,
            ...(typeof row.parentUuid==='string' && {parentUuid:row.parentUuid}),
            ...(row.isApiErrorMessage === true && {isApiErrorMessage:true}),
            ...(row.isMeta===true || row.isCompactSummary===true || row.isVisibleInTranscriptOnly===true ? {isMeta:true}:{}),
            ...(typeof row.timestamp==='string' ? {timestamp:row.timestamp}:{}),message:row.message})
        }else if(row.sessionId===sessionId){
          if(row.type==='custom-title'&&typeof row.customTitle==='string')customTitle=row.customTitle
          if(row.type==='ai-title'&&typeof row.aiTitle==='string')summary=row.aiTitle
        }else if(row.type==='summary'&&typeof row.summary==='string')summary=row.summary
      }
    }finally{lines.close();input.destroy()}
    if(!messages.length)return reject('transcript has no valid messages')
    if(!valid)reject('transcript contains invalid rows')
    return {sessionId,customTitle,summary,messages}
  }finally{await handle.close()}
}

export async function getClaudeSessionAt(location:ClaudeTranscriptLocation,sessionId:string,onRejected?:()=>void) {
  if(!claudeSessionId.test(sessionId))return
  const folder=await projectFolder(location)
  if(folder)return read(location.canonical,folder,sessionId,onRejected)
}

export async function getClaudeSession(cwd:string,sessionId:string,env=process.env,onRejected?:()=>void) {
  if(!claudeSessionId.test(sessionId))return
  return getClaudeSessionAt(await localTranscriptLocation(cwd,env),sessionId,onRejected)
}

export async function claudeTerminalMessages(location:ClaudeTranscriptLocation,sessionId:string) {
  if(!claudeSessionId.test(sessionId))throw appError('agentTerminalOriginUnavailable')
  const {canonical,profile}=location
  const source=join(profile,'projects',projectKey(canonical),sessionId+'.jsonl')
  const existing=await lstat(source).catch((error:NodeJS.ErrnoException)=>{
    if(error.code==='ENOENT')return undefined
    throw appError('nativeHistoryUnverified')
  })
  const messages:NativeViewHistory['messages'][number][]=[]
  if(!existing)return {exists:false,messages}
  let rejected=false
  const history=await getClaudeSessionAt(location,sessionId,()=>{rejected=true})
  if(!history||rejected)throw appError('nativeHistoryUnverified')
  for(const row of history.messages){
    if(row.isMeta||row.parent_tool_use_id||row.isApiErrorMessage)continue
    if(row.type==='assistant'&&row.message.stop_reason!=='end_turn'&&row.message.stop_reason!=='stop_sequence')continue
    const {content}=row.message
    const text=typeof content==='string'?content:Array.isArray(content)?content
      .filter(isRecord).filter(block=>block.type==='text'&&typeof block.text==='string').map(block=>String(block.text)).join('\n'):''
    if(!text.trim()||/^<(?:local-command-|command-name>|command-message>|command-args>)/.test(text))continue
    const at=Date.parse(row.timestamp??'')
    messages.push({id:row.uuid,role:row.type,text,at:Number.isFinite(at)?at:0})
  }
  return {exists:true,messages}
}

/** A saved prompt alone cannot establish that Claude completed the handoff. */
export async function claudeHandoffReceipt(cwd:string,thread:string,marker:string,turnId?:string,location?:ClaudeTranscriptLocation){
  let invalid=false
  const history=await getClaudeSessionAt(location??await localTranscriptLocation(cwd,process.env),thread,()=>{invalid=true})
  if(!history||invalid)return
  const prompts=history.messages.filter(row=>{
    if(row.type!=='user'||row.parent_tool_use_id||row.isMeta||turnId&&row.uuid!==turnId)return false
    const content=row.message.content
    return typeof content==='string'?content.startsWith(marker):Array.isArray(content)&&
      content.some(block=>isRecord(block)&&block.type==='text'&&typeof block.text==='string'&&block.text.startsWith(marker))
  })
  if(prompts.length!==1)return
  const chain=new Set<string>()
  for(const row of history.messages){
    if(row.parent_tool_use_id)continue
    if(typeof row.parentUuid==='string'&&chain.has(row.parentUuid)){
      if(row.type==='assistant'&&isRecord(row.message)&&!row.isApiErrorMessage&&
        (row.message.stop_reason==='end_turn'||row.message.stop_reason==='stop_sequence'))return row.uuid
      if(row.type==='user'){
        const content=isRecord(row.message)?row.message.content:undefined
        if(!Array.isArray(content)||!content.length||!content.every(block=>isRecord(block)&&block.type==='tool_result'))continue
      }
      chain.add(row.uuid)
    }else if(row.uuid===prompts[0].uuid)chain.add(row.uuid)
  }
}

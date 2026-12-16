import { appError, isRecord, type Data } from '@mirai/contracts'
import { randomUUID } from 'node:crypto'
import { constants } from 'node:fs'
import { link, lstat, mkdtemp, open, readdir, realpath, rm, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { createInterface } from 'node:readline'

export const claudeSessionId=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i

export interface ClaudeHistoryMessage {
  type:'user'|'assistant'
  uuid:string
  session_id:string
  parent_tool_use_id:string|null
  message:Data
}

interface ClaudeHistory {
  sessionId:string
  customTitle?:string
  summary?:string
  lastModified:number
  messages:ClaudeHistoryMessage[]
  rows:Data[]
  file:string
  valid:boolean
}

function projectKey(cwd:string) {
  const key=cwd.replace(/[^A-Za-z0-9]/g,'-')
  if(key.length<=200)return key
  let hash=0
  for(let i=0;i<cwd.length;i++)hash=Math.imul(31,hash)+cwd.charCodeAt(i)|0
  return key.slice(0,200)+'-'+Math.abs(hash).toString(36)
}

async function projectFolder(cwd:string,env:NodeJS.ProcessEnv) {
  const canonical=await realpath(cwd)
  const home=env.CLAUDE_CONFIG_DIR ? resolve(cwd,env.CLAUDE_CONFIG_DIR)
    : join((process.platform==='win32'?env.USERPROFILE:env.HOME)||homedir(),'.claude')
  const projects=join(home,'projects')
  if(!await lstat(projects).then(info=>info.isDirectory(),()=>false))return
  const folder=join(await realpath(projects),projectKey(canonical))
  if(await lstat(folder).then(info=>info.isDirectory(),()=>false))return {folder,canonical}
}

async function read(cwd:string,folder:string,sessionId:string,after=0,before=Infinity,onRejected?:()=>void):Promise<ClaudeHistory|undefined>{
  if(!claudeSessionId.test(sessionId))return
  const file=join(folder,sessionId+'.jsonl')
  const reject=(reason:string):undefined=>{
    console.warn('Claude history %s: %s',sessionId,reason)
    if(named)onRejected?.()
    return undefined
  }
  const named=await lstat(file).catch(()=>undefined)
  if(!named)return reject('transcript not found or inaccessible')
  if(!named.isFile()||named.nlink!==1)return reject('transcript is not a regular file with one link')
  if(named.mtimeMs<after||named.mtimeMs>before)return reject('transcript is outside the requested time window')
  const noFollow=process.platform==='win32'?0:constants.O_NOFOLLOW|constants.O_NONBLOCK
  const handle=await open(file,constants.O_RDONLY|noFollow).catch(()=>undefined)
  if(!handle)return reject('transcript could not be opened')
  try{
    const saved=await handle.stat()
    if(!saved.isFile()||!saved.size||saved.nlink!==1||saved.dev!==named.dev||saved.ino!==named.ino||await realpath(file).catch(()=>undefined)!==file)
      return reject('transcript is empty or its file identity changed')
    const rows:Data[]=[],messages:ClaudeHistoryMessage[]=[]
    let customTitle:string|undefined,summary:string|undefined,valid=true
    const input=handle.createReadStream({autoClose:false,end:saved.size-1})
    const lines=createInterface({input,crlfDelay:Infinity})
    try{
      for await(const line of lines){
        if(!line.trim())continue
        let row:unknown
        try{row=JSON.parse(line)}catch{valid=false;continue}
        if(!isRecord(row)){valid=false;continue}
        if(row.sessionId===sessionId||row.sessionId===undefined)rows.push(row)
        else valid=false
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
            parent_tool_use_id:typeof row.parent_tool_use_id==='string'?row.parent_tool_use_id:null,message:row.message})
        }else if(row.sessionId===sessionId){
          if(row.type==='custom-title'&&typeof row.customTitle==='string')customTitle=row.customTitle
          if(row.type==='ai-title'&&typeof row.aiTitle==='string')summary=row.aiTitle
        }else if(row.type==='summary'&&typeof row.summary==='string')summary=row.summary
      }
    }finally{lines.close();input.destroy()}
    if(!messages.length)return reject('transcript has no valid messages')
    if(!valid)reject('transcript contains invalid rows and cannot be branched')
    return {valid,sessionId,customTitle,summary,lastModified:saved.mtimeMs,messages,rows,file}
  }finally{await handle.close()}
}

export async function getClaudeSession(cwd:string,sessionId:string,env=process.env,onRejected?:()=>void) {
  if(!claudeSessionId.test(sessionId))return
  const project=await projectFolder(cwd,env)
  if(project)return read(project.canonical,project.folder,sessionId,0,Infinity,onRejected)
}

export async function listClaudeSessions(cwd:string,env=process.env,after=0,before=Infinity){
  const project=await projectFolder(cwd,env)
  if(!project)return []
  const files=await readdir(project.folder)
  const found:ClaudeHistory[]=[]
  for(const name of files){
    if(!name.endsWith('.jsonl'))continue
    const history=await read(project.canonical,project.folder,name.slice(0,-6),after,before)
    if(history)found.push(history)
  }
  return found.sort((a,b)=>b.lastModified-a.lastModified)
}

// These rows only decorate the transcript or track local files. A new branch starts its own checkpoints.
const localRecords=new Set(['summary','custom-title','ai-title','tag','last-prompt','queue-operation','file-history-snapshot',
  'api-request','api-request-shape','api-request-blob','tools-used','mode','cost-state'])
const localAttachments=new Set(['environment','model','deferred_tools_delta','agent_listing_delta','skill_listing',
  'total_tokens_reminder','session_context','date'])

function safeAttachment(row:Data) {
  if(row.type!=='attachment'||!isRecord(row.attachment))return false
  const a=row.attachment
  return typeof a.type==='string'&&(localAttachments.has(a.type)||
    a.type==='remote_session_change'&&!a.url&&!a.managedPr&&!a.managedCommit)
}

export async function forkClaudeHistory(cwd:string,source:string,lastMessage:string,env=process.env){
  const reject=()=>appError('claudeHistoryCannotBeBranched')
  const history=await getClaudeSession(cwd,source,env)
  if(!history?.valid)throw reject()
  const chain=new Map<string,Data>(),metadata:Data[]=[]
  for(const row of history.rows){
    if(row.isSidechain===true)continue
    if(row.type==='user'||row.type==='assistant'||row.type==='progress'||row.type==='system'&&row.subtype==='turn_duration'||safeAttachment(row)){
      if(typeof row.uuid!=='string'||chain.has(row.uuid))throw reject()
      chain.set(row.uuid,row)
    }else if(row.type==='api-request-route'||row.type==='atis-latch')metadata.push(row)
    else if(typeof row.type==='string'&&localRecords.has(row.type))continue
    // Compaction, organization ownership and other state need Claude's native migration semantics.
    else throw reject()
  }
  let current=chain.get(lastMessage)
  if(current?.type!=='assistant')throw reject()
  const keep:Data[]=[],visited=new Set<Data>()
  while(current){
    if(visited.has(current))throw reject()
    visited.add(current)
    if(current.type==='user'||current.type==='assistant'||safeAttachment(current))keep.push(current)
    if(current.parentUuid==null)break
    const parent:Data|undefined=typeof current.parentUuid==='string'?chain.get(current.parentUuid):undefined
    if(!parent)throw reject()
    current=parent
  }
  if(!keep.some(row=>row.type==='user'))throw reject()
  const folder=dirname(history.file),thread=randomUUID()
  const scratch=await mkdtemp(join(folder,'.mirai-branch-'))
  try{
    const temporary=join(scratch,'transcript')
    const timestamp=new Date().toISOString()
    let parentUuid:string|null=null
    const messages=keep.reverse().map(row=>{
      const uuid=randomUUID()
      const branch={...row,uuid,parentUuid,sessionId:thread,
        forkedFrom:{sessionId:source,messageUuid:row.uuid}}
      parentUuid=uuid
      return JSON.stringify(branch)
    })
    const rows=[...metadata.map(row=>JSON.stringify({...row,sessionId:thread})),...messages]
    if(history.customTitle)rows.push(JSON.stringify({type:'custom-title',customTitle:history.customTitle+' (fork)',sessionId:thread,uuid:randomUUID(),timestamp}))
    await writeFile(temporary,rows.join('\n')+'\n',{mode:0o600,flag:'wx'})
    if(await realpath(folder)!==folder)throw reject()
    await link(temporary,join(folder,thread+'.jsonl'))
    return thread
  }finally{await rm(scratch,{recursive:true,force:true})}
}

/** A saved prompt alone cannot establish that Claude completed the handoff. */
export async function claudeHandoffReceipt(cwd:string,thread:string,marker:string,turnId?:string){
  const history=await getClaudeSession(cwd,thread)
  if(!history?.valid)return
  const chain=new Set<string>()
  for(const row of history.rows){
    if(typeof row.uuid!=='string'||row.sessionId!==thread||row.isSidechain===true||row.parent_tool_use_id)continue
    if(typeof row.parentUuid==='string'&&chain.has(row.parentUuid)){
      if(row.type==='assistant'&&isRecord(row.message)&&!row.isApiErrorMessage&&
        (row.message.stop_reason==='end_turn'||row.message.stop_reason==='stop_sequence'))return row.uuid
      if(row.type==='user'){
        const content=isRecord(row.message)?row.message.content:undefined
        if(!Array.isArray(content)||!content.length||!content.every(block=>isRecord(block)&&block.type==='tool_result'))continue
      }
      chain.add(row.uuid)
    }else if(row.type==='user'&&(!turnId||row.uuid===turnId)&&isRecord(row.message)){
      const content=row.message.content
      const matches=typeof content==='string'?content.startsWith(marker):Array.isArray(content)&&
        content.some(block=>isRecord(block)&&block.type==='text'&&typeof block.text==='string'&&block.text.startsWith(marker))
      if(matches)chain.add(row.uuid)
    }
  }
}

import { isRecord, type Data } from '@mirai/contracts'
import { constants } from 'node:fs'
import { lstat, open, readdir, realpath } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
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

async function read(cwd:string,folder:string,sessionId:string,after=0,before=Infinity):Promise<ClaudeHistory|undefined>{
  if(!claudeSessionId.test(sessionId))return
  const file=join(folder,sessionId+'.jsonl')
  const named=await lstat(file).catch(()=>undefined)
  if(!named?.isFile()||named.nlink!==1||named.mtimeMs<after||named.mtimeMs>before)return
  const noFollow=process.platform==='win32'?0:constants.O_NOFOLLOW|constants.O_NONBLOCK
  const handle=await open(file,constants.O_RDONLY|noFollow).catch(()=>undefined)
  if(!handle)return
  try{
    const saved=await handle.stat()
    if(!saved.isFile()||!saved.size||saved.nlink!==1||saved.dev!==named.dev||saved.ino!==named.ino||await realpath(file)!==file)return
    const rows:Data[]=[],messages:ClaudeHistoryMessage[]=[]
    let customTitle:string|undefined,summary:string|undefined
    const input=handle.createReadStream({autoClose:false,end:saved.size-1})
    const lines=createInterface({input,crlfDelay:Infinity})
    try{
      for await(const line of lines){
        if(!line.trim())continue
        let row:unknown
        try{row=JSON.parse(line)}catch{continue}
        if(!isRecord(row))continue
        if(row.sessionId===sessionId)rows.push(row)
        if(row.type==='user'||row.type==='assistant'){
          if(row.isSidechain===true)continue
          if(row.sessionId!==sessionId||typeof row.cwd!=='string'||resolve(row.cwd)!==cwd)return
          if(typeof row.uuid!=='string'||!isRecord(row.message)||row.message.role!==row.type)continue
          messages.push({type:row.type,uuid:row.uuid,session_id:sessionId,
            parent_tool_use_id:typeof row.parent_tool_use_id==='string'?row.parent_tool_use_id:null,message:row.message})
        }else if(row.sessionId===sessionId){
          if(row.type==='custom-title'&&typeof row.customTitle==='string')customTitle=row.customTitle
          if(row.type==='ai-title'&&typeof row.aiTitle==='string')summary=row.aiTitle
        }else if(row.type==='summary'&&typeof row.summary==='string')summary=row.summary
      }
    }finally{lines.close();input.destroy()}
    if(messages.length)return {sessionId,customTitle,summary,lastModified:saved.mtimeMs,messages,rows,file}
  }finally{await handle.close()}
}

export async function getClaudeSession(cwd:string,sessionId:string,env=process.env) {
  if(!claudeSessionId.test(sessionId))return
  const project=await projectFolder(cwd,env)
  if(project)return read(project.canonical,project.folder,sessionId)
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

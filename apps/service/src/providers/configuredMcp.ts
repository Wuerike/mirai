import {readConfig} from '@mirai/contracts/jsonc'
import {appError,isRecord,providerNames,type AccessMode,type McpServer} from '@mirai/contracts'
import {lstat,readFile} from 'node:fs/promises'
import {homedir} from 'node:os'
import {dirname,join,resolve} from 'node:path'
import {resolveAgentProgram,runAgentProgram,type AgentProgram} from './program'

type Source='copilot'|'antigravity'|'opencode'
function entry(name:string,disabled:boolean,origin?:string):McpServer {
  return {name,state:disabled?'disabled':'configured',origin,tools:[]}
}

// Never forward raw CLI output. It can include arguments, environment variables and URLs.
export function parseMcpList(provider:Exclude<Source,'opencode'>,output:string) {
  if(provider==='copilot'){
    const data:unknown=JSON.parse(output)
    if(!isRecord(data)||!isRecord(data.mcpServers))throw appError('agentNativeCommandUnavailable')
    return Object.entries(data.mcpServers).flatMap(([name,item])=>isRecord(item)?
      [entry(name,item.enabled===false,typeof item.command==='string'?'stdio':item.type==='sse'?'SSE':'HTTP')]:[])
  }
  const lines=output.trim().split(/\r?\n/)
  if(lines[0]==='No MCP servers configured.')return []
  if(!/^NAME\s+TYPE\s+STATUS\s+COMMAND\/URL/.test(lines.shift()??''))throw appError('agentNativeCommandUnavailable')
  return lines.map(line=>{
    const match=/^(.+?)\s+(stdio|http)\s+(enabled|disabled)(?:\s|$)/.exec(line)
    if(!match)throw appError('agentNativeCommandUnavailable')
    return entry(match[1],match[3]==='disabled',match[2])
  })
}

async function optionalFile(path:string){
  try{
    const info=await lstat(path)
    if(!info.isFile()||info.size>1024*1024)throw appError('agentNativeCommandUnavailable')
    return await readFile(path,'utf8')
  }catch(error){
    if(isRecord(error)&&error.code==='ENOENT')return
    throw error
  }
}

// Even "opencode mcp list --pure" launches local servers. Inspect configuration
// without evaluating plugins, commands, environment substitutions or file references.
export async function openCodeMcp(program:AgentProgram,mode:AccessMode){
  const {distribution,processCwd:cwd,env}=program
  if(program.fromWindows)throw appError('agentNativeCommandUnavailable')
  let config=join(env.XDG_CONFIG_HOME||join((process.platform==='win32'?env.USERPROFILE:env.HOME)||homedir(),'.config'),'opencode')
  if(distribution){
    const home=await runAgentProgram({...program,prefix:['--distribution',distribution,'--exec','printenv']},['HOME'])
    if(!home.startsWith('/'))throw appError('agentNativeCommandUnavailable')
    config=join('\\\\wsl.localhost',distribution,home,'.config','opencode')
  }
  const files=new Set<string>()
  function add(dir:string){
    for(const file of ['opencode.json','opencode.jsonc'])files.add(join(dir,file))
  }
  add(config)
  if(!distribution&&env.OPENCODE_CONFIG)files.add(resolve(cwd,env.OPENCODE_CONFIG))
  if(mode==='full-access'&&env.OPENCODE_DISABLE_PROJECT_CONFIG!=='true'){
    const directories:string[]=[]
    let repository=false
    for(let dir=cwd;dirname(dir)!==dir;dir=dirname(dir)){
      directories.unshift(dir)
      if(await lstat(join(dir,'.git')).then(()=>true,error=>{
        if(isRecord(error)&&error.code==='ENOENT')return false
        throw error
      })){repository=true;break}
    }
    for(const dir of repository?directories:[cwd]){add(dir);add(join(dir,'.opencode'))}
  }
  if(!distribution&&env.OPENCODE_CONFIG_DIR)add(resolve(cwd,env.OPENCODE_CONFIG_DIR))
  const servers=new Map<string,McpServer>()
  for(const file of files){
    const text=await optionalFile(file)
    if(!text?.trim())continue
    const config=readConfig(text)
    if(!isRecord(config))throw appError('agentNativeCommandUnavailable')
    if(config.mcp===undefined)continue
    if(!isRecord(config.mcp))throw appError('agentNativeCommandUnavailable')
    for(const [name,item] of Object.entries(config.mcp)){
      if(!isRecord(item))throw appError('agentNativeCommandUnavailable')
      const previous=servers.get(name)
      const origin=item.type==='local'?'stdio':item.type==='remote'?'HTTP':previous?.origin
      servers.set(name,entry(name,item.enabled===undefined?previous?.state==='disabled':item.enabled===false,origin))
    }
  }
  return [...servers.values()]
}

export function mcpReader(provider:Source){
  return async (cwd:string,mode:AccessMode)=>({
    servers:await configuredMcp(provider,cwd,mode),
    profileOnly:provider==='opencode' && mode!=='full-access',
  })
}

async function configuredMcp(provider:Source,cwd:string,mode:AccessMode){
  const program=await resolveAgentProgram(provider,cwd)
  try{
    if(provider==='opencode')return await openCodeMcp(program,mode)
    const args=provider==='copilot'?['mcp','list','--json']:['mcp','list']
    return parseMcpList(provider,await runAgentProgram(program,args))
  }catch{
    throw appError('agentMcpReadFailed',providerNames[provider])
  }
}

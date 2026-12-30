import manifest from '../../package.json'
import {createHash} from 'node:crypto'
import {stat} from 'node:fs/promises'
import {homedir} from 'node:os'
import {join,resolve as resolvePath} from 'node:path'
import {ApplicationError,appError,isRecord,providerNames,type AgentClient,type AgentInventoryState,type ProviderName} from '@mirai/contracts'
import {probeAgentProgram,resolveAgentProgram,runAgentProgram,startAgentProgram,type AgentProgram} from './program'
import {openCopilotUsage} from './copilotUsage'
import {LineRpc,RpcRequestError} from './rpc'

export interface AgentEnvironment {
  id: string
  cwd: string
  env?: NodeJS.ProcessEnv
}

const providers=Object.keys(providerNames) as ProviderName[]
const unsupported=()=>appError('agentAcpIncompatible','')

function identity(...values:unknown[]) {
  return createHash('sha256').update(JSON.stringify(values)).digest('hex')
}

async function fileStamp(path:string) {
  try{
    const file=await stat(path)
    return [path,file.ino,file.ctimeMs,file.mtimeMs,file.size]
  }catch(error){
    if(isRecord(error)&&error.code==='ENOENT')return [path]
    throw error
  }
}

async function catalogIdentity(id:ProviderName,program:AgentProgram,account:string|undefined) {
  const {env}=program
  const setup=Object.entries(env).filter(([key])=>/^(HOME$|USERPROFILE$|XDG_|MIRAI_|CODEX_|OPENAI_|CLAUDE_|ANTHROPIC_|COPILOT_|GITHUB_|GH_|OPENCODE_)|_API_KEY$/.test(key)).sort(([a],[b])=>a.localeCompare(b))
  if(id!=='opencode')return account?identity(program.binary,program.distribution,account,setup):undefined
  if(program.distribution||program.fromWindows)return undefined
  const home=(process.platform==='win32'?env.USERPROFILE:env.HOME)||homedir()
  const data=join(env.XDG_DATA_HOME||join(home,'.local','share'),'opencode')
  const config=join(env.XDG_CONFIG_HOME||join(home,'.config'),'opencode')
  const paths=[join(data,'auth.json'),join(data,'opencode.db'),join(data,'opencode.db-wal'),
    join(config,'opencode.json'),join(config,'opencode.jsonc')]
  if(env.OPENCODE_CONFIG)paths.push(resolvePath(program.cwd,env.OPENCODE_CONFIG))
  if(env.OPENCODE_CONFIG_DIR)paths.push(...['opencode.json','opencode.jsonc'].map(name=>resolvePath(program.cwd,env.OPENCODE_CONFIG_DIR!,name)))
  const stamps=await Promise.all(paths.map(fileStamp)).catch(()=>undefined)
  return stamps?identity(program.binary,setup,stamps):undefined
}

type Authentication={ready:boolean;account?:string}

async function claudeStatus(program:AgentProgram):Promise<Authentication> {
  const status=await runAgentProgram(program,['auth','status','--json']).catch((error:unknown)=>{
    if(isRecord(error)&&error.code===1&&typeof error.stdout==='string'&&error.stdout.trim())return error.stdout
    if(isRecord(error)&&error.code===2)throw unsupported()
    throw error
  })
  const data:unknown=JSON.parse(status)
  if(!isRecord(data)||typeof data.loggedIn!=='boolean')throw unsupported()
  const account=[data.accountId,data.email].find(value=>typeof value==='string'&&value.trim())
  return {ready:data.loggedIn,...account?{account:identity(account,data.orgId??data.organization)}:{}}
}

async function agentAuthenticated(id:ProviderName,program:AgentProgram):Promise<Authentication> {
  if(id==='claude')return claudeStatus(program)
  const codex=id==='codex'
  const args=codex?['app-server']:id==='copilot'?
    ['--acp','--stdio','--no-auto-update','--disable-builtin-mcps']:['acp']
  const env=id==='opencode'?{...program.env,OPENCODE_DISABLE_AUTOUPDATE:'true',OPENCODE_DISABLE_MODELS_FETCH:'true',
    WSLENV:[program.env.WSLENV,'OPENCODE_DISABLE_AUTOUPDATE','OPENCODE_DISABLE_MODELS_FETCH'].filter(Boolean).join(':')}:program.env
  const rpc=new LineRpc(startAgentProgram(program,args,env),providerNames[id],async()=>{throw unsupported()},()=>{},!codex)
  const clientInfo={name:'mirai',version:manifest.version}
  try{
    if(codex){
      await rpc.request('initialize',{clientInfo,capabilities:{experimentalApi:true}},5000)
      rpc.notify('initialized')
      const auth=await rpc.request('account/read',{refreshToken:false},5000)
      if(typeof auth.requiresOpenaiAuth!=='boolean')throw unsupported()
      const account=isRecord(auth.account)?[auth.account.accountId,auth.account.email].find(value=>typeof value==='string'&&value.trim()):undefined
      return {ready:!!auth.account||!auth.requiresOpenaiAuth,...account?{account:identity(account)}:{}}
    }
    const hello=await rpc.request('initialize',{protocolVersion:1,clientCapabilities:{},clientInfo},5000)
    if(hello.protocolVersion!==1||!isRecord(hello.agentInfo)||hello.agentInfo.name?.toString().toLowerCase()!==(id==='antigravity'?'antigravity acp server':id)||
      !isRecord(hello.agentCapabilities)||hello.agentCapabilities.loadSession!==true)throw unsupported()
  }finally{rpc.close()}
  if(id==='antigravity'){
    try{
      const status=await runAgentProgram(program,['login','--status'])
      return {ready:true,...status?{account:identity(status)}:{}}
    }catch(error){
      if(isRecord(error)&&error.code===1&&/not signed in/i.test(String(error.stderr)))return {ready:false}
      throw error
    }
  }
  // OpenCode can open conversations using its built-in models without a provider account.
  if(id==='opencode')return {ready:true}
  const usage=await openCopilotUsage(async()=>program)
  try{
    await usage.start()
    const active=await usage.active()
    return {ready:active.isAuthenticated||!!program.env.COPILOT_PROVIDER_BASE_URL,
      ...active.login&&active.host?{account:identity(active.login,active.host,active.authType)}:{}}
  }finally{await usage.close()}
}

export async function inspectAgent(id:ProviderName,environment:AgentEnvironment,resolve=resolveAgentProgram):Promise<AgentClient> {
  let program:AgentProgram
  try {
    program=await resolve(id,environment.cwd,environment.env)
  } catch(error) {
    return {id,status:error instanceof ApplicationError&&error.issue.code==='agentUnavailableDetail'?'missing':'failed'}
  }
  let version:string|undefined
  try{
    version=(await probeAgentProgram(program)).match(/(?<![\w.])v?(\d+\.\d+\.\d+(?:[-+][\w.-]+)?)\b/)?.[1]
    if(!version)return {id,status:'incompatible'}
    const auth=await agentAuthenticated(id,program)
    const binding=auth.ready?await catalogIdentity(id,program,auth.account):undefined
    return {id,status:auth.ready?'ready':'login',version,...binding?{catalogIdentity:binding}:{}}
  }catch(error){
    // VS Code can put a launcher on PATH even when the CLI itself is absent.
    if(id==='copilot'&&!version&&isRecord(error)&&error.code===127&&typeof error.stderr==='string'&&
      /^(?:GitHub Copilot CLI was not found\.|The copilot command runs GitHub Copilot CLI through the VS Code Server, which isn't installed in this WSL distribution yet\.)/m.test(error.stderr))
      return {id,status:'missing'}
    const incompatible=error instanceof ApplicationError && error.issue.code==='agentAcpIncompatible' ||
      error instanceof RpcRequestError && error.code===-32601
    return {id,status:incompatible?'incompatible':'failed',...version&&{version}}
  }
}

export class AgentInventory {
  private readonly states=new Map<string,AgentInventoryState>()

  constructor(private readonly inspect:(id:ProviderName,environment:AgentEnvironment)=>Promise<AgentClient>=inspectAgent){}

  read(environmentId:string){return this.states.get(environmentId)}

  async detect(environment:AgentEnvironment,onClient?:(client:AgentClient)=>void):Promise<AgentInventoryState>{
    const environmentId=environment.id
    const generation=(this.read(environmentId)?.generation??0)+1
    this.states.set(environmentId,{environmentId,generation,status:'checking',clients:[]})
    const completed=new Map<ProviderName,AgentClient>()
    const clients=await Promise.all(providers.map(async id=>{
      let client:AgentClient
      // A stalled client must not hold every other result in 'checking'
      // or leave the shared detection promise permanently pending.
      let timer:ReturnType<typeof setTimeout>|undefined
      try{
        client=await Promise.race([this.inspect(id,environment),new Promise<AgentClient>(resolve=>{
          timer=setTimeout(()=>resolve({id,status:'failed'}),25000)
        })])
      }catch{client={id,status:'failed'}}
      finally{clearTimeout(timer)}
      if(this.read(environmentId)?.generation===generation){
        // Publish the matching catalog revision before exposing the client to status readers.
        onClient?.(client)
        completed.set(id,client)
        this.states.set(environmentId,{environmentId,generation,status:'checking',
          clients:providers.flatMap(provider=>completed.get(provider)??[])})
      }
      return client
    }))
    const latest=this.read(environmentId)!
    if(latest.generation!==generation)return latest
    const snapshot:AgentInventoryState={environmentId,generation,status:clients.some(c=>c.status==='failed')?'failed':'checked',clients}
    this.states.set(environmentId,snapshot)
    return snapshot
  }
}

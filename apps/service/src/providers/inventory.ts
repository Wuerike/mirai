import manifest from '../../package.json'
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

async function claudeStatus(program:AgentProgram) {
  const status=await runAgentProgram(program,['auth','status','--json']).catch((error:unknown)=>{
    if(isRecord(error)&&error.code===1&&typeof error.stdout==='string'&&error.stdout.trim())return error.stdout
    if(isRecord(error)&&error.code===2)throw unsupported()
    throw error
  })
  const data:unknown=JSON.parse(status)
  if(!isRecord(data)||typeof data.loggedIn!=='boolean')throw unsupported()
  return data.loggedIn
}

async function agentAuthenticated(id:ProviderName,program:AgentProgram):Promise<boolean> {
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
      return !!auth.account||!auth.requiresOpenaiAuth
    }
    const hello=await rpc.request('initialize',{protocolVersion:1,clientCapabilities:{},clientInfo},5000)
    if(hello.protocolVersion!==1||!isRecord(hello.agentInfo)||hello.agentInfo.name?.toString().toLowerCase()!==id||
      !isRecord(hello.agentCapabilities)||hello.agentCapabilities.loadSession!==true)throw unsupported()
  }finally{rpc.close()}
  // OpenCode can open conversations using its built-in models without a provider account.
  if(id==='opencode')return true
  const usage=await openCopilotUsage(async()=>program)
  try{
    await usage.start()
    return (await usage.active()).isAuthenticated||!!program.env.COPILOT_PROVIDER_BASE_URL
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
    return {id,status:await agentAuthenticated(id,program)?'ready':'login',version}
  }catch(error){
    const incompatible=error instanceof ApplicationError && error.issue.code==='agentAcpIncompatible' ||
      error instanceof RpcRequestError && error.code===-32601
    return {id,status:incompatible?'incompatible':'failed',...version&&{version}}
  }
}

export class AgentInventory {
  private readonly states=new Map<string,AgentInventoryState>()

  constructor(private readonly inspect:(id:ProviderName,environment:AgentEnvironment)=>Promise<AgentClient>=inspectAgent){}

  read(environmentId:string){return this.states.get(environmentId)}

  async detect(environment:AgentEnvironment):Promise<AgentInventoryState>{
    const environmentId=environment.id
    const generation=(this.read(environmentId)?.generation??0)+1
    this.states.set(environmentId,{environmentId,generation,status:'checking',clients:[]})
    const clients=await Promise.all(providers.map(async id=>{
      try{return await this.inspect(id,environment)}catch{return {id,status:'failed'} as const}
    }))
    const latest=this.read(environmentId)!
    if(latest.generation!==generation)return latest
    const snapshot:AgentInventoryState={environmentId,generation,status:clients.some(c=>c.status==='failed')?'failed':'checked',clients}
    this.states.set(environmentId,snapshot)
    return snapshot
  }
}

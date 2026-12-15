import {appError,isRecord} from '@mirai/contracts'
import {homedir} from 'node:os'
import {resolveAgentProgram,startAgentProgram,type AgentProgram} from './program'
import {LineRpc} from './rpc'
import {accountKey,failed,numeric,reading,renewal,windowUsage,type UsageBalance,type UsageWindow,type HoldUsage,type UsageReading} from './usage'

interface Identity {isAuthenticated:boolean;login?:string;host?:string;authType?:string}
interface Source {
  start():Promise<unknown>
  active():Promise<Identity>
  live():Promise<{identity:Identity;data:unknown}>
  cached():Promise<{host?:string;user:unknown}>
  close():Promise<void>
}
export async function openCopilotUsage(resolveProgram:(cwd:string)=>Promise<AgentProgram>=cwd=>resolveAgentProgram('copilot',cwd)):Promise<Source>{
  const program=await resolveProgram(homedir())
  const child=startAgentProgram(program,['--headless','--stdio','--no-auto-update','--disable-client-telemetry'])
  const rpc=new LineRpc(child,'Copilot',async()=>{throw appError('agentAcpOperationUnavailable','Copilot')},()=>{},true,'length')
  const auth=async():Promise<Identity>=>{
    const status=await rpc.request('auth.getStatus',{},8000)
    return {isAuthenticated:status.isAuthenticated===true,
      login:typeof status.login==='string'?status.login:undefined,host:typeof status.host==='string'?status.host:undefined,
      authType:typeof status.authType==='string'?status.authType:undefined}
  }
  return {
    async start(){
      const result=await rpc.request('ping',{},5000)
      if(result.protocolVersion!==4)throw appError('agentAcpIncompatible','Copilot')
    },
    active:auth,async close(){rpc.close()},
    async live(){
      const data=await rpc.request('account.getQuota',{},8000)
      return {data,identity:await auth()}
    },
    async cached(){
      const {authInfo}=await rpc.request('account.getCurrentAuth',{},3000)
      return isRecord(authInfo)&&typeof authInfo.host==='string'?{host:authInfo.host,user:authInfo.copilotUser}:{user:null}
    },
  }
}
function identity(login:unknown,host:unknown){
  if(typeof login!=='string'||!login.trim()||typeof host!=='string'||!host.trim())return null
  try{
    const url=new URL(host.includes('://')?host:'https://'+host)
    if(url.protocol!=='https:'||url.username||url.password||url.pathname!=='/'||url.search||url.hash)return null
    return accountKey(url.origin.toLowerCase(),login.trim().toLowerCase())
  }catch{return null}
}
function quotas(account:string,login:string|undefined,data:unknown,raw=false){
  const rows=isRecord(data)?data[raw?'quota_snapshots':'quotaSnapshots']:null
  const windows:UsageWindow[]=[],balances:UsageBalance[]=[]
  if(isRecord(rows))for(const [name,row] of Object.entries(rows)){
    if(!isRecord(row))continue
    const labels:Record<string,string>={premium_interactions:'Premium',chat:'Chat',completions:'Completions'}
    const label=labels[name]??name
    const reset=row.resetDate??row.quota_reset_at??(isRecord(data)?data.quota_reset_date_utc??data.quota_reset_date:undefined)
    const expires=renewal(reset).resetsAt
    if(raw&&expires!==undefined&&expires<=Date.now())continue
    const unit=(row.tokenBasedBilling??row.token_based_billing)===true?'credits':'requests'
    const entitlement=numeric(row.entitlementRequests??row.entitlement),used=numeric(row.usedRequests)
    const balance=numeric(row.quota_remaining??row.remaining)??(entitlement!==undefined&&entitlement>=0&&used!==undefined?Math.max(0,entitlement-used):undefined)
    const unlimited=(row.isUnlimitedEntitlement??row.unlimited)===true
    if(unlimited || balance!==undefined)balances.push({label,unit,value:unlimited?'∞':balance!,...renewal(reset)})
    const remaining=numeric(row.remainingPercentage??row.percent_remaining)
    if(!unlimited && entitlement!==0) {
      const percent=remaining!==undefined?100-remaining:entitlement && balance!==undefined?100*(1-balance/entitlement):undefined
      windows.push(...windowUsage(label,percent,reset))
    }
  }
  const result=reading(account,windows,balances)
  // GitHub.com and enterprise managed users have public handles, which can include an underscore.
  if(result.status==='available' && login && /^[a-z0-9][a-z0-9_-]{0,38}$/i.test(login))result.publicName=login
  return result
}
export async function readCopilotUsage(open=openCopilotUsage,hold?:HoldUsage):Promise<UsageReading|null>{
  const client=await open()
  const timer=setTimeout(()=>{void client.close().catch(()=>{})},12_000)
  let account:string|null=null
  try{
    await client.start()
    const active=await client.active()
    if(!active.isAuthenticated||active.authType==='api-key')return null
    account=identity(active.login,active.host)
    if(!account)return reading(null)
    const held=hold?.(account)
    if(held)return held
    const live=await client.live().catch(()=>null)
    const current=await client.active()
    if(!current.isAuthenticated||current.authType==='api-key')return null
    const currentKey=identity(current.login,current.host)
    if(currentKey!==account)return {...reading(currentKey),status:'mismatch'}
    if(live && live.identity.isAuthenticated && live.identity.authType!=='api-key' && identity(live.identity.login,live.identity.host)===account)return quotas(account,current.login,live.data)
    const cached=await client.cached().catch(()=>null)
    if(cached && isRecord(cached.user)){
      if(identity(cached.user.login,cached.host)!==account)return {...reading(account),status:'mismatch'}
      const latest=await client.active()
      if(!latest.isAuthenticated||latest.authType==='api-key')return null
      const latestKey=identity(latest.login,latest.host)
      if(latestKey!==account)return {...reading(latestKey),status:'mismatch'}
      const prior=quotas(account,latest.login,cached.user,true)
      return prior.status==='available'?{...prior,cached:true}:prior
    }
    return live?{...reading(account),status:'mismatch'}:failed(account)
  }catch{return account?failed(account):null}
  finally{clearTimeout(timer);await client.close().catch(()=>{})}
}

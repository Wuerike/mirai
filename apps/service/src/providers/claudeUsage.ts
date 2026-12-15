import { homedir } from 'node:os'
import { appError,isRecord,type Data } from '@mirai/contracts'
import { openClaudeTransport,type ClaudeProgramSource } from './claudeTransport'
import { resolveAgentProgram,runAgentProgram } from './program'
import {accountKey, failed, numeric, reading, windowUsage,type UsageBalance,type HoldUsage,type UsageReading} from './usage'

interface ClaudeUsageSession {
  accountInfo():Promise<unknown>
  usage():Promise<unknown>
  close():void
}

const normalized=(value:unknown)=>typeof value==='string'?value.trim().toLowerCase():''
const plan=(value:unknown)=>normalized(value).replace(/^claude\s+/,'')

export async function openClaudeUsage(
  resolveProgram:ClaudeProgramSource=cwd=>resolveAgentProgram('claude',cwd),
):Promise<ClaudeUsageSession>{
  const cwd=homedir()
  const program=await resolveProgram(cwd)
  let initial:Data|undefined,stream:Awaited<ReturnType<typeof openClaudeTransport>>|undefined,closed=false
  return {
    async accountInfo(){
      const state:unknown=JSON.parse(await runAgentProgram(program,['auth','status','--json']))
      if(!isRecord(state)||state.loggedIn!==true||state.authMethod!=='claude.ai'||state.apiProvider!=='firstParty')return null
      const account={...state,organization:state.orgId??state.orgName}
      initial??=account
      return account
    },
    async usage(){
      if(!initial||!normalized(initial.email)||!normalized(initial.organization))return null
      stream=await openClaudeTransport(cwd,{summary:true},{
        event:()=>{},control:async()=>{throw appError('claudeControlOperationFailed')},
        tool:async()=>({success:false,text:''}),disconnected:()=>{},
      },async()=>program)
      if(closed){stream.close();throw appError('claudeConnectionClosed')}
      const wire=stream.initialization.account
      if(!isRecord(wire)||wire.apiProvider!=='firstParty'||wire.apiKeySource||
        normalized(wire.email)!==normalized(initial.email)||
        plan(wire.subscriptionType)!==plan(initial.subscriptionType)||
        normalized(wire.organization)!==normalized(initial.orgName))return null
      return stream.request('get_usage',{skip_behaviors:true})
    },
    close(){closed=true;stream?.close()},
  }
}

function accountOf(info:unknown){
  if(!isRecord(info)||!normalized(info.subscriptionType)||info.apiProvider&&info.apiProvider!=='firstParty')return
  const email=normalized(info.email)
  return email?accountKey(email,normalized(info.organization)):null
}

export async function readClaudeUsage(open=openClaudeUsage,hold?:HoldUsage):Promise<UsageReading|null> {
  const session=await open()
  const timer=setTimeout(()=>session.close(),12_000)
  let account:string|null=null
  try {
    const initial=accountOf(await session.accountInfo())
    if(initial===undefined)return null
    account=initial
    if(!account)return reading(null)
    const held=hold?.(account)
    if(held)return held
    const data=await session.usage()
    const current=accountOf(await session.accountInfo())
    if(current!==account)return {...reading(current??null),status:'mismatch'}
    if(!isRecord(data)||!data.rate_limits_available||!isRecord(data.rate_limits))return reading(account)
    const limits=data.rate_limits
    const labels:Record<string,string>={five_hour:'5h',seven_day:'7d',seven_day_oauth_apps:'7d OAuth',seven_day_opus:'7d Opus',seven_day_sonnet:'7d Sonnet'}
    const windows=Object.entries(labels).flatMap(([key,label])=>{
      const w=limits[key]
      return isRecord(w)?windowUsage(label,w.utilization,w.resets_at):[]
    })
    if(Array.isArray(limits.model_scoped))for(const row of limits.model_scoped)
      if(isRecord(row)&&typeof row.display_name==='string')windows.push(...windowUsage('7d '+row.display_name,row.utilization,row.resets_at))
    const balances:UsageBalance[]=[]
    const extra=limits.extra_usage
    if(isRecord(extra)&&extra.is_enabled===true) {
      const cap=numeric(extra.monthly_limit),used=numeric(extra.used_credits)
      windows.push(...windowUsage('Extra',extra.utilization))
      if(cap!==undefined&&used!==undefined)balances.push({label:'Extra',value:Math.max(0,cap-used)/100,unit:typeof extra.currency==='string'?extra.currency:'USD'})
    }
    return reading(account,windows,balances)
  } catch { return account?failed(account):null }
  finally { clearTimeout(timer);session.close() }
}

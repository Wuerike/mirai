import {PassThrough} from 'node:stream'
import {isRecord} from '@mirai/contracts'
import type {SDKUserMessage} from '@anthropic-ai/claude-agent-sdk'
import {nativeTools} from '../environment/native'
import {accountKey, failed, numeric, reading, windowUsage,type UsageBalance,type HoldUsage,type UsageReading} from './usage'

interface ClaudeUsageSession {
  accountInfo():Promise<unknown>
  usage():Promise<unknown>
  close():void
}

async function openUsage():Promise<ClaudeUsageSession> {
  const {query}=await import('@anthropic-ai/claude-agent-sdk')
  const input=new PassThrough({objectMode:true})
  const session=query({prompt:input as AsyncIterable<SDKUserMessage>,options:{
    pathToClaudeCodeExecutable:nativeTools().claude, persistSession:false, tools:[], strictMcpConfig:true,
    settingSources:['user'],settings:{disableAllHooks:true},plugins:[],skills:[],
  }})
  return {accountInfo:()=>session.accountInfo(),usage:()=>session.usage_EXPERIMENTAL_MAY_CHANGE_DO_NOT_RELY_ON_THIS_API_YET({skipBehaviors:true}),
    close(){session.close();input.destroy()}}
}

export async function readClaudeUsage(open=openUsage,hold?:HoldUsage):Promise<UsageReading|null> {
  const session=await open()
  const timer=setTimeout(()=>session.close(),12_000)
  let account:string|null=null
  try {
    const info=await session.accountInfo()
    if(!isRecord(info) || typeof info.subscriptionType!=='string' || !info.subscriptionType.trim() ||
      info.apiProvider && info.apiProvider!=='firstParty')return null
    if(typeof info.email!=='string'||!info.email.trim())return reading(null)
    account=accountKey(info.email.trim().toLowerCase(),String(info.organization??''))
    const held=hold?.(account)
    if(held)return held
    const data=await session.usage()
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

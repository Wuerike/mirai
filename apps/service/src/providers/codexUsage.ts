import manifest from '../../package.json'
import {isRecord,type Data} from '@mirai/contracts'
import {launchCodex} from './codex'
import {LineRpc,type AgentLaunch} from './rpc'
import {accountKey,failed,numeric,reading,renewal,windowUsage,type UsageBalance,type UsageWindow,type HoldUsage,type UsageReading} from './usage'

function identity(info:Data) {
  const a=info.account
  if(!isRecord(a)||a.type!=='chatgpt')return undefined
  return typeof a.email==='string' && a.email.trim()?accountKey(a.email.trim().toLowerCase(),String(a.accountId??'')):null
}
function duration(minutes:unknown,fallback:string){
  const n=numeric(minutes)
  if(!n)return fallback
  if(n%1440===0)return n/1440+'d'
  return n%60===0?n/60+'h':n+'min'
}
export async function readCodexUsage(launch:(cwd:string)=>ReturnType<AgentLaunch>|ReturnType<typeof launchCodex>=launchCodex,hold?:HoldUsage):Promise<UsageReading|null>{
  const {child}=await launch(process.cwd())
  const rpc=new LineRpc(child,'Codex',async()=>{},()=>{},false)
  const timer=setTimeout(()=>rpc.close(),12_000)
  let account:string|null|undefined
  try{
    await rpc.request('initialize',{clientInfo:{name:'mirai',version:manifest.version},capabilities:{experimentalApi:true}})
    rpc.notify('initialized')
    const getAccount=async()=>identity(await rpc.request('account/read',{refreshToken:false}))
    account=await getAccount()
    if(account===undefined)return null
    if(!account)return reading(null)
    const held=hold?.(account)
    if(held)return held
    const data=await rpc.request('account/rateLimits/read',{})
    const current=await getAccount()
    if(current===undefined)return null
    if(current!==account)return {...reading(current),status:'mismatch'}
    const windows:UsageWindow[]=[],balances:UsageBalance[]=[]
    const groups=isRecord(data.rateLimitsByLimitId)?Object.entries(data.rateLimitsByLimitId).filter(([,v])=>isRecord(v)):[]
    if(!groups.length && isRecord(data.rateLimits))groups.push(['codex',data.rateLimits])
    for(const [id,limits] of groups){
      if(!isRecord(limits))continue
      const label=typeof limits.limitName==='string'&&limits.limitName.trim()?limits.limitName:id
      const prefix=id==='codex'?'':label+' '
      for(const key of ['primary','secondary']){
        const w=limits[key]
        if(isRecord(w))windows.push(...windowUsage(prefix+duration(w.windowDurationMins,key),w.usedPercent,w.resetsAt))
      }
      const monthly=limits.individualLimit
      if(isRecord(monthly)&&typeof monthly.remainingPercent==='number')windows.push(...windowUsage(prefix+'1mo',100-monthly.remainingPercent,monthly.resetsAt))
      const c=limits.credits
      if(isRecord(c)){
        const value=c.unlimited===true?'∞':c.hasCredits===true?numeric(c.balance):undefined
        if(value!==undefined)balances.push({label:id==='codex'?'Codex':label,unit:'credits',value})
      }
    }
    const resets=data.rateLimitResetCredits
    if(isRecord(resets)&&typeof resets.availableCount==='number')balances.push({label:'Resets',labelKind:'resets',unit:'credits',value:resets.availableCount,...renewal(resets.nextExpiresAt)})
    return reading(account,windows,balances)
  }catch{return account?failed(account):null}
  finally{clearTimeout(timer);rpc.close()}
}

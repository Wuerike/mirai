import {isRecord} from '@mirai/contracts'
import {homedir} from 'node:os'
import type {AgentEnvironment} from './inventory'
import {resolveAgentProgram,runAgentProgram} from './program'
import {accountKey,numeric,reading,renewal,windowUsage,type UsageBalance,type UsageWindow} from './usage'

export function antigravityUsage(data:unknown,account:string){
  const windows:UsageWindow[]=[],balances:UsageBalance[]=[]
  function visit(row:unknown,parent=''){
    if(Array.isArray(row)){for(const item of row)visit(item,parent);return}
    if(!isRecord(row))return
    const name=[row.group_name,row.display_name,row.name,row.label,row.limit].find(v=>typeof v==='string'&&v.trim())
    const label=[parent,name].filter(Boolean).join(' · ')||'Antigravity'
    const fraction=numeric(row.remaining_fraction)
    const amount=numeric(row.remaining_amount)
    const seconds=numeric(row.reset_in_seconds)
    const reset=row.reset_time??(seconds!==undefined?Date.now()+seconds*1000:undefined)
    if(fraction!==undefined&&fraction>=0&&fraction<=1)windows.push(...windowUsage(label,100-fraction*100,reset))
    else if(amount!==undefined&&amount>=0)balances.push({label,value:amount,unit:'',...renewal(reset)})
    for(const key of ['usage','quota','quotas','quota_buckets','buckets','limits','groups','quota_resets'])
      if(row[key])visit(row[key],name?label:parent)
  }
  visit(data)
  return reading(account,windows,balances)
}

export async function readAntigravityUsage(env?:AgentEnvironment){
  const program=await resolveAgentProgram('antigravity',env?.cwd??homedir(),env?.env)
  const status=await runAgentProgram(program,['login','--status'])
  const json=await runAgentProgram(program,['usage','--json'])
  return antigravityUsage(JSON.parse(json),accountKey(status))
}

import {spawn} from 'node:child_process'
import {appendFileSync,existsSync,readFileSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {setTimeout as delay} from 'node:timers/promises'
import {readClaudeUsage} from '../../service/src/providers/claudeUsage.ts'
import {readCodexUsage} from '../../service/src/providers/codexUsage.ts'
import {readCopilotUsage} from '../../service/src/providers/copilotUsage.ts'
import {readOpenCodeUsage} from '../../service/src/providers/opencodeUsage.ts'

export function usageFixtures(dir,mode){
  const absent=async()=>null
  if(!mode.startsWith('usage'))return {claude:absent,codex:absent,copilot:absent,opencode:absent}
  const state=()=>existsSync(join(dir,'usage-state'))?readFileSync(join(dir,'usage-state'),'utf8'):'initial'
  const account=()=>({isAuthenticated:true,login:state().startsWith('second-')?'segunda-conta':'fixture',host:'https://github.com'})
  const sources={
    claude:()=>readClaudeUsage(async()=>({
      accountInfo:async()=>state()==='none'?{}:{subscriptionType:'pro',email:state()==='mismatch'?undefined:state().startsWith('second-')?'second@example.invalid':'fixture@example.invalid'},
      usage:async()=>{
        const current=state()
        if(current==='failed'||current==='second-failed')throw Error('offline')
        if(current==='enterprise')return {rate_limits_available:true,rate_limits:{
          extra_usage:{is_enabled:true,monthly_limit:50000,used_credits:32855,utilization:65.71},
        }}
        const utilization={new:92,'threshold-79':79,'threshold-80':80,'threshold-81':81}[current]??87
        return {rate_limits_available:true,rate_limits:{five_hour:{utilization:19,resets_at:'2031-03-01T12:00:00Z'},
          seven_day:{utilization,resets_at:'2031-03-07T12:00:00Z'}}}
      },close(){},
    })),
    codex:async()=>{
      if(mode==='usage-slow')while(!existsSync(join(dir,'usage-release')))await delay(25)
      return readCodexUsage(cwd=>({cwd,child:spawn(process.execPath,[resolve('apps/desktop/test/usage-codex.mjs'),state()],{cwd,stdio:'pipe'})}))
    },
    copilot:()=>readCopilotUsage(async()=>({
      start:async()=>{},active:async()=>({...account(),isAuthenticated:state()!=='none'}),
      live:async()=>{
        if(state()==='second-cache')throw Error('offline')
        return {identity:{...account(),login:state()==='mismatch'?'other':account().login},data:{
          quotaSnapshots:{premium_interactions:{quota_remaining:state()==='fractional'?0.00000001:0,tokenBasedBilling:true}}}}
      },
      cached:async()=>state()==='second-cache'?{host:account().host,user:{login:account().login,
        quota_snapshots:{premium_interactions:{quota_remaining:7,token_based_billing:true}}}}:{user:null},close:async()=>{},
    })),
    opencode:()=>readOpenCodeUsage(async()=>null),
  }
  if(mode!=='usage-inventory')return sources
  return Object.fromEntries(Object.entries(sources).map(([provider,source])=>[provider,async(_hold,environment)=>{
    const file=join(dir,'usage-requests.jsonl')
    const log=state=>appendFileSync(file,JSON.stringify({provider,environmentId:environment?.id,state})+'\n')
    log('requested')
    while(existsSync(join(dir,'usage-block-'+provider)))await delay(25)
    const reply=await source()
    log('returned')
    return reply
  }]))
}

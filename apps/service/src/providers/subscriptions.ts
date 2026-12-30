import {readAntigravityUsage} from './antigravityUsage'
import type {ProviderName,SubscriptionUsage} from '@mirai/contracts'
import {openClaudeUsage,readClaudeUsage} from './claudeUsage'
import {launchCodex} from './codex'
import {readCodexUsage} from './codexUsage'
import {openCopilotUsage,readCopilotUsage} from './copilotUsage'
import {readOpenCodeUsage} from './opencodeUsage'
import {failed,type HoldUsage,type UsageReading} from './usage'
import type {AgentEnvironment} from './inventory'
import {resolveAgentProgram} from './program'

export type UsageSources=Record<ProviderName,(hold?:HoldUsage,environment?:AgentEnvironment)=>Promise<UsageReading|null>>
const defaultSources:UsageSources={
  antigravity:(_,env)=>readAntigravityUsage(env),
  claude:(hold,env)=>readClaudeUsage(env?()=>openClaudeUsage(()=>resolveAgentProgram('claude',env.cwd,env.env)):undefined,hold),
  codex:(hold,env)=>readCodexUsage(env?()=>launchCodex(env.cwd,env.env):undefined,hold),
  opencode:(hold,env)=>readOpenCodeUsage(undefined,undefined,hold,env?.cwd),
  copilot:(hold,env)=>readCopilotUsage(env?()=>openCopilotUsage(()=>resolveAgentProgram('copilot',env.cwd,env.env)):undefined,hold),
}
interface Entry {raw:UsageReading;view:SubscriptionUsage|null}
export class Subscriptions {
  private entries=new Map<string,Entry>()
  private pending=new Map<string,Promise<SubscriptionUsage|null>>()
  constructor(private sources:UsageSources=defaultSources){}
  read(provider:ProviderName,environment?:AgentEnvironment){
    const key=JSON.stringify([environment?.id,provider])
    const pending=this.pending.get(key)
    if(pending)return pending
    const job=this.refresh(key,provider,environment).finally(()=>this.pending.delete(key))
    this.pending.set(key,job)
    return job
  }
  private async refresh(key:string,provider:ProviderName,environment?:AgentEnvironment):Promise<SubscriptionUsage|null>{
    const last=this.entries.get(key)
    // Verify the configured account before suppressing a call for Retry-After.
    const hold=(account:string)=>last?.raw.account===account && (last.raw.retryAt??0)>Date.now()?last.raw:undefined
    let raw:UsageReading|null
    // A stalled provider cannot keep subsequent refreshes attached forever.
    // Only the winning read may publish a snapshot or alter the account cache.
    let timeout:ReturnType<typeof setTimeout>|undefined
    try{
      raw=await Promise.race([this.sources[provider](hold,environment),new Promise<UsageReading>(resolve=>{
        timeout=setTimeout(()=>resolve(failed(null)),15000)
      })])
    }catch{raw=failed(null)}
    finally{clearTimeout(timeout)}
    if(!raw){
      this.entries.delete(key)
      return null
    }
    if(last && raw===last.raw)return last.view
    const same=!!raw.account && raw.account===last?.raw.account
    let view:SubscriptionUsage
    if(raw.status==='failed' && same && last?.view?.summary){
      view={...last.view,status:'stale'}
    }else{
      const valid=raw.status==='available' && !!raw.account
      const windows=valid?raw.windows:[],balances=valid?raw.balances:[]
      const peak=windows.reduce<(typeof windows)[number]|null>((max,row)=>!max||row.percent>max.percent?row:max,null)
      view={provider,...(valid && raw.publicName?{publicName:raw.publicName}:{}),status:valid?(raw.cached?'stale':'available'):'unavailable',updatedAt:valid?(raw.cached?null:Date.now()):null,
        windows,balances,summary:peak??balances[0]??null}
    }
    this.entries.set(key,{raw,view})
    return view
  }
}

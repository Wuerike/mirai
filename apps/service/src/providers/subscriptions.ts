import type {ProviderName,SubscriptionUsage} from '@mirai/contracts'
import {readClaudeUsage} from './claudeUsage'
import {readCodexUsage} from './codexUsage'
import {readCopilotUsage} from './copilotUsage'
import {readOpenCodeUsage} from './opencodeUsage'
import {reading,type UsageReader,type UsageReading} from './usage'

export type UsageSources=Record<ProviderName,UsageReader>
const defaultSources:UsageSources={
  claude:hold=>readClaudeUsage(undefined,hold),codex:hold=>readCodexUsage(undefined,hold),
  opencode:hold=>readOpenCodeUsage(undefined,undefined,hold),copilot:hold=>readCopilotUsage(undefined,hold),
}
interface Entry {raw:UsageReading;view:SubscriptionUsage|null}
export class Subscriptions {
  private entries=new Map<ProviderName,Entry>()
  private pending=new Map<ProviderName,Promise<SubscriptionUsage|null>>()
  constructor(private sources:UsageSources=defaultSources){}
  read(provider:ProviderName){
    const pending=this.pending.get(provider)
    if(pending)return pending
    const job=this.refresh(provider).finally(()=>this.pending.delete(provider))
    this.pending.set(provider,job)
    return job
  }
  private async refresh(provider:ProviderName):Promise<SubscriptionUsage|null>{
    const last=this.entries.get(provider)
    // Verify the configured account before suppressing a call for Retry-After.
    const hold=(account:string)=>last?.raw.account===account && (last.raw.retryAt??0)>Date.now()?last.raw:undefined
    let raw:UsageReading|null
    try{raw=await this.sources[provider](hold)}
    catch{raw=last?.view?reading(null):null}
    if(!raw){
      this.entries.delete(provider)
      return null
    }
    if(last && raw===last.raw)return last.view
    const same=!!raw.account && raw.account===last?.raw.account
    if(raw.unconfirmed && !(same && last?.view)){
      this.entries.set(provider,{raw,view:null})
      return null
    }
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
    this.entries.set(provider,{raw,view})
    return view
  }
}

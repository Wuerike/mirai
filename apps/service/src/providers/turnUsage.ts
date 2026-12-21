import {isRecord} from '@mirai/contracts'
import type {Usage} from './translate'

// Standard USD per million tokens, input / cache read / output / optional 5-minute cache write.
// https://developers.openai.com/api/docs/models/ (model pricing, December 2026)
// https://platform.claude.com/docs/en/about-claude/pricing
type Rates=[input:number,read:number,output:number,write?:number]
const prices=new Map<string,Rates>([
  ['claude-opus-5-5',[4,.2,20,5]],
  ['claude-sonnet-5-5',[2,.1,10,2.5]],
  ['claude-sonnet-4-5',[3,.3,15,3.75]],
  ['claude-sonnet-4-6',[3,.3,15,3.75]],
  ['claude-haiku-4-5',[1,.1,5,1.25]],
  ['claude-opus-4-5',[5,.5,25,6.25]],
  ['claude-opus-4-6',[5,.5,25,6.25]],
  ['claude-opus-4-7',[5,.5,25,6.25]],
  ['gpt-5.5',[5,.5,30]],
  ['gpt-5.4',[2.5,.25,15]],
  ['gpt-5.4-mini',[.75,.075,4.5]],
  ['gpt-5.3-codex',[1.75,.175,14]],
  ['gpt-5.2-codex',[1.75,.175,14]],
])

function count(value:unknown):value is number{
  return typeof value==='number'&&Number.isSafeInteger(value)&&value>=0
}

// ACP reports uncached input separately. Reasoning is already in Codex output.
export function promptUsage(raw:unknown,model?:string):Usage|undefined{
  if(!isRecord(raw))return
  const {inputTokens,outputTokens,cachedReadTokens=0,cachedWriteTokens=0}=raw
  if(!count(inputTokens)||!count(outputTokens)||!count(cachedReadTokens)||!count(cachedWriteTokens))return
  const usage:Usage={inputTokens:inputTokens+cachedReadTokens+cachedWriteTokens,outputTokens,cachedReadTokens,cachedWriteTokens}
  // OpenCode qualifies model IDs with a provider. Copilot uses dotted Claude versions.
  const id=model?.toLowerCase().replace(/^(?:anthropic|openai|github-copilot|opencode)\//,'')
    .replace(/^(claude-\w+-[45])\.(\d+)$/, '$1-$2')
    .replace(/^(claude-\w+-[45]-\d+)-\d{8}$/, '$1')
  const rates=id&&prices.get(id)
  if(rates&&(!cachedWriteTokens||rates[3]!==undefined)){
    const [input,read,output,write=0]=rates
    usage.costUsd=(inputTokens*input+cachedReadTokens*read+outputTokens*output+cachedWriteTokens*write)/1e6
  }
  return usage
}

// ACP usage_update.cost is cumulative. Commit only the last reading per turn.
export class UsageMeter {
  private previous=0
  finish(amount:number|undefined){
    if(amount===undefined||!Number.isFinite(amount)||amount<0)return
    const delta=amount>=this.previous?amount-this.previous:amount
    this.previous=amount
    return delta
  }
}

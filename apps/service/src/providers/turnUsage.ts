import {isRecord} from '@mirai/contracts'
import type {Usage} from './translate'

// Standard USD per million tokens, input / cache read / output.
// https://developers.openai.com/api/docs/models/ (model pricing, December 2026)
const prices=new Map<string,number[]>([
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
export function promptUsage(raw:unknown,codexModel?:string):Usage|undefined{
  if(!isRecord(raw))return
  const {inputTokens,outputTokens,cachedReadTokens=0,cachedWriteTokens=0}=raw
  if(!count(inputTokens)||!count(outputTokens)||!count(cachedReadTokens)||!count(cachedWriteTokens))return
  const usage:Usage={inputTokens:inputTokens+cachedReadTokens+cachedWriteTokens,outputTokens,cachedReadTokens,cachedWriteTokens}
  const rates=codexModel&&prices.get(codexModel)
  if(rates&&!cachedWriteTokens){
    const [input,read,output]=rates
    usage.costUsd=(inputTokens*input+cachedReadTokens*read+outputTokens*output)/1e6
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

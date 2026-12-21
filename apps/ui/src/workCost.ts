import {t} from './settings/text'
import {formats} from './ui/format'

export interface WorkCost {usd?:number; partial:boolean; apiEstimate?:boolean}

export function addCost(total:WorkCost|undefined,entry:WorkCost):WorkCost{
  return {
    usd:entry.usd===undefined?total?.usd:(total?.usd??0)+entry.usd,
    ...(total?.apiEstimate||entry.apiEstimate?{apiEstimate:true}:{}),
    partial:!!total?.partial||entry.partial,
  }
}

export function costLabel(cost?:WorkCost){
  if(cost?.usd===undefined)return '--'
  const {money}=formats()
  const amount=cost.usd>0&&cost.usd<.01?'< USD '+money.format(.01):'≈ USD '+money.format(cost.usd)
  return amount+(cost.apiEstimate?' · '+t('apiEstimate'):'')+(cost.partial?' · '+t('partialCost'):'')
}

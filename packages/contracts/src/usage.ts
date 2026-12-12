import type {ProviderName} from './protocol'
export interface UsageWindow {label:string; percent:number; resetsAt?:number}
export interface UsageBalance {label:string; value:number|'∞'; unit:string; resetsAt?:number}
export interface SubscriptionUsage {
  provider:ProviderName
  status:'available'|'unavailable'|'stale'
  updatedAt:number|null
  windows:UsageWindow[]
  balances:UsageBalance[]
  summary:UsageWindow|UsageBalance|null
}

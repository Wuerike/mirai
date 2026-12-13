import {createHmac, randomBytes} from 'node:crypto'

import type {UsageWindow,UsageBalance} from '@mirai/contracts'
export type {UsageWindow,UsageBalance} from '@mirai/contracts'
export interface UsageReading {
  account:string | null
  publicName?:string
  status:'available' | 'unavailable' | 'failed' | 'mismatch'
  windows:UsageWindow[]
  balances:UsageBalance[]
  retryAt?:number
  cached?:boolean
  unconfirmed?:boolean
}
export type HoldUsage=(account:string)=>UsageReading|undefined
export type UsageReader = (hold?:HoldUsage) => Promise<UsageReading | null>

// Account equality is needed only inside this service process. The key stays private even when an adapter separately verifies a public login.
const salt=randomBytes(32)
export function accountKey(...identity:string[]) {
  return createHmac('sha256',salt).update(JSON.stringify(identity)).digest('hex')
}
export function numeric(value:unknown):number | undefined {
  if(typeof value!=='number' && (typeof value!=='string' || !value.trim()))return undefined
  const n=Number(value)
  return Number.isFinite(n) ? n : undefined
}
export function renewal(raw:unknown):{resetsAt?:number} {
  const n=numeric(raw)
  const time=n!==undefined ? (n<1e10?n*1000:n) : typeof raw==='string'?Date.parse(raw):NaN
  return Number.isFinite(time) && time>0 && time<=8.64e15 ? {resetsAt:time} : {}
}
export function windowUsage(label:string,raw:unknown,reset?:unknown):UsageWindow[] {
  const percent=numeric(raw)
  return percent===undefined || percent<0 ? [] : [{label,percent,...renewal(reset)}]
}
export function reading(account:string|null,windows:UsageWindow[]=[],balances:UsageBalance[]=[]):UsageReading {
  return {account,status:account && (windows.length || balances.length) ? 'available':'unavailable',windows,balances}
}
export function failed(account:string|null):UsageReading {
  return {...reading(account),status:'failed'}
}

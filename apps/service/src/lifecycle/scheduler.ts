import { command,type Command } from '@mirai/contracts'
import type { Store } from '../storage/database'
import { candidates,impediment } from './eligibility'
import { removeTrees } from './remove'

const day=86400000
const managers=new WeakMap<Store,CleanupScheduler>()
export function cleanupPolicy(store:Store) {
  store.sql.exec('CREATE TABLE IF NOT EXISTS cleanup_policy (singleton INTEGER PRIMARY KEY CHECK(singleton=1),days INTEGER NOT NULL)')
  const days=store.sql.prepare('SELECT days FROM cleanup_policy WHERE singleton=1').get()?.days
  return {days:days===undefined ? null : Number(days)}
}
export function setPolicy(store:Store,req:Command) {
  cleanupPolicy(store)
  const days=req.payload.days
  if (days!==null && (typeof days!=='number' || !Number.isSafeInteger(days*day) || !Number.isInteger(days) || days<1))
    throw Error('Informe um prazo positivo em dias inteiros')
  const result=store.once(req,()=>{
    if(days===null) store.sql.exec('DELETE FROM cleanup_policy')
    else store.sql.prepare('INSERT OR REPLACE INTO cleanup_policy VALUES(1,?)').run(days)
    store.append(req,'cleanup.policy',{days})
    return {days}
  })
  managers.get(store)?.refresh()
  return result
}

export class CleanupScheduler {
  private clients=0
  private timer?:ReturnType<typeof setTimeout>
  constructor(private store:Store) {managers.set(store,this)}

  attach() {
    if (++this.clients===1) this.refresh()
    return ()=>{
      if (!--this.clients) {clearTimeout(this.timer);this.timer=undefined}
    }
  }
  refresh() {
    if (!this.clients) return
    clearTimeout(this.timer)
    this.timer=setTimeout(()=>this.check(),0)
    this.timer.unref()
  }
  private check() {
    if (!this.clients || !this.store.sql.isOpen) return
    let wait=60000
    try {
      const {days}=cleanupPolicy(this.store)
      if (days===null) return
      const now=Date.now()
      const expired=this.store.sql.prepare(`SELECT DISTINCT a.workspace_id,a.archived_at FROM archived_workspaces a
        JOIN inclusions i USING(workspace_id) WHERE i.state<>'Recolhida'`).all()
      for(const row of expired) {
        const left=Number(row.archived_at)+days*day-now
        if (left>0) {wait=Math.min(wait,left);continue}
        const target={environmentId:this.store.environmentId,workspaceId:String(row.workspace_id)}
        const ids=candidates(this.store,target).filter(item=>!impediment(this.store,item)).map(item=>item.id)
        if(ids.length) removeTrees(this.store,command('cleanup.expired',target,{confirmed:true,worktreeIds:ids}))
      }
    } catch(error) {console.error('Verificação de limpeza pendente',error)}
    finally {
      this.timer=setTimeout(()=>this.check(),wait)
      this.timer.unref()
    }
  }
}

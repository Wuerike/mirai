import { appError } from "@mirai/contracts"
import { command, type Command } from '@mirai/contracts'
import type { Store } from '../storage/database'
import { candidates } from './eligibility'
import { recordDeletionFailure } from './deletionStatus'
import { deleteWorkspace } from './delete'
import { initDeletion } from './removeActivityDisk'
import { inspectExpired } from './remove'

const day=86400000
const managers=new WeakMap<Store,CleanupScheduler>()
export function cleanupPolicy(store:Store) {
  store.sql.exec('CREATE TABLE IF NOT EXISTS cleanup_policy (singleton INTEGER PRIMARY KEY CHECK(singleton=1),days INTEGER NOT NULL)')
  const days=store.sql.prepare('SELECT days FROM cleanup_policy WHERE singleton=1').get()?.days
  return {days:days===undefined ? null : Number(days),inspectionFailed:managers.get(store)?.inspectionFailed??false}
}
export function setPolicy(store:Store,req:Command) {
  cleanupPolicy(store)
  const days=req.payload.days
  if (days!==null && (typeof days!=='number' || !Number.isSafeInteger(days*day) || !Number.isInteger(days) || days<1))
    throw appError('enterAPositiveWholeNumberOfDays')
  const result=store.once(req,()=>{
    if(req.payload.previousDays!==undefined&&cleanupPolicy(store).days!==req.payload.previousDays)
      throw appError('theSelectionChangedReviewThePreview')
    if(days===null) store.sql.exec('DELETE FROM cleanup_policy')
    else store.sql.prepare('INSERT OR REPLACE INTO cleanup_policy VALUES(1,?)').run(days)
    store.append(req,'cleanup.policy',{days})
    return {days}
  })
  managers.get(store)?.refresh()
  return result
}

export class CleanupScheduler {
  inspectionFailed=false
  private clients=0
  private suspended=false
  private timer?:ReturnType<typeof setTimeout>
  constructor(private store:Store) {managers.set(store,this);this.refresh()}

  attach() {
    if (++this.clients===1) this.refresh()
    return ()=>{
      this.clients--
    }
  }
  refresh() {
    clearTimeout(this.timer)
    if(this.suspended)return
    this.timer=setTimeout(()=>this.check(),0)
    this.timer.unref()
  }
  suspend(value:boolean) {
    this.suspended=value
    this.refresh()
  }
  private check() {
    if (!this.store.sql.isOpen || managers.get(this.store)!==this) return
    let wait=60000
    this.inspectionFailed=false
    try {
      initDeletion(this.store)
      const archiveRows=this.store.sql.prepare(`SELECT a.workspace_id,a.generation,a.expires_at,d.step FROM archived_workspaces a
        LEFT JOIN workspace_deletions d ON d.workspace=a.workspace_id WHERE a.expires_at IS NOT NULL OR d.step IS NOT NULL`).all()
      for(const row of archiveRows){
        const left=Number(row.expires_at)-Date.now()
        if(!row.step && left>0){wait=Math.min(wait,left);continue}
        try{deleteWorkspace(this.store,command('workspace.expire',{environmentId:this.store.environmentId,workspaceId:String(row.workspace_id)},{generation:row.generation}))}
        catch{recordDeletionFailure(this.store,String(row.workspace_id),String(row.generation));console.error('Exclusão pendente da atividade')}
      }
      if(!this.clients)return
      const {days}=cleanupPolicy(this.store)
      if (days===null) return
      const now=Date.now()
      const expired=this.store.sql.prepare(`SELECT DISTINCT a.workspace_id,a.archived_at FROM archived_workspaces a
        JOIN inclusions i USING(workspace_id) WHERE i.state<>'Recolhida' AND NOT EXISTS (SELECT 1 FROM workspace_deletions d WHERE d.workspace=a.workspace_id)
        AND (a.expires_at IS NOT NULL OR NOT EXISTS (SELECT 1 FROM events e WHERE e.kind='workspace.archived'
          AND json_extract(e.payload,'$.generation')=a.generation AND json_extract(e.payload,'$.preserveFiles')=1))`).all()
      for(const row of expired) {
        const left=Number(row.archived_at)+days*day-now
        if (left>0) {wait=Math.min(wait,left);continue}
        const target={environmentId:this.store.environmentId,workspaceId:String(row.workspace_id)}
        for(const item of candidates(this.store,target)) inspectExpired(this.store,item)
      }
    } catch {this.inspectionFailed=true;console.error('Verificação de limpeza pendente')}
    finally {
      this.timer=setTimeout(()=>this.check(),wait)
      this.timer.unref()
    }
  }
}

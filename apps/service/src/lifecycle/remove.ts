import { createHash } from 'node:crypto'
import { appError, parseCommand } from "@mirai/contracts"
import { lstatSync } from 'node:fs'
import { command,type Command,type Target } from '@mirai/contracts'
import type { Store } from '../storage/database'
import { deletionProgress } from './deletionStatus'
import { archived, archiveState } from './archive'
import { candidates, checkoutRegistration, impediment, localGit,type Candidate } from './eligibility'

export function initCleanup(store:Store) {
  store.sql.exec(`CREATE TABLE IF NOT EXISTS cleanup_jobs(operation TEXT NOT NULL,tree TEXT NOT NULL,workspace TEXT NOT NULL,
    project TEXT NOT NULL,individual INTEGER NOT NULL,state TEXT NOT NULL,reason TEXT,PRIMARY KEY(operation,tree))`)
}

interface Job {operation:string;tree:string;workspace:string;project:string;individual:number;state:string;reason:string|null}
export function queueCleanup(store:Store,req:Command) {
  initCleanup(store)
  const workspace=req.target.workspaceId ?? '', individual=req.action==='worktree.remove'
  store.once(req,()=>{
    if (req.payload.confirmed!==true) throw appError('confirmRemoval')
    if (deletionProgress(store,workspace,undefined).deleting)throw appError('deletionInProgress')
    if (individual===archived(store,workspace)) throw appError('operationIncompatibleWithActivityState')
    if (individual ? !req.target.projectId || !req.target.worktreeId : req.target.worktreeId || req.target.projectId)
      throw appError('invalidCleanupTarget')
    if(individual&&req.payload.worktreeIds!==undefined&&
      (!Array.isArray(req.payload.worktreeIds)||req.payload.worktreeIds.length!==1||req.payload.worktreeIds[0]!==req.target.worktreeId))
      throw appError('invalidWorktreeSelection')
    const selected=individual ? [req.target.worktreeId] : req.payload.worktreeIds
    if (!Array.isArray(selected) || !selected.every(id=>typeof id==='string')) throw appError('invalidWorktreeSelection')
    if(!selected.length||new Set(selected).size!==selected.length)throw appError('invalidWorktreeSelection')
    if(req.action!=='cleanup.expired'&&(!req.payload.token||req.payload.token!==preview(store,req.target).token))
      throw appError('theSelectionChangedReviewThePreview')
    const items=candidates(store,req.target)
    for (const id of new Set(selected)) {
      const item=items.find(row=>row.id===id)
      if (!item) throw appError('theSelectionChangedReviewThePreview')
      store.sql.prepare("INSERT INTO cleanup_jobs VALUES(?,?,?,?,?,'queued',NULL)").run(req.operationId,item.id,workspace,item.projectId,Number(individual))
    }
    return {accepted:true}
  })
}

function processJob(store:Store,job:Job,restarting:boolean) {
  const target={environmentId:store.environmentId,workspaceId:job.workspace,projectId:job.project,worktreeId:job.tree}
  const req=command('cleanup.step',target,{},job.operation)
  // Commit the intent before Git. A crash after Git but before the final SQLite commit leaves this marker.
  store.sql.prepare("UPDATE cleanup_jobs SET state='removing' WHERE operation=? AND tree=? AND state='queued'").run(job.operation,job.tree)
  store.transaction(()=>{
    const update=store.sql.prepare('UPDATE cleanup_jobs SET state=?,reason=? WHERE operation=? AND tree=?')
    const item=candidates(store,{environmentId:store.environmentId,workspaceId:job.workspace}).find(row=>row.id===job.tree)
    if (!item) {update.run('done',null,job.operation,job.tree);return}
    let reason:string|null=null
    try {
      const alreadyRemoved=job.state==='removing' && item.path && item.branch &&
        !lstatSync(item.path,{throwIfNoEntry:false}) && !checkoutRegistration(item) &&
        localGit(item.clone,'rev-parse','--verify','refs/heads/'+item.branch+'^{commit}').trim()
      if (!alreadyRemoved) {
        // Only reconcile an already completed Git removal after a restart.
        // A pending job cannot stand in for a fresh preview of the file system.
        reason=restarting||!!job.individual===archived(store,job.workspace)?'A prévia de limpeza mudou':impediment(store,item)
        if (!reason && item.path) localGit(item.clone,'worktree','remove','--',item.path)
      }
    } catch {reason='Falha ao remover pelo Git'}
    if (reason) {
      update.run('preserved',reason,job.operation,job.tree)
      if (reason!==job.reason) store.append(req,'worktree.preserved',{reason})
      return
    }
    if (job.individual) {
      store.sql.prepare('DELETE FROM worktree_copies WHERE worktree_id=?').run(job.tree)
      store.sql.prepare('DELETE FROM worktrees WHERE id=?').run(job.tree)
      store.sql.prepare('DELETE FROM inclusions WHERE workspace_id=? AND project_id=?').run(job.workspace,job.project)
    } else {
      store.sql.prepare("UPDATE inclusions SET state='Recolhida' WHERE workspace_id=? AND project_id=?").run(job.workspace,job.project)
    }
    update.run('done',null,job.operation,job.tree)
    store.append(req,'worktree.removed',{branch:item.branch,path:item.path,individual:!!job.individual})
  })
}

export function recoverCleanup(store:Store,operation?:string) {
  const jobs=store.sql.prepare("SELECT * FROM cleanup_jobs WHERE state IN ('queued','removing') AND (? IS NULL OR operation=?) ORDER BY rowid")
    .all(operation ?? null,operation ?? null) as unknown as Job[]
  for(const job of jobs) processJob(store,job,operation===undefined)
}

export function removeTrees(store:Store,req:Command) {
  queueCleanup(store,req)
  recoverCleanup(store,req.operationId)
  return {items:outcomes(store,req.operationId)}
}

function safeReason(reason:unknown){
  return typeof reason==='string'&&reason.startsWith('Falha ao remover pelo Git:')?'Falha ao remover pelo Git':reason
}

function outcomes(store:Store,id:string){
  return store.sql.prepare('SELECT tree AS id,state,reason FROM cleanup_jobs WHERE operation=? ORDER BY rowid').all(id)
    .map(row=>({id:row.id,state:row.state,reason:safeReason(row.reason)}))
}

export function cleanupStatus(store:Store,request:Command){
  const {action,operationId,payload}=request.payload
  if(action!=='worktree.remove'&&action!=='cleanup.confirm')throw appError('invalidOperation')
  const original=parseCommand({...request,action,operationId,payload})
  if(!store.receipt(original))return {status:'missing'}
  const items=outcomes(store,original.operationId)
  if(!items.length||items.some(row=>row.state==='queued'||row.state==='removing'))return {status:'pending'}
  return {status:'completed',items}
}

function automaticOperation(tree:string) { return 'cleanup.expired-'+tree }

export function inspectExpired(store:Store,item:Candidate) {
  initCleanup(store)
  const operation=automaticOperation(item.id)
  const previous=store.sql.prepare('SELECT state,reason FROM cleanup_jobs WHERE operation=? AND tree=?').get(operation,item.id)
  if(previous?.state==='preserved' && previous.reason===impediment(store,item)) return
  const target={environmentId:store.environmentId,workspaceId:item.workspace}
  queueCleanup(store,command('cleanup.expired',target,{confirmed:true,worktreeIds:[item.id]},operation))
  // Retry the same durable job. Keep its previous reason until this check finishes.
  store.sql.prepare("UPDATE cleanup_jobs SET state='queued' WHERE operation=? AND tree=? AND state='preserved'").run(operation,item.id)
  recoverCleanup(store,operation)
}

export function preview(store:Store,target:Target) {
  initCleanup(store)
  const last=store.sql.prepare('SELECT reason FROM cleanup_jobs WHERE operation=? AND tree=?')
  const workspace=target.workspaceId??''
  if(!store.sql.prepare('SELECT 1 FROM workspaces WHERE id=? AND ready=1').get(workspace))throw appError('activityUnavailable')
  const trees=candidates(store,target)
  const items=trees.map(item=>({id:item.id,projectId:item.projectId,name:item.name,path:item.path,
    reason:impediment(store,item),lastAutomaticReason:safeReason(last.get(automaticOperation(item.id),item.id)?.reason??null)}))
  const revisions=trees.map((item,index)=>{
    if(!item.path||items[index].reason)return null
    try{
      const {dev,ino}=lstatSync(item.path,{bigint:true})
      return [String(dev),String(ino),item.branch,localGit(item.path,'rev-parse','--verify','HEAD').trim()]
    }catch{items[index].reason='Não foi possível inspecionar o checkout';return null}
  })
  const token=createHash('sha256').update(JSON.stringify([store.environmentId,workspace,archiveState(store,workspace)?.generation,
    target.projectId,target.worktreeId,items,revisions])).digest('hex')
  return {items,token}
}

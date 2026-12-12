import { appError } from "@mirai/contracts"
import { lstatSync } from 'node:fs'
import { command,type Command,type Target } from '@mirai/contracts'
import type { Store } from '../storage/database'
import { archived } from './archive'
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
    if (individual===archived(store,workspace)) throw appError('operationIncompatibleWithActivityState')
    if (individual ? !req.target.projectId || !req.target.worktreeId : req.target.worktreeId || req.target.projectId)
      throw appError('invalidCleanupTarget')
    const selected=individual ? [req.target.worktreeId] : req.payload.worktreeIds
    if (!Array.isArray(selected) || !selected.every(id=>typeof id==='string')) throw appError('invalidWorktreeSelection')
    const items=candidates(store,req.target)
    for (const id of new Set(selected)) {
      const item=items.find(row=>row.id===id)
      if (!item) throw appError('theSelectionChangedReviewThePreview')
      store.sql.prepare("INSERT INTO cleanup_jobs VALUES(?,?,?,?,?,'queued',NULL)").run(req.operationId,item.id,workspace,item.projectId,Number(individual))
    }
    return {accepted:true}
  })
}

function processJob(store:Store,job:Job) {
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
        reason=impediment(store,item)
        if (!reason && item.path) localGit(item.clone,'worktree','remove','--',item.path)
      }
    } catch(error) {reason='Falha ao remover pelo Git: '+String(error)}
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
  for(const job of jobs) processJob(store,job)
}

export function removeTrees(store:Store,req:Command) {
  queueCleanup(store,req)
  recoverCleanup(store,req.operationId)
  return {items:store.sql.prepare('SELECT tree AS id,state,reason FROM cleanup_jobs WHERE operation=? ORDER BY rowid').all(req.operationId)}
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
  return {items:candidates(store,target).map(item=>({id:item.id,projectId:item.projectId,name:item.name,path:item.path,
    reason:impediment(store,item),lastAutomaticReason:last.get(automaticOperation(item.id),item.id)?.reason ?? null}))}
}

import { access,realpath } from 'node:fs/promises'
import { constants } from 'node:fs'
import { dirname,join } from 'node:path'
import { existingCheckout } from './retry'
import { appError, errorFields, isMessage, type Message } from "@mirai/contracts"
import { randomUUID } from 'node:crypto'
import { isRecord, type Command } from '@mirai/contracts'
import type { Store } from '../storage/database'
import { textField } from '../sessions/chats'

import { archived } from '../lifecycle/archive'
import { cloneBranches } from '../projects/catalog'
import { verifyDirectoryWrite } from '../workspaces/folder'
import { copyManifest } from './copyManifest'
import { createCheckout, checkoutLocation } from './checkout'
import { resolveBase } from './resolveBase'

export function initWorktrees(store:Store) {
  store.sql.exec(`CREATE TABLE IF NOT EXISTS worktrees (
    id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL, project_id TEXT NOT NULL, commit_id TEXT, local_commit TEXT, error TEXT, error_issue TEXT, path TEXT, branch TEXT,
    UNIQUE(workspace_id,project_id), FOREIGN KEY(workspace_id,project_id) REFERENCES inclusions
  );
    CREATE TABLE IF NOT EXISTS project_positions (
      workspace_id TEXT NOT NULL,project_id TEXT NOT NULL,position INTEGER NOT NULL,
      PRIMARY KEY(workspace_id,project_id), FOREIGN KEY(workspace_id,project_id) REFERENCES inclusions ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS worktree_copies (
      worktree_id TEXT NOT NULL REFERENCES worktrees(id),entry TEXT NOT NULL, PRIMARY KEY(worktree_id,entry)
    )`)
}

type SelectedProject = {projectId:string; reference:string}

// Resolve Git references before entering the synchronous SQLite transaction.
export async function validateSelection(store:Store,selection:unknown,workspace?:string) {
  if (!Array.isArray(selection)) throw appError('invalidSelection')
  const included = store.sql.prepare('SELECT 1 FROM inclusions WHERE workspace_id=? AND project_id=?')
  const registered = store.sql.prepare('SELECT name,path FROM projects WHERE id=?')
  const selected=new Map<string,SelectedProject>()
  for (const entry of selection) {
    if (!isRecord(entry)) throw appError('invalidProject')
    const projectId=textField(entry.projectId,'Projeto'), reference=textField(entry.reference,'Referência')
    if(selected.has(projectId) || (workspace && included.get(workspace,projectId)))continue
    const project=registered.get(projectId)
    if(!project)throw appError('unknownProject')
    const {branches,path}=await cloneBranches(project.path)
    if(path!==project.path)throw appError('enterTheGitCloneRoot')
    if(!branches.includes(reference))throw appError('projectBranchUnavailable',project.name,reference)
    selected.set(projectId,{projectId,reference})
  }
  return [...selected.values()]
}

export function insertSelection(store:Store,workspace:string,selection:SelectedProject[]) {
  // Another request may have included a project while Git was running.
  const insert=store.sql.prepare(`INSERT INTO inclusions(workspace_id,project_id,reference) VALUES(?,?,?)
    ON CONFLICT(workspace_id,project_id) DO NOTHING`)
  for(const {projectId,reference} of selection)insert.run(workspace,projectId,reference)
}

export function startPending(store:Store, workspaceId:string, operationId:string) {
  const pending = store.sql.prepare("SELECT project_id FROM inclusions WHERE workspace_id=? AND state='pending'").all(workspaceId)
  for (const row of pending) {
    const projectId = String(row.project_id)
    const id = store.transaction(()=>{
      const claimed = store.sql.prepare("UPDATE inclusions SET state='Preparando' WHERE workspace_id=? AND project_id=? AND state='pending'").run(workspaceId,projectId)
      if (!claimed.changes) return
      const worktreeId = randomUUID()
      store.sql.prepare('INSERT INTO worktrees(id,workspace_id,project_id) VALUES(?,?,?)').run(worktreeId,workspaceId,projectId)
      store.append({operationId,target:{environmentId:store.environmentId,workspaceId,projectId,worktreeId}},'worktree.started',{})
      return worktreeId
    })
    if (id) schedulePreparation(store,id,operationId)
  }
}

const running = new WeakMap<Store,Set<string>>()
function schedulePreparation(store:Store,id:string,operationId:string) {
  let jobs = running.get(store)
  if (!jobs) { jobs = new Set(); running.set(store,jobs) }
  if (jobs.has(id)) return
  jobs.add(id)
  void prepare(store,id,operationId).finally(()=>jobs.delete(id))
}

async function prepare(store:Store,id:string,operationId:string) {
  const row = store.sql.prepare(`SELECT w.*,i.reference,p.path AS clone,p.name,a.path AS workspace_path FROM worktrees w
    JOIN inclusions i USING(workspace_id,project_id) JOIN projects p ON p.id=w.project_id JOIN workspaces a ON a.id=w.workspace_id WHERE w.id=?`).get(id)!
  const target = {environmentId:store.environmentId,workspaceId:String(row.workspace_id),projectId:String(row.project_id),worktreeId:id}
  function setState(state:string,commit:string|null,local:string|null,error:string|null,issue?:Message) {
    if (!store.sql.isOpen) return
    store.transaction(()=>{
      store.sql.prepare('UPDATE worktrees SET commit_id=?,local_commit=?,error=?,error_issue=? WHERE id=?').run(commit,local,error,issue ? JSON.stringify(issue) : null,id)
      store.sql.prepare('UPDATE inclusions SET state=? WHERE workspace_id=? AND project_id=?').run(state,target.workspaceId,target.projectId)
      store.append({target,operationId},'worktree.updated',{state})
    })
  }
  let commit = row.commit_id ? String(row.commit_id) : null
  try {
    if (!commit) {
      const base = await resolveBase(String(row.clone),String(row.reference),id)
      if (!base.commit) {
        const failure=errorFields(base.choices ? appError('chooseBaseRemote',...base.choices) : appError('baseFetchFailed',String(row.reference)))
        setState('AguardaEscolha',null,base.localCommit ?? null,failure.error,failure.issue)
        return
      }
      commit = base.commit
    }
    if (!store.sql.isOpen) return
    setState('Preparando',commit,null,null)
    const workspace = String(row.workspace_path)
    verifyDirectoryWrite(workspace)
    const location = row.path ? {path:String(row.path),branch:String(row.branch)} : checkoutLocation(workspace,String(row.name),id)
    store.sql.prepare('UPDATE worktrees SET path=?,branch=? WHERE id=?').run(location.path,location.branch,id)
    const resuming = await createCheckout(String(row.clone),workspace,location.path,location.branch,commit)
    if (!store.sql.isOpen) return
    verifyDirectoryWrite(location.path)
    store.append({target,operationId},'worktree.checkout',location)
    await copyManifest(store,id,String(row.clone),location.path,commit,resuming)
    setState('Pronta',commit,null,null)
  } catch (err) { const failure=errorFields(err); setState('Falhou',commit,null,failure.error,failure.issue) }
}

export function recoverPreparations(store:Store) {
  for (const w of store.sql.prepare('SELECT id,operation FROM workspaces WHERE ready=1').all()) {
    startPending(store,String(w.id),String(w.operation))
    const pending = store.sql.prepare(`SELECT w.id FROM worktrees w JOIN inclusions i USING(workspace_id,project_id)
      WHERE w.workspace_id=? AND i.state='Preparando'`).all(w.id)
    for (const row of pending) schedulePreparation(store,String(row.id),String(w.operation))
  }
}

export function retryPreparation(store:Store,req:Command) {
  const result = store.once(req,()=>{
    const workspace = textField(req.target.workspaceId,'Atividade')
    if (archived(store,workspace)) throw appError('activityArchived')
    const project = textField(req.target.projectId,'Projeto')
    const row = store.sql.prepare(`SELECT w.*,i.state,i.reference FROM worktrees w JOIN inclusions i USING(workspace_id,project_id)
      WHERE w.workspace_id=? AND w.project_id=?`).get(workspace,project)
    if (req.target.worktreeId && req.target.worktreeId!==row?.id) throw appError('worktreeBelongsToAnotherProject')
    if (!row || !['AguardaEscolha','Falhou'].includes(String(row.state))) throw appError('projectIsNotAwaitingRetry')
    if(req.payload.expectedState!==undefined&&(req.payload.expectedState!==row.state||req.payload.expectedReference!==row.reference))
      throw appError('theActivityProjectsChangedRefreshTheList')
    const issue:Message|null=row.error_issue?JSON.parse(String(row.error_issue)):null
    if (issue?.code==='chooseBaseRemote') {
      const remote=textField(req.payload.remote,'Referência')
      if(!issue.args.includes(remote))throw appError('refUnavailable',remote)
      const ref='refs/remotes/'+remote+'/'+String(row.reference).replace(/^refs\/heads\//,'')
      store.sql.prepare('UPDATE inclusions SET reference=? WHERE workspace_id=? AND project_id=?').run(ref,workspace,project)
    }
    if (req.action==='worktree.useLocal') {
      if (row.state!=='AguardaEscolha' || !row.local_commit || row.local_commit!==req.payload.commit) throw appError('commitDiffersFromTheAvailableChoice')
      store.sql.prepare('UPDATE worktrees SET commit_id=local_commit WHERE id=?').run(row.id)
    }
    store.sql.prepare('UPDATE worktrees SET error=NULL,error_issue=NULL,local_commit=NULL WHERE id=?').run(row.id)
    store.sql.prepare("UPDATE inclusions SET state='Preparando' WHERE workspace_id=? AND project_id=?").run(workspace,project)
    store.append(req,'worktree.updated',{state:'Preparando'})
    return {id:row.id}
  })
  const state = store.sql.prepare('SELECT i.state FROM worktrees w JOIN inclusions i USING(workspace_id,project_id) WHERE w.id=?').get(String(result.id))
  if (state?.state==='Preparando') schedulePreparation(store,String(result.id),req.operationId)
  return result
}

export function listWorkspaceProjects(store:Store,req:Command) {
  const workspace = textField(req.target.workspaceId,'Atividade')
  const projects = store.sql.prepare(`SELECT i.project_id AS projectId,w.id AS worktreeId,p.name,i.reference,i.state,
    w.path,w.branch,w.commit_id AS "commit",w.local_commit AS localCommit,w.error,w.error_issue
    FROM inclusions i JOIN projects p ON p.id=i.project_id LEFT JOIN worktrees w USING(workspace_id,project_id)
    LEFT JOIN project_positions o USING(workspace_id,project_id)
    WHERE i.workspace_id=? ORDER BY o.position IS NULL,o.position,i.rowid`).all(workspace)
  return {projects:projects.map(({error_issue,...project})=>{
    let issue:unknown
    if(error_issue)try{issue=JSON.parse(String(error_issue))}catch{/* A damaged diagnostic must not hide the other projects. */}
    return {...project,projectId:project.projectId,...(isMessage(issue)?{issue}:{})}
  })}
}

export async function inspectWorkspaceProjects(store:Store,req:Command){
  const workspace=textField(req.target.workspaceId,'Atividade')
  const root=store.sql.prepare('SELECT path FROM workspaces WHERE id=? AND ready=1').get(workspace)?.path
  if(typeof root!=='string')throw appError('activityUnavailable')
  const parent=join(root,'worktrees')
  const {projects}=listWorkspaceProjects(store,req)
  const clones=store.sql.prepare('SELECT path FROM projects WHERE id=?')
  const rows:Array<Record<string,unknown> & {checkoutIssue?:Message}>=projects.map(project=>({...project,error:null}))
  const snapshots=rows.map(row=>clones.get(String(row.projectId))?.path)
  let cursor=0
  async function inspect(){
    while(cursor<rows.length){
      const index=cursor++,row=rows[index],clone=snapshots[index]
      if(row.state!=='Pronta')continue
      try{
        const {path,branch}=row
        if(typeof path!=='string'||typeof clone!=='string'||!row.commit)throw appError('checkoutUnavailableInThisActivity')
        if(dirname(path)!==parent||await realpath(path)!==path)throw appError('checkoutOutsideTheActivity')
        await access(path,constants.R_OK|constants.X_OK)
        if(typeof branch==='string'&&!await existingCheckout(clone,path,branch))throw appError('checkoutUnavailableInThisActivity')
      }catch(error){
        const code=errorFields(error).issue?.code
        row.checkoutIssue=appError(code==='checkoutOutsideTheActivity'||code==='checkoutDoesNotBelongToTheProject'||
          code==='theWorktreeBranchChanged'?code:'checkoutUnavailableInThisActivity').issue
      }
    }
  }
  await Promise.all(Array.from({length:Math.min(rows.length,4)},inspect))
  return {projects:rows}
}

export async function addProjects(store:Store,req:Command) {
  const workspace = textField(req.target.workspaceId,'Atividade')
  function checkWorkspace() {
    if (archived(store,workspace)) throw appError('activityArchived')
    if (!store.sql.prepare('SELECT id FROM workspaces WHERE id=? AND ready=1').get(workspace)) throw appError('unknownActivity')
  }
  const previous=store.receipt(req)
  if(!previous)checkWorkspace()
  const selection=previous ? [] : await validateSelection(store,req.payload.selection,workspace)
  const result = store.once(req,()=>{
    checkWorkspace()
    insertSelection(store,workspace,selection)
    return {workspaceId:workspace}
  })
  startPending(store,workspace,req.operationId)
  return result
}

export function reorderProjects(store: Store, req: Command) {
  const workspace = textField(req.target.workspaceId, 'Atividade')
  return store.once(req, () => {
    if (archived(store, workspace)) throw appError('activityArchived')
    const ids = req.payload.projectIds
    const before=listWorkspaceProjects(store,req).projects.map(row=>row.projectId)
    const expected=req.payload.previousProjectIds
    if(expected!==undefined&&(!Array.isArray(expected)||expected.length!==before.length||
      expected.some((id,index)=>id!==before[index])))throw appError('theActivityProjectsChangedRefreshTheList')
    const current=new Set(before)
    if (!Array.isArray(ids) || ids.length !== current.size || !ids.every(id => current.delete(id)))
      throw appError('theActivityProjectsChangedRefreshTheList')
    const save = store.sql.prepare(`INSERT INTO project_positions VALUES(?,?,?)
      ON CONFLICT(workspace_id,project_id) DO UPDATE SET position=excluded.position`)
    for (const [position,id] of ids.entries()) save.run(workspace, id, position)
    store.append(req, 'worktree.reordered', {})
    return {projectIds: ids}
  })
}

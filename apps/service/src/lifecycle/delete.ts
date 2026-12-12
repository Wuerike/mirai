import { appError } from "@mirai/contracts"
import { command, type Command } from '@mirai/contracts'
import type { Store } from '../storage/database'
import { archiveState } from './archive'
import { adoptLegacyFolder, initDeletion, removeActivityDisk } from './removeActivityDisk'

export function deleteWorkspace(store:Store,req:Command) {
  const id=req.target.workspaceId, generation=req.payload.generation
  if(!id || typeof generation!=='string')throw appError('selectTheArchiveToDelete')
  initDeletion(store)
  store.sql.exec(`CREATE TABLE IF NOT EXISTS deleted_workspaces(workspace TEXT PRIMARY KEY,generation TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS retired_operations(id TEXT PRIMARY KEY)`)
  if(store.sql.prepare('SELECT 1 FROM deleted_workspaces WHERE workspace=? AND generation=?').get(id,generation))return {deleted:true}
  if(archiveState(store,id)?.generation!==generation)throw appError('archiveStateChanged')
  adoptLegacyFolder(store,id)
  removeActivityDisk(store,id,generation)
  store.transaction(()=>{
    const sql=store.sql
    const sessions='SELECT id FROM chat_sessions WHERE workspace=?1'
    const jobs='SELECT id FROM assignments WHERE session_id IN ('+sessions+')'
    const conversations='SELECT conversation FROM chat_sessions WHERE workspace=?1 UNION SELECT conversation FROM previous_conversations WHERE session_id IN ('+sessions+')'
    const run=(statement:string)=>sql.prepare(statement).run({'1':id})
    for(const table of ['history_consent','pending_questions'])run('DELETE FROM '+table+' WHERE conversation IN ('+conversations+')')
    run('DELETE FROM previous_conversations WHERE session_id IN ('+sessions+')')
    run('DELETE FROM navigation WHERE workspace_id=?1')
    for(const table of ['edit_conflicts','edit_authorizations','write_reservations'])run('DELETE FROM '+table+' WHERE job IN ('+jobs+')')
    run('DELETE FROM assignments WHERE session_id IN ('+sessions+')')
    run("DELETE FROM chat_deliveries WHERE json_extract(origin,'$.workspaceId')=?1 OR json_extract(target,'$.workspaceId')=?1")
    run('DELETE FROM chat_sessions WHERE workspace=?1')
    run('DELETE FROM worktree_copies WHERE worktree_id IN (SELECT id FROM worktrees WHERE workspace_id=?1)')
    for(const table of ['worktrees','inclusions','archived_workspaces'])run('DELETE FROM '+table+' WHERE workspace_id=?1')
    for(const table of ['cleanup_jobs','deleted_checkouts','activity_memory','workspace_ownership','workspace_deletions']){
      if(sql.prepare('SELECT 1 FROM sqlite_master WHERE name=?').get(table))run('DELETE FROM '+table+' WHERE workspace=?1')
    }
    // Scope by structured identifiers. Free text in another activity can mention this ID.
    const references=(column:string)=>"EXISTS (SELECT 1 FROM json_tree("+column+") WHERE key='workspaceId' AND atom=?1)"
    run(`INSERT OR IGNORE INTO retired_operations SELECT id FROM operations WHERE id=(SELECT operation FROM workspaces WHERE id=?1)
      OR ${references('request')} OR ${references('result')}`)
    sql.exec('DELETE FROM operations WHERE id IN (SELECT id FROM retired_operations)')
    run(`DELETE FROM events WHERE json_extract(target,'$.workspaceId')=?1 OR ${references('payload')}`)
    run('DELETE FROM workspaces WHERE id=?1')
    sql.prepare('INSERT INTO deleted_workspaces VALUES(?,?)').run(id,generation)
    store.append(command('workspace.deleted',{environmentId:store.environmentId,workspaceId:id}),'workspace.deleted',{})
  })
  return {deleted:true}
}

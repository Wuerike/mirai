import { appError, isUntitledDraftPath, untitledContentTitle, untitledDraftPath, type WorkspaceTab } from "@mirai/contracts"
import { createHash } from 'node:crypto'
import type { Target } from '@mirai/contracts'
import { openTerminals } from '../environment/terminal'
import { openFilePaths } from '../files/use'
import type { Store } from '../storage/database'
import { candidates, checkoutRegistration, localGit, uncheckedPaths } from './eligibility'

export interface ArchiveIssue { kind:'file'|'draft'|'change'|'branch'|'terminal'|'inspection'|'unchecked'; name:string; project?:string }

export function archivePreview(store:Store,target:Target,preserveFiles=false) {
  const id=target.workspaceId ?? ''
  if(!store.sql.prepare('SELECT 1 FROM workspaces WHERE id=? AND ready=1').get(id))throw appError('activityUnavailable')
  const issues:ArchiveIssue[]=[]
  const table=(name:string)=>store.sql.prepare('SELECT 1 FROM sqlite_master WHERE type=\'table\' AND name=?').get(name)
  const untitled=new Map<string,number>()
  if(table('workspace_tabs')){
    const tabs=store.sql.prepare('SELECT tabs FROM workspace_tabs WHERE workspace_id=?').get(id)
    for(const tab of JSON.parse(String(tabs?.tabs ?? '[]')) as WorkspaceTab[]){
      if(tab.kind==='file')issues.push({kind:'file',name:tab.path,project:tab.target.worktreeId})
      if(tab.kind==='untitled')untitled.set(untitledDraftPath(tab.id),tab.number)
    }
  }
  if(table('file_drafts')){
    for(const draft of store.sql.prepare("SELECT path,worktree_id,CASE WHEN path LIKE '../untitled/%' THEN substr(content,1,400) END AS content FROM file_drafts WHERE workspace_id=? AND content IS NOT NULL").all(id))
      issues.push({kind:'draft',name:isUntitledDraftPath(String(draft.path)) ? untitledContentTitle(String(draft.content))||'Untitled-'+(untitled.get(String(draft.path))??1) : String(draft.path),project:String(draft.worktree_id) || undefined})
  }
  const projects=candidates(store,target)
  for(const item of projects){
    for(const name of openFilePaths(store,item.id))issues.push({kind:'file',name,project:item.id})
    if(!item.path && ['Falhou','AguardaEscolha'].includes(item.state))continue
    // The registered root may belong to someone else now. Only read the profile.
    if(preserveFiles){issues.push({kind:'inspection',name:item.name,project:item.id});continue}
    try{
      if(!item.path || !checkoutRegistration(item)?.includes('branch refs/heads/'+item.branch))throw appError('checkoutUnavailable')
      for(const name of uncheckedPaths(item.path))issues.push({kind:'unchecked',name,project:item.id})
      const status=localGit(item.path,'-c','core.fsmonitor=false','-c','core.untrackedCache=false','status','--porcelain=v1','--no-renames','-z','--untracked-files=all','--ignore-submodules=none','--ignored')
      for(const entry of status.split('\0').filter(Boolean))issues.push({kind:'change',name:entry.slice(3),project:item.id})
      const row=store.sql.prepare('SELECT reference FROM inclusions WHERE workspace_id=? AND project_id=?').get(id,item.projectId)!
      const base=localGit(item.clone,'rev-parse','--verify','--end-of-options',String(row.reference)+'^{commit}').trim()
      if(Number(localGit(item.path,'rev-list','--count',base+'..HEAD'))>0)issues.push({kind:'branch',name:item.branch!,project:item.id})
    }catch{issues.push({kind:'inspection',name:item.name,project:item.id})}
  }
  for(const term of openTerminals(store,target))issues.push({kind:'terminal',name:'Terminal · '+term.name,project:term.id})
  const unique=[...new Map(issues.map(issue=>[JSON.stringify(issue),issue])).values()]
  const generation=store.sql.prepare("SELECT MAX(sequence) AS revision FROM events WHERE json_extract(target,'$.workspaceId')=? AND kind IN ('workspace.archived','workspace.restored')").get(id)?.revision
  const token=createHash('sha256').update(JSON.stringify([id,generation,unique,...preserveFiles?['preserveFiles']:[]])).digest('hex')
  return {issues:unique,token,...preserveFiles&&{preserveFiles},projectNames:Object.fromEntries(projects.map(item=>[item.id,item.name]))}
}

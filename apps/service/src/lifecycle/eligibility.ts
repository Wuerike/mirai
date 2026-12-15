import { appError } from "@mirai/contracts"
import { execFileSync } from 'node:child_process'
import { realpathSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import type { Target } from '@mirai/contracts'
import type { Store } from '../storage/database'
import { nativeTools } from '../environment/native'
import { terminalInUse } from '../environment/terminal'
import { filesInUse } from '../files/use'
import { memoryState } from './memory'

export interface Candidate {
  id:string; projectId:string; workspace:string; name:string; path:string|null; branch:string|null; clone:string; root:string; state:string
}
export function candidates(store:Store,target:Target):Candidate[] {
  const rows=store.sql.prepare(`SELECT w.id,w.project_id AS projectId,w.workspace_id AS workspace,p.name,
    w.path,w.branch,p.path AS clone,a.path AS root,i.state FROM worktrees w JOIN projects p ON p.id=w.project_id
    JOIN workspaces a ON a.id=w.workspace_id JOIN inclusions i USING(workspace_id,project_id)
    WHERE w.workspace_id=? AND i.state<>'Recolhida' ORDER BY i.rowid`).all(target.workspaceId ?? '') as unknown as Candidate[]
  if (!target.worktreeId && !target.projectId) return rows
  const row=rows.find(r=>r.id===target.worktreeId && r.projectId===target.projectId)
  if (!row) throw appError('worktreeUnavailableInThisActivity')
  return [row]
}

// Inspection and final removal use the same synchronous Git calls under a SQLite write reservation.
export function localGit(cwd:string,...args:string[]) {
  return execFileSync(nativeTools().git,['-C',cwd,...args],{encoding:'utf8',timeout:30000,windowsHide:true,
    stdio:['ignore','pipe','pipe'],env:{...process.env,GIT_OPTIONAL_LOCKS:'0',GIT_TERMINAL_PROMPT:'0'}})
}
export function checkoutRegistration(item:Candidate) {
  return localGit(item.clone,'worktree','list','--porcelain','-z').split('\0\0')
    .map(record=>record.split('\0')).find(fields=>fields[0]?.startsWith('worktree ') && resolve(fields[0].slice(9))===resolve(item.path!))
}

export function uncheckedPaths(path:string) {
  return localGit(path,'ls-files','-v','-z').split('\0').filter(entry=>/^[a-zS] /.test(entry)).map(entry=>entry.slice(2))
}

export function impediment(store:Store,item:Candidate):string|null {
  if (['generating','review','failed'].includes(String(memoryState(store,item.workspace).state))) return 'Memória aguardando revisão ou dispensa'
  if (item.state==='Preparando' || item.state==='pending') return 'Preparação em andamento'
  const job=store.sql.prepare(`SELECT s.title FROM assignments a JOIN chat_sessions s ON s.id=a.session_id,
    json_each(a.trees) t WHERE s.workspace=? AND json_extract(t.value,'$.id')=? AND a.state IN ('active','blocked') LIMIT 1`).get(item.workspace,item.id)
  if (job) return 'Tarefa em uso: '+job.title
  const located=store.sql.prepare(`SELECT title FROM chat_sessions WHERE workspace=? AND ended_at IS NULL AND cwd=?
    AND role IN ('independent','branch') AND workspace NOT IN (SELECT workspace_id FROM archived_workspaces) LIMIT 1`).get(item.workspace,item.path)
  if (located) return 'Sessão em uso: '+located.title
  // An independent or branch turn can inspect any project under its activity root.
  const primary=store.sql.prepare(`SELECT s.title FROM chat_sessions s JOIN events start
    ON json_extract(start.target,'$.conversationId')=s.conversation AND start.kind='turn.started'
    WHERE s.workspace=? AND s.role IN ('independent','branch') AND s.workspace NOT IN (SELECT workspace_id FROM archived_workspaces)
    AND NOT EXISTS (SELECT 1 FROM events finish WHERE finish.kind='turn.completed'
      AND json_extract(finish.target,'$.turnId')=json_extract(start.target,'$.turnId')
      AND json_extract(finish.target,'$.conversationId')=s.conversation) LIMIT 1`).get(item.workspace)
  if (primary) return 'Tarefa em uso: '+primary.title
  if (terminalInUse(store,item.id,item.path)) return 'Terminal em uso'
  const file=filesInUse(store,item.id)
  if (file) return 'Arquivo em uso: '+file
  if (!item.path && !item.branch && ['Falhou','AguardaEscolha'].includes(item.state)) return null
  if (!item.path || !item.branch) return 'Não foi possível identificar o checkout'
  try {
    const path=realpathSync(item.path), root=realpathSync(item.root)
    if (resolve(item.path)!==path || dirname(path)!==join(root,'worktrees') || path===realpathSync(item.clone))
      return 'O caminho não pertence à atividade'
    const registration=checkoutRegistration(item)
    if (!registration?.includes('branch refs/heads/'+item.branch) ||
        localGit(path,'symbolic-ref','HEAD').trimEnd()!=='refs/heads/'+item.branch ||
        realpathSync(localGit(path,'rev-parse','--show-toplevel').trimEnd())!==path ||
        realpathSync(localGit(path,'rev-parse','--path-format=absolute','--git-common-dir').trimEnd())!==
        realpathSync(localGit(item.clone,'rev-parse','--path-format=absolute','--git-common-dir').trimEnd())) return 'A identidade ou a branch da worktree mudou'
    if (registration.some(field=>field==='locked' || field.startsWith('locked '))) return 'Worktree bloqueada pelo Git'
    const [unchecked]=uncheckedPaths(path)
    if (unchecked) return 'Arquivo fora da verificação do Git: '+unchecked
    const status=localGit(path,'-c','core.fsmonitor=false','-c','core.untrackedCache=false','status','--porcelain=v1','-z',
      '--untracked-files=all','--ignored','--ignore-submodules=none')
    if (status) return 'Trabalho local: '+status.split('\0')[0].slice(3)
    return null
  } catch {return 'Não foi possível inspecionar o checkout'}
}

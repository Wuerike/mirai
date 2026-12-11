import { Icon } from '../Icon'
import { useEffect, useState } from 'react'
import { command, type Target } from '@mirai/contracts'
import type { Selection } from '../projects/Catalog'
import type { Activity } from '../workspaces/WorkspaceForm'

import { FileBrowser } from '../files/FileView'

import { ToolButtons, type WorkspaceItem } from './Tools'

export interface WorkspaceProject extends Selection {
  worktreeId:string
  name:string
  state:string
  path:string|null
  localCommit:string|null
  error:string|null
}

type OpenItem = (item:WorkspaceItem)=>void

function ProjectRow({target,project,onOpen,archived}:{archived?:boolean;target:Target;project:WorkspaceProject;onOpen:OpenItem}) {
  const [busy,setBusy] = useState(false)
  const [error,setError] = useState('')
  const checkout = {...target,projectId:project.projectId,worktreeId:project.worktreeId}
  const waiting = project.state==='AguardaEscolha'
  async function act(action:'worktree.retry'|'worktree.useLocal') {
    setBusy(true);setError('')
    try {
      await window.mirai!.command(command(action,{...target,projectId:project.projectId,worktreeId:project.worktreeId},
        action==='worktree.useLocal' ? {commit:project.localCommit} : {}))
    } catch(err) {setError(String(err))} finally {setBusy(false)}
  }
  return <li aria-label={project.name}>
    <div className="project-identity"><Icon name="branch"/><div>
    <strong title={project.name}>{project.name}</strong><code> · {project.reference}</code></div></div>
    <span className="checkout-state">{waiting ? 'Aguarda escolha' : project.state==='pending' ? 'Preparando' : project.state}</span>
    {!archived && waiting && <><code>{project.localCommit}</code>
      <button type="button" disabled={busy} onClick={()=>void act('worktree.useLocal')}>Usar commit local</button></>}
    {project.error && <p>{project.error}</p>}
    {!archived && (waiting || project.state==='Falhou') &&
      <button type="button" disabled={busy} onClick={()=>void act('worktree.retry')}>Tentar novamente</button>}
    {project.state==='Pronta' && <><FileBrowser target={checkout} label={'Arquivos de '+project.name} onFile={onOpen}/>
      <ToolButtons target={checkout} name={project.name} path={project.path!} open={onOpen}/></>}
    {error && <p role="alert">{error}</p>}
  </li>
}

export function useWorkspaceProjects({environmentId,workspaceId}:Target,revision:number) {
  const [projects,setProjects] = useState<WorkspaceProject[]>()
  const [error,setError] = useState('')
  useEffect(()=>{
    let active=true
    // The latest event sequence invalidates the snapshot after an asynchronous preparation changes state.
    void window.mirai!.command(command('workspace.projects',{workspaceId,environmentId},{revision})).then(r=>{
      if (active) {setProjects(r.projects as WorkspaceProject[]);setError('')}
    }).catch(err=>{if(active) setError(String(err))})
    return ()=>{active=false}
  },[workspaceId,environmentId,revision])
  return {projects,error}
}

export function WorkspaceProjects({activity,revision,onOpen}:{activity:Activity;revision:number;onOpen:OpenItem}) {
  const {target}=activity
  const {projects,error}=useWorkspaceProjects(target,revision)
  return <section className="workspace-projects"><h2>Atividade</h2><FileBrowser target={target} label="Arquivos da atividade" onFile={onOpen}/><h2>Projetos</h2>
    {!!projects?.length && <ul aria-label="Projetos da atividade">{projects.map(p=>
      <ProjectRow archived={activity.archived} key={p.projectId} target={target} project={p} onOpen={onOpen}/>)}</ul>}
    {error && <p role="alert">{error}</p>}
  </section>
}

import { useState, type FormEvent } from 'react'
import { command, type Target } from '@mirai/contracts'
import { ActivityArchive, Cleanup } from '../lifecycle/ArchivePanel'
import { ProjectPicker, useCatalog, type Selection } from '../projects/Catalog'
import { useWorkspaceProjects, type WorkspaceProject } from '../worktrees/ProjectRow'
import type { Activity } from './WorkspaceForm'

function AddProjects({target,projects}:{target:Target;projects:WorkspaceProject[]}) {
  const {catalog,loaded,error,setError}=useCatalog(target.environmentId)
  const [selection,setSelection]=useState<Selection[]>([])
  const [busy,setBusy]=useState(false)
  const existing=new Set(projects.map(p=>p.projectId))
  const candidates=catalog.projects.filter(p=>!existing.has(p.id))
  const available=selection.filter(p=>!existing.has(p.projectId))
  async function add(event:FormEvent) {
    event.preventDefault()
    if (busy || !available.length) return
    setBusy(true);setError('')
    try { await window.mirai!.command(command('workspace.addProjects',target,{selection:available})); setSelection([]) }
    catch(err) {setError(String(err))} finally {setBusy(false)}
  }
  return <form onSubmit={add} aria-label="Acrescentar projeto">
    <h3>Acrescentar projeto</h3>
    {loaded && (candidates.length ? <><ProjectPicker catalog={{projects:candidates}} selection={available} change={setSelection}/>
      <button type="submit" disabled={busy || !available.length}>Confirmar inclusão</button></> :
      <p className="field-hint">Nenhum projeto disponível para acrescentar.</p>)}
    {error && <p role="alert">{error}</p>}
  </form>
}

function ManageProjects({activity,revision}:{activity:Activity;revision:number}) {
  const {target}=activity
  const {projects,error}=useWorkspaceProjects(target,revision)
  const [selectedId,select]=useState('')
  if (error) return <p role="alert">{error}</p>
  if (!projects) return <p role="status">Carregando projetos…</p>
  return <section aria-label="Projetos da atividade"><h3>Projetos da atividade</h3>
    {projects.length ? <ul className="managed-projects">{projects.map(project=>{
      const removing=!activity.archived && selectedId===project.worktreeId
      return <li key={project.projectId}>
        <div><span><strong>{project.name}</strong> · {project.reference}</span>
          {!activity.archived && <button type="button" aria-label={`Remover projeto ${project.name}`} aria-expanded={removing}
            onClick={()=>select(removing ? '' : project.worktreeId)}>Remover</button>}</div>
        {removing && <><code className="path">{project.path ?? 'Sem checkout em disco'}</code>
          <Cleanup key={project.worktreeId} target={{...target,projectId:project.projectId,worktreeId:project.worktreeId}}/></>}
      </li>
    })}</ul> : <p className="field-hint">Nenhum projeto nesta atividade.</p>}
    {!activity.archived && <AddProjects target={target} projects={projects}/>}
  </section>
}

export function ActivityManagement({activity,connected,projectRevision,memoryRevision,back}:{
  activity:Activity;connected:boolean;projectRevision:number;memoryRevision:number;back:()=>void
}) {
  return <section className="management activity-management" aria-label="Gerenciar atividade">
    <header><h2>{activity.title}</h2><button type="button" onClick={back}>Voltar à atividade</button></header>
    {connected ? <>
      <ManageProjects activity={activity} revision={projectRevision}/>
      <details className="archive-settings" open={activity.archived}>
        <summary>{activity.archived ? 'Atividade arquivada' : 'Arquivar'}</summary>
        <ActivityArchive key={activity.archived ? 'archived' : 'active'} activity={activity} revision={memoryRevision}/>
      </details>
    </> : <p role="status">Serviço desconectado</p>}
  </section>
}

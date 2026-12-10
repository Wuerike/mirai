import { Icon } from '../Icon'
import { useEffect, useState, type FormEvent } from 'react'
import { command, type Target } from '@mirai/contracts'
import { ProjectPicker, useCatalog, type Selection } from '../projects/Catalog'
import type { Activity } from '../workspaces/WorkspaceForm'

import { NewAssignment } from '../delegations/AssignmentPanel'
import { FileBrowser } from '../files/FileView'

import { ToolButtons, type WorkspaceItem } from './Tools'

export interface WorkspaceProject extends Selection {
  worktreeId:string
  name:string
  state:string
  path:string|null
  branch:string|null
  commit:string|null
  localCommit:string|null
  error:string|null
}

import { RemoveProject } from '../lifecycle/ArchivePanel'

type OpenItem = (item:WorkspaceItem)=>void

function ProjectRow({target,project,onOpen,primary,onChat,archived}:{archived?:boolean;target:Target;project:WorkspaceProject;onOpen:OpenItem;primary:Target;onChat:(t:Target)=>void}) {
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
    <strong>{project.name}</strong><code> · {project.reference}</code></div></div>
    <span className="checkout-state">{waiting ? 'Aguarda escolha' : project.state==='pending' ? 'Preparando' : project.state}</span>
    {!archived && waiting && <><code>{project.localCommit}</code>
      <button type="button" disabled={busy} onClick={()=>void act('worktree.useLocal')}>Usar commit local</button></>}
    {project.error && <p>{project.error}</p>}
    {!archived && (waiting || project.state==='Falhou') &&
      <button type="button" disabled={busy} onClick={()=>void act('worktree.retry')}>Tentar novamente</button>}
    {project.state==='Pronta' && <details>
      <summary>Detalhes do checkout</summary>
      <dl><dt>Commit fixado</dt><dd><code>{project.commit}</code></dd>
        <dt>Branch de trabalho</dt><dd>{project.branch}</dd>
        <dt>Caminho do checkout</dt><dd><code>{project.path}</code></dd></dl>
    </details>}
    {project.state==='Pronta' && <><FileBrowser target={checkout} label={'Arquivos de '+project.name} onFile={onOpen}/>
      {!archived && <NewAssignment primary={primary} tree={{id:project.worktreeId,name:project.name}} onOpen={onChat}/>}
      <ToolButtons target={checkout} name={project.name} path={project.path!} open={onOpen}/></>}
    {!archived && <RemoveProject name={project.name} path={project.path} target={checkout}/>}
    {error && <p role="alert">{error}</p>}
  </li>
}

function AddProjects({target,projects,close}:{target:Target;projects:WorkspaceProject[];close:()=>void}) {
  const {catalog,error,setError} = useCatalog(target.environmentId)
  const [selection,setSelection] = useState<Selection[]>([])
  const [busy,setBusy] = useState(false)
  const existing = new Set(projects.map(p=>p.projectId))
  async function add(e:FormEvent) {
    e.preventDefault()
    if (busy || !selection.length) return
    setBusy(true)
    try { await window.mirai!.command(command('workspace.addProjects',target,{selection})); close() }
    catch(err) {setError(String(err))} finally {setBusy(false)}
  }
  return <form onSubmit={add}>
    <ProjectPicker environmentId={target.environmentId} catalog={{...catalog,projects:catalog.projects.filter(p=>!existing.has(p.id))}}
      selection={selection} change={entries=>setSelection(entries.filter(e=>!existing.has(e.projectId)))} onError={setError}/>
    <button type="submit" disabled={busy || !selection.length}>Confirmar inclusão</button>
    <button type="button" onClick={close}>Cancelar</button>
    {error && <p role="alert">{error}</p>}
  </form>
}

export function WorkspaceProjects({activity,revision,onOpen,onChat}:{activity:Activity;revision:number;onOpen:OpenItem;onChat:(t:Target)=>void}) {
  const [projects,setProjects] = useState<WorkspaceProject[]>([])
  const [adding,setAdding] = useState(false)
  const [error,setError] = useState('')
  const {id:workspaceId,target:{environmentId}} = activity
  useEffect(()=>{
    let active=true
    // The latest event sequence invalidates the snapshot after an asynchronous preparation changes state.
    void window.mirai!.command(command('workspace.projects',{workspaceId,environmentId},{revision})).then(r=>{
      if (active) {setProjects(r.projects as WorkspaceProject[]);setError('')}
    }).catch(err=>{if(active) setError(String(err))})
    return ()=>{active=false}
  },[workspaceId,environmentId,revision])
  const target = {environmentId,workspaceId}
  return <section className="workspace-projects"><h2>Atividade</h2>{!activity.archived && <NewAssignment primary={activity.target} onOpen={onChat}/>}<FileBrowser target={target} label="Arquivos da atividade" onFile={onOpen}/><h2>Projetos</h2>
    {projects.length>0 && <ul aria-label="Projetos da atividade">{projects.map(p=>
      <ProjectRow archived={activity.archived} key={p.projectId} target={target} project={p} onOpen={onOpen} primary={activity.target} onChat={onChat}/>)}</ul>}
    {!activity.archived && (adding ? <AddProjects target={target} projects={projects} close={()=>setAdding(false)}/> :
      <button type="button" onClick={()=>setAdding(true)}>Acrescentar projeto</button>)}
    {error && <p role="alert">{error}</p>}
  </section>
}

import { t } from '../settings/text'
import { useState, type FormEvent } from 'react'
import { command, type Target } from '@mirai/contracts'
import { ActivityArchive, Cleanup } from '../lifecycle/ArchivePanel'
import { CloneForm } from '../projects/CloneForm'
import { ProjectPicker, useCatalog, type Selection } from '../projects/Catalog'
import { useWorkspaceProjects, type WorkspaceProject } from '../worktrees/ProjectRow'
import { Page } from '../ui/Page'
import { Icon } from '../Icon'
import { errorText, useAction } from '../ui/useAction'
import { DirectoryAccess } from './DirectoryAccess'
import type { Activity } from './WorkspaceForm'

function AddProjects({target,projects}:{target:Target;projects:WorkspaceProject[]}) {
  const {catalog,loaded,error,setError,refresh}=useCatalog(target.environmentId)
  const [registering,setRegistering]=useState(false)
  const [selection,setSelection]=useState<Selection[]>([])
  const [busy,setBusy]=useState(false)
  const existing=new Set(projects.map(p=>p.projectId))
  const candidates=catalog.projects.filter(p=>!existing.has(p.id))
  const available=selection.filter(p=>!existing.has(p.projectId))
  const canAdd=available.length>0 && available.every(entry=>!!entry.reference)
  async function add(event:FormEvent) {
    event.preventDefault()
    if (busy || !canAdd) return
    setBusy(true);setError('')
    try { await window.mirai!.command(command('workspace.addProjects',target,{selection:available})); setSelection([]) }
    catch(err) {setError(errorText(err))} finally {setBusy(false)}
  }
  async function returnToPicker(){
    try {await refresh()}
    catch(err){setError(errorText(err))}
    setRegistering(false)
  }
  if(registering)return <section aria-label={t('registerProject')}><h3>{t('registerProject')}</h3>
    <CloneForm environmentId={target.environmentId} registered={catalog.projects.map(p=>p.path)}
      onCancel={()=>void returnToPicker()} onSaved={async paths=>{if(paths.length)await returnToPicker()}}/>
  </section>
  return <form className="form" onSubmit={add} aria-label={t('addProject')}>
    <h3>{t('addProject')}</h3>
    {loaded && (candidates.length ? <><ProjectPicker catalog={{projects:candidates}} selection={available} change={setSelection}/>
      <button type="submit" className="primary" disabled={busy || !canAdd}>{t('confirmAddition')}</button></> :
      catalog.projects.length ? <p className="field-hint">{t('allProjectsAlreadyAdded')}</p> : <>
        <p className="field-hint">{t('noRegisteredProjects')}</p>
        <button type="button" onClick={()=>setRegistering(true)}>{t('registerProject')}</button>
      </>)}
    {error && <p role="alert">{error}</p>}
  </form>
}

function ManageProjects({activity,revision}:{activity:Activity;revision:number}) {
  const {target}=activity
  const {projects,error}=useWorkspaceProjects(target,revision)
  const [selectedId,select]=useState('')
  const ordering=useAction()
  function move(index:number, step:number) {
    if (!projects) return
    const projectIds=projects.map(p=>p.projectId)
    projectIds.splice(index+step,0,...projectIds.splice(index,1))
    void ordering.run(()=>window.mirai!.command(command('workspace.reorderProjects',target,{projectIds})))
  }
  if (error) return <p role="alert">{error}</p>
  if (!projects) return <p role="status">{t('loadingProjects')}</p>
  return <section className="page-section" aria-labelledby="manage-projects"><h2 id="manage-projects">{t('activityProjects')}</h2>
    {projects.length ? <ul className="managed-projects">{projects.map((project,index)=>{
      const removing=!activity.archived && selectedId===project.worktreeId
      return <li key={project.projectId}>
        <div className="managed-project"><span><strong>{project.name}</strong> <code>{project.reference}</code></span>
          {!activity.archived && <span className="actions">
            <button type="button" disabled={ordering.busy || index===0} aria-label={t('moveProjectUp', project.name)} onClick={()=>move(index,-1)}>↑</button>
            <button type="button" disabled={ordering.busy || index===projects.length-1} aria-label={t('moveProjectDown', project.name)} onClick={()=>move(index,1)}>↓</button>
            <button type="button" className="ghost-button" aria-label={t('removeNamedProject', project.name)} aria-expanded={removing}
            onClick={()=>select(removing ? '' : project.worktreeId)}>{removing ? t('cancel') : t('remove')}</button></span>}</div>
        {!activity.archived && project.state==='Pronta' && <DirectoryAccess {...target} projectId={project.projectId} worktreeId={project.worktreeId}/>}
        {removing && <div className="managed-project-removal"><details><summary>{t('filePath')}</summary><code className="path">{project.path ?? t('noCheckoutOnDisk')}</code></details>
          <Cleanup key={project.worktreeId} target={{...target,projectId:project.projectId,worktreeId:project.worktreeId}}/></div>}
      </li>
    })}</ul> : <p className="field-hint">{t('noProjectsInThisActivity')}</p>}
    {ordering.error && <p role="alert">{ordering.error}</p>}
    {!activity.archived && <AddProjects target={target} projects={projects}/>}
  </section>
}

export function ActivityManagement({activity,connected,projectRevision,memoryRevision,back}:{
  activity:Activity;connected:boolean;projectRevision:number;memoryRevision:number;back:()=>void
}) {
  return <Page title={activity.archived ? t('activityArchived') : t('manageActivity')} className="activity-management"
    actions={<button type="button" onClick={back}>{t('backToActivity')}</button>}>
    {connected ? <>
      {!activity.archived && <DirectoryAccess {...activity.target}/>}
      <ManageProjects activity={activity} revision={projectRevision}/>
      <details className="page-section archive-settings" open={activity.archived}>
        <summary><h2>{activity.archived ? t('archiveSection') : t('archiveAction')}</h2><Icon name="chevronRight"/></summary>
        <ActivityArchive key={activity.archived ? 'archived' : 'active'} activity={activity} revision={memoryRevision}/>
      </details>
    </> : <p role="status">{t('serviceDisconnected')}</p>}
  </Page>
}

import { Button, IconButton, Page } from '../ui'
import { t } from '../settings/text'
import { useState, useEffect, useLayoutEffect, useRef, useSyncExternalStore, type FormEvent } from 'react'
import type { Target } from '@mirai/contracts'
import { ActivityArchive, Cleanup } from '../lifecycle/ArchivePanel'
import {PendingRemoval} from '../lifecycle/WorktreeCleanup'
import {projectManager} from './managedProjects'
import {ManagementIssue} from './ManagementIssue'
import {Preparation} from './Preparation'
import {ProjectCatalogIssue} from '../projects/ProjectCatalogIssue'
import { CloneForm } from '../projects/CloneForm'
import { ProjectPicker, useCatalog } from '../projects/Catalog'
import { Icon } from '../Icon'
import { DirectoryAccess } from './DirectoryAccess'
import type { Activity } from './WorkspaceForm'

type Manager=ReturnType<typeof projectManager>
const managers=new Map<string,Manager>()
function managerFor(target:Target){
  const key=JSON.stringify([target.environmentId,target.workspaceId])
  let manager=managers.get(key)
  if(!manager){
    manager=projectManager(target,request=>window.mirai!.command(request))
    managers.set(key,manager)
  }
  return manager
}

function AddProjects({target,manager,recover}:{target:Target;manager:Manager;recover:()=>void}) {
  const {catalog,loaded,failure,refresh}=useCatalog(target.environmentId)
  const {projects=[],selection,busy,issue,rejections}=manager.get()
  const [registering,setRegistering]=useState(false)
  const locked=busy||!!issue
  const existing=new Set(projects.map(p=>p.projectId))
  const candidates=catalog.projects.filter(p=>!existing.has(p.id))
  const available=selection.filter(p=>!existing.has(p.projectId))
  const canAdd=available.length>0 && available.every(entry=>!!entry.reference&&catalog.projects.some(project=>project.id===entry.projectId))
  async function add(event:FormEvent) {
    event.preventDefault()
    if (locked || !canAdd) return
    await manager.include(available,catalog.projects)
  }
  async function returnToPicker(paths?:string[]){
    await refresh(paths?{paths}:undefined)
    setRegistering(false)
  }
  if(registering)return <section aria-label={t('registerProject')}><h3>{t('registerProject')}</h3>
    <CloneForm environmentId={target.environmentId} registered={catalog.projects.map(p=>p.path)}
      onCancel={()=>void returnToPicker()} onSaved={async paths=>{if(paths.length)await returnToPicker(paths)}}/>
  </section>
  return <form className="form" onSubmit={add} aria-label={t('addProject')}>
    <h3>{t('addProject')}</h3>
    {failure&&<ProjectCatalogIssue {...failure}/>}
    {loaded && (candidates.length||available.length ? <><ProjectPicker catalog={{projects:candidates}} selection={available} change={manager.change} rejections={rejections} disabled={locked}/>
      <Button variant="primary" type="submit" disabled={locked || !canAdd}>{t('confirmAddition')}</Button></> :
      catalog.projects.length ? <p className="field-hint">{t('allProjectsAlreadyAdded')}</p> : <>
        <p className="field-hint">{t('noRegisteredProjects')}</p>
        <Button onClick={()=>setRegistering(true)}>{t('registerProject')}</Button>
      </>)}
    {issue?.operation==='workspace.addProjects'&&<ManagementIssue {...issue} issue={issue} recover={recover} busy={busy}/>}
  </form>
}

function ManageProjects({activity,revision}:{activity:Activity;revision:number}) {
  const {target}=activity
  const [manager]=useState(()=>managerFor(target))
  const {projects,issue,busy}=useSyncExternalStore(manager.subscribe,manager.get,manager.get)
  const [selectedId,select]=useState('')
  const section=useRef<HTMLElement>(null)
  const restore=useRef(false)
  function recover(){
    restore.current=true
    manager.recover()
  }
  useLayoutEffect(()=>{
    if(!restore.current||busy)return
    restore.current=false
    if(!issue&&document.activeElement===document.body)section.current?.querySelector<HTMLElement>('h2')?.focus()
  },[issue,busy])
  const locked=busy||!!issue
  useEffect(()=>{void manager.refresh(revision)},[manager,revision])
  return <section ref={section} className="page-section" aria-labelledby="manage-projects"><h2 tabIndex={-1} id="manage-projects">{t('activityProjects')}</h2>
    {issue?.operation==='workspace.projects'&&<ManagementIssue {...issue} issue={issue} recover={recover} busy={busy} stale={!!projects}/>}
    {!projects&&!issue&&<p role="status">{t('loadingProjects')}</p>}
    {projects&&<>
    {projects.length ? <ul className="managed-projects">{projects.map((project,index)=>{
      const removing=!activity.archived && selectedId===project.worktreeId
      return <li key={project.projectId}>
        <div className="managed-project"><span><strong>{project.name}</strong> <code>{project.reference}</code></span>
          {!activity.archived && <span className="actions">
            <IconButton icon="up" disabled={locked || index===0} label={t('moveProjectUp', project.name)} onClick={()=>void manager.move(index,-1)}/>
            <IconButton icon="down" disabled={locked || index===projects.length-1} label={t('moveProjectDown', project.name)} onClick={()=>void manager.move(index,1)}/>
            <Button variant="ghost" disabled={locked||!project.worktreeId||project.state==='Recolhida'} aria-label={t('removeNamedProject', project.name)} aria-expanded={removing} onClick={()=>select(removing ? '' : project.worktreeId)}>{removing ? t('cancel') : t('remove')}</Button></span>}</div>
        {!activity.archived && project.state==='Pronta' && <DirectoryAccess {...target} projectId={project.projectId} worktreeId={project.worktreeId}/>}
        {project.state!=='Pronta'&&<Preparation project={project} target={{...target,projectId:project.projectId,worktreeId:project.worktreeId}}
          refresh={()=>void manager.refresh()} disabled={locked||!!activity.archived}/>}
        {removing && <div inert={locked} className="managed-project-removal"><details><summary>{t('filePath')}</summary><code className="path">{project.path ?? t('noCheckoutOnDisk')}</code></details>
          <Cleanup key={project.worktreeId} target={{...target,projectId:project.projectId,worktreeId:project.worktreeId}}/></div>}
      </li>
    })}</ul> : <p className="field-hint">{t('noProjectsInThisActivity')}</p>}
    <PendingRemoval target={target} worktreeIds={projects.map(project=>project.worktreeId)}/>
    {issue?.operation==='workspace.reorderProjects'&&<ManagementIssue {...issue} issue={issue} recover={recover} busy={busy}/>}
    {!activity.archived && <AddProjects target={target} manager={manager} recover={recover}/>}
    </>}
  </section>
}

export function ActivityManagement({activity,connected,projectRevision,memoryRevision,back}:{
  activity:Activity;connected:boolean;projectRevision:number;memoryRevision:number;back:()=>void
}) {
  return <Page title={activity.archived ? t('activityArchived') : t('manageActivity')} className="activity-management"
    actions={<Button onClick={back}>{t('backToActivity')}</Button>}>
    {connected ? <>
      {!activity.archived && <DirectoryAccess {...activity.target}/>}
      <ManageProjects activity={activity} revision={projectRevision}/>
      <details className="page-section archive-settings" open={activity.archived}>
        <summary><h2>{activity.archived ? t('archiveSection') : t('archiveAction')}</h2><Icon name="chevronRight"/></summary>
        <ActivityArchive key={activity.archived ? 'archived' : 'active'} activity={activity} revision={memoryRevision}/>
      </details>
    </> : null}
  </Page>
}

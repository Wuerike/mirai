import { t } from '../settings/text'
import { DirectoryAccess } from './DirectoryAccess'
import { Icon } from '../Icon'
import { useContext, useEffect, useLayoutEffect, useRef, useState, type FormEvent, type ReactNode, type MouseEventHandler } from 'react'
import { command, type Event, type Target } from '@mirai/contracts'
import { invoke, ProjectPicker, type Selection, useCatalog } from '../projects/Catalog'
import { CloneForm } from '../projects/CloneForm'
import { SessionDefaultsContext } from '../sessions/defaults'
import { InlineName } from '../ActivityItemRow'
import { Page } from '../ui/Page'
import { errorText } from '../ui/useAction'

export interface Activity { identifier?:string; archived?:boolean; expiresAt?:number; id:string; title:string; path:string; target:Target }
export function projectActivities(events:Event[]) {
  const activities = new Map<string,Activity>()
  for (const event of events) {
    const id = event.target.workspaceId
    if (!id) continue
    if (event.kind === 'workspace.created') activities.set(id,{id,title:String(event.payload.title),path:String(event.payload.path),target:{environmentId:event.target.environmentId,workspaceId:id}})
    if (event.kind==='workspace.archived') {
      const a=activities.get(id)
      if (a){a.archived=true;a.expiresAt=typeof event.payload.expiresAt==='number'?event.payload.expiresAt:undefined}
    }
    if(event.kind==='workspace.restored'){
      const a=activities.get(id)
      if(a){a.archived=false;a.expiresAt=undefined}
    }
    if(event.kind==='workspace.deleted')activities.delete(id)
    if (event.kind === 'workspace.renamed') {
      const a = activities.get(id)
      if (a) a.title = String(event.payload.title)
    }
  }
  return [...activities.values()]
}

export function WorkspaceForm({environmentId, onOpen}: {environmentId: string; onOpen: (target: Target) => void}) {
  const {accessMode,provider,model,effort}=useContext(SessionDefaultsContext)
  const [title, setTitle] = useState('')
  const {catalog,loaded,error,setError,refresh} = useCatalog(environmentId)
  const [selection,setSelection] = useState<Selection[]>([])
  const [registering,setRegistering] = useState(false)
  const [preview,setPreview] = useState({title:'',path:''})
  const [busy,setBusy] = useState(false)
  const canCreate=!!title.trim() && preview.title===title && selection.every(entry=>!!entry.reference)
  const previous = useRef<{key:string;id:string} | undefined>(undefined)
  useEffect(() => {
    let active = true
    if (title.trim()) void invoke(environmentId,'workspace.preview',{title}).then(r=>{
      if (active) setPreview({title,path:String(r.path)})
    }).catch(err=>{if(active) setError(errorText(err))})
    return () => { active=false }
  },[title,environmentId,setError])
  async function submit(e:FormEvent) {
    e.preventDefault()
    if (busy || !canCreate) return
    const key = JSON.stringify([environmentId,title,selection,accessMode,provider,model,effort])
    if (previous.current?.key !== key) previous.current = {key,id:crypto.randomUUID()}
    setBusy(true)
    try {
      const r = await window.mirai!.command(command('workspace.create',{environmentId},{title,selection,accessMode,provider,...model&&{model},...effort&&{effort}},previous.current.id))
      onOpen(r.target as Target)
    } catch(err) {setError(errorText(err))} finally {setBusy(false)}
  }
  async function registered(paths:string[]) {
    if(!paths.length)return
    const projects=new Map((await refresh()).map(project=>[project.path,project]))
    setSelection(current=>{
      const next=[...current]
      const chosen=new Set(current.map(entry=>entry.projectId))
      for(const path of paths){
        const project=projects.get(path)
        if(!project || chosen.has(project.id))continue
        chosen.add(project.id)
        next.push({projectId:project.id,reference:''})
      }
      return next
    })
    setRegistering(false)
  }
  const path=preview.title === title ? preview.path : ''
  return <Page title={t(registering ? 'registerProject' : 'newActivity')}
    lede={t(registering ? 'projectFolderSelectionHint' : loaded && !catalog.projects.length ? 'activityDraftsSetupHint' : 'activitySetupHint')}>
    <form className="form" onSubmit={submit} style={registering ? {display:'none'} : undefined}>
      <div className="field-group">
        <label>{t('activityTitle')}<input required value={title} autoComplete="off" placeholder={t('activityTitlePlaceholder')} onChange={e=>setTitle(e.target.value)}/></label>
        <p className="field-hint path-preview">{path ? <>{t('folder')} <output aria-label={t('creationPath')}>{path}</output></> : t('activityFolderPreviewHint')}</p>
      </div>
      <DirectoryAccess environmentId={environmentId}/>
      <ProjectPicker catalog={catalog} selection={selection} change={setSelection}/>
      {loaded && <button type="button" disabled={busy} onClick={()=>setRegistering(true)}>{t('registerProject')}</button>}
      <button type="submit" className="primary" disabled={busy || !canCreate}>{busy ? t('creating') : t('createActivity')}</button>
      {error && <p role="alert">{error}</p>}
    </form>
    {registering && <CloneForm environmentId={environmentId} registered={catalog.projects.map(project=>project.path)} onSaved={registered}
      onCancel={()=>{setRegistering(false);void refresh().catch(err=>setError(errorText(err)))}}/>}
  </Page>
}

/** Activity names use the same inline editor as sessions and terminals. */
export function RenameActivity({activity,disabled,children,onContextMenu}: {activity:Activity;disabled?:boolean;children:(pencil:ReactNode)=>ReactNode;onContextMenu?:MouseEventHandler<HTMLDivElement>}) {
  const [renaming,setRenaming]=useState(false)
  const row=useRef<HTMLDivElement>(null),restore=useRef('[data-rename-item]'),restorePending=useRef(false)
  useLayoutEffect(()=>{
    if(!renaming&&restorePending.current){restorePending.current=false;row.current?.querySelector<HTMLElement>(restore.current)?.focus()}
  },[renaming])
  function start(){
    restore.current=document.activeElement?.matches('.nav-activity-link')?'.nav-activity-link':'[data-rename-item]'
    setRenaming(true)
  }
  function finish(){restorePending.current=true;setRenaming(false)}
  const pencil=<button data-rename-item className="session-icon" type="button" disabled={disabled} aria-label={t('renameNamedItem', activity.identifier?[activity.title,activity.identifier].join(' · '):activity.title)} title={t('renameActivity')}
    onClick={start}><Icon name="edit"/></button>
  // biome-ignore lint/a11y/noStaticElementInteractions: the activity row opens the same context menu as its link.
  return <div className="nav-activity-row" ref={row} onContextMenu={onContextMenu}>{renaming?
    <InlineName name={activity.title} label={t('newTitle')} disabled={disabled} finish={finish}
      rename={title=>window.mirai!.command(command('workspace.rename',activity.target,{title}))}/>:children(pencil)}</div>
}

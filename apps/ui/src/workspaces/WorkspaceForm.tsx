import { Input, IconButton, Button, Page } from '../ui'
import { t } from '../settings/text'
import { DirectoryAccess } from './DirectoryAccess'
import { useContext, useEffect, useEffectEvent, useLayoutEffect, useRef, useState, type FormEvent, type ReactNode, type MouseEventHandler } from 'react'
import { command, type Command, type Event, type Target } from '@mirai/contracts'
import { ProjectPicker, type Selection, useCatalog } from '../projects/Catalog'
import {branchRejection} from '../projects/projectBranches'
import {ProjectCatalogIssue} from '../projects/ProjectCatalogIssue'
import { CloneForm } from '../projects/CloneForm'
import { SessionDefaultsContext } from '../sessions/defaults'
import {ActivityRename,useActivityEdit} from './ActivityRename'
import {classify} from '../tabs/tabRecovery'
import {WorkspaceCreationIssue} from './WorkspaceCreationIssue'
import {previewPath,resolveCreation,type CreationFailure} from './creationRecovery'

export interface Activity { identifier?:string; archived?:boolean; preserveFiles?:boolean; expiresAt?:number; id:string; title:string; path:string; target:Target }
export function projectActivities(events:Event[]) {
  const activities = new Map<string,Activity>()
  for (const event of events) {
    const id = event.target.workspaceId
    if (!id) continue
    if (event.kind === 'workspace.created') activities.set(id,{id,title:String(event.payload.title),path:String(event.payload.path),target:{environmentId:event.target.environmentId,workspaceId:id}})
    if (event.kind==='workspace.archived') {
      const a=activities.get(id)
      if (a){
        a.archived=true
        a.preserveFiles=event.payload.preserveFiles===true
        a.expiresAt=typeof event.payload.expiresAt==='number'?event.payload.expiresAt:undefined
      }
    }
    if(event.kind==='workspace.restored'){
      const a=activities.get(id)
      if(a){a.archived=false;a.expiresAt=undefined;a.preserveFiles=false}
    }
    if(event.kind==='workspace.deleted')activities.delete(id)
    if (event.kind === 'workspace.renamed') {
      const a = activities.get(id)
      if (a) a.title = String(event.payload.title)
    }
  }
  return [...activities.values()]
}

type Creation={request:Command;title:string;selection:Selection[];path:string;job:ReturnType<typeof resolveCreation>}
const pending=new Map<string,Creation>()
const send=(request:Command)=>window.mirai!.command(request)

type FormProps={environmentId:string;onOpen:(target:Target)=>void}
export function WorkspaceForm(props:FormProps){
  return <CreationForm key={props.environmentId} {...props}/>
}

function CreationForm({environmentId,onOpen}:FormProps) {
  const {accessMode,provider,model,effort}=useContext(SessionDefaultsContext)
  const [creation,setCreation]=useState(()=>pending.get(environmentId))
  const [issue,setIssue]=useState<CreationFailure>()
  const [title, setTitle] = useState(creation?.title??'')
  const {catalog,loaded,failure,refresh,detach} = useCatalog(environmentId)
  const [rejections,setRejections]=useState<ReturnType<typeof branchRejection>>()
  const [selection,setSelection] = useState<Selection[]>(creation?.selection??[])
  const [registering,setRegistering] = useState(false)
  const [preview,setPreview] = useState({title,path:creation?.path??''})
  const [previewError,setPreviewError]=useState<string>()
  const [reading,setReading]=useState(false)
  const busy=!!creation&&!issue
  const locked=!!creation
  const canCreate=!!title.trim() && !!preview.path && preview.title===title && selection.every(entry=>!!entry.reference&&catalog.projects.some(project=>project.id===entry.projectId))
  const previous = useRef<Command|undefined>(creation?.request)
  const issueAction=useRef<HTMLButtonElement>(null)
  const form=useRef<HTMLFormElement>(null)
  const focusPreview=useRef(false)
  useEffect(() => {
    if(!title.trim()||locked||preview.path||previewError)return
    let active = true
    setReading(true)
    void previewPath(send,environmentId,title).then(path=>{
      if(!active)return
      setReading(false)
      setPreview({title,path})
      setPreviewError(undefined)
      if(focusPreview.current)form.current?.querySelector<HTMLInputElement>('#activity-title')?.focus()
      focusPreview.current=false
    }).catch(err=>{
      if(active)setPreviewError(classify(err))
      if(active){setReading(false);focusPreview.current=false}
    })
    return () => { active=false }
  },[title,environmentId,previewError,locked,preview.path])

  const settle=useEffectEvent((creation:Creation,result:Awaited<Creation['job']>)=>{
      if('target' in result){
        pending.delete(environmentId)
        setCreation(undefined)
        onOpen(result.target)
        return
      }
      if(result.state==='missing'){
        pending.delete(environmentId)
        setCreation(undefined)
        const rejected=['ENOENT','EACCES','ENOTDIR'].includes(result.cause)?undefined:
          branchRejection('workspace.create',result.error,catalog.projects,creation.selection)
        if(rejected){setRejections(rejected);return}
      }
      setIssue({state:result.state,cause:result.cause})
  })
  useEffect(()=>{
    if(!creation)return
    let active=true
    void creation.job.then(result=>{
      if(active&&pending.get(environmentId)===creation)settle(creation,result)
    })
    return ()=>{active=false}
  },[creation,environmentId])

  useLayoutEffect(()=>{
    if(issue&&document.activeElement===document.body)issueAction.current?.focus({preventScroll:true})
  },[issue])

  function start(request:Command,previousIssue?:CreationFailure){
    const next={request,title,selection:creation?.selection??selection,path:preview.path,job:resolveCreation(send,request,previousIssue)}
    pending.set(environmentId,next)
    setIssue(undefined)
    setCreation(next)
  }
  function review(){
    if(creation&&issue&&issue.state!=='closed'){start(creation.request,issue);return}
    if(issue?.state==='closed'){pending.delete(environmentId);previous.current=undefined}
    setCreation(undefined)
    setIssue(undefined)
    void refresh()
    requestAnimationFrame(()=>form.current?.querySelector<HTMLInputElement>('#activity-title')?.focus())
  }
  function submit(e:FormEvent) {
    e.preventDefault()
    if (locked||issue||pending.has(environmentId)||!canCreate) return
    const payload={title,selection,accessMode,provider,...model&&{model},...effort&&{effort}}
    if(!previous.current||JSON.stringify(previous.current.payload)!==JSON.stringify(payload))
      previous.current=command('workspace.create',{environmentId},payload)
    start(previous.current)
  }
  async function registered(paths:string[]) {
    if(!paths.length)return
    await refresh({paths,complete:rows=>{
      const projects=new Map(rows.map(project=>[project.path,project]))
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
    }})
  }
  const path=preview.title === title ? preview.path : ''
  return <Page title={t(registering ? 'registerProject' : 'newActivity')}
    lede={registering ? t('projectFolderSelectionHint') : loaded && !catalog.projects.length && t('activityDraftsSetupHint')}>
    {failure&&<ProjectCatalogIssue {...failure}/>}
    <form ref={form} className="form" onSubmit={submit} style={registering ? {display:'none'} : undefined}>
      <div className="field-group">
        <label htmlFor="activity-title">{t('activityTitle')}<Input id="activity-title" required value={title} autoComplete="off" placeholder={t('activityTitlePlaceholder')} disabled={locked} onChange={e=>{
          setReading(false);setTitle(e.target.value);setPreview({title:'',path:''});setPreviewError(undefined);setIssue(undefined);focusPreview.current=false
        }}/></label>
        <p className="field-hint path-preview">{path ? <>{t('folder')} <output aria-label={t('creationPath')}>{path}</output></> : t('activityFolderPreviewHint')}</p>
        {previewError&&<WorkspaceCreationIssue state="preview" cause={previewError} busy={reading} recover={()=>{focusPreview.current=true;setPreviewError(undefined)}}/>}
      </div>
      <DirectoryAccess environmentId={environmentId}/>
      {loaded&&<ProjectPicker catalog={catalog} selection={selection} change={setSelection} rejections={rejections} disabled={locked}/>}
      {loaded && <Button disabled={locked} onClick={()=>setRegistering(true)}>{t('registerProject')}</Button>}
      <Button variant="primary" type="submit" disabled={locked || !!issue || !canCreate}>{busy ? t('creating') : t('createActivity')}</Button>
      {issue&&<WorkspaceCreationIssue actionRef={issueAction} {...issue} recover={review} busy={busy}/>}
    </form>
    {registering && <CloneForm environmentId={environmentId} registered={catalog.projects.map(project=>project.path)} onSaved={registered}
      onCancel={()=>{setRegistering(false);detach();void refresh()}}/>}
  </Page>
}

export function RenameActivity({activity,disabled,suspended,children,onContextMenu}: {activity:Activity;disabled?:boolean;suspended?:boolean;children:(pencil:ReactNode)=>ReactNode;onContextMenu?:MouseEventHandler<HTMLDivElement>}) {
  const {edit,update}=useActivityEdit(activity.target)
  const renaming=!!edit&&!suspended
  const [focus,setFocus]=useState(false)
  const row=useRef<HTMLDivElement>(null),restore=useRef(edit?.restore??'[data-rename-item]'),restorePending=useRef(false)
  useLayoutEffect(()=>{
    if(!renaming&&restorePending.current){restorePending.current=false;row.current?.querySelector<HTMLElement>(restore.current)?.focus()}
  },[renaming])
  function start(){
    restore.current=document.activeElement?.matches('.nav-activity-link')?'.nav-activity-link':'[data-rename-item]'
    setFocus(true)
    update({draft:activity.title,base:activity.title,restore:restore.current})
  }
  function finish(restoreFocus:boolean){restorePending.current=restoreFocus;update()}
  const pencil=<IconButton icon="edit" data-rename-item disabled={disabled} label={t('renameNamedItem', activity.identifier?[activity.title,activity.identifier].join(' · '):activity.title)} title={t('renameActivity')} onClick={start}/>
  // biome-ignore lint/a11y/noStaticElementInteractions: the activity row opens the same context menu as its link.
  return <div className="nav-activity-row" ref={row} onContextMenu={onContextMenu}>{renaming?
    <ActivityRename edit={edit} update={update} focus={focus} target={activity.target} disabled={disabled} finish={finish}/>:children(pencil)}</div>
}

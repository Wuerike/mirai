import {useLayoutEffect,useRef,useState,useSyncExternalStore} from 'react'
import {t} from '../settings/text'
import {Details} from '../tabs/TabRecoveryNotice'
import type {ActionReport} from '../tabs/tabRecovery'
import {Notice,Recovery,Button,ConfirmDialog} from '../ui'
import {removeRegistration,reviewRemoval,type Review} from './removalRecovery'
import type {Project} from './Catalog'

function guidance(issue:ActionReport){
  if(issue.operation==='catalog.list')return 'removalReadFailed'
  if(issue.outcome==='unknown')return 'removalUnknown'
  if(issue.outcome==='changed')return 'removalRefresh'
  if(issue.outcome==='unavailable')return issue.cause==='operationInProgress'?'removalSync':
    issue.cause==='projectInUseMany'?'removalMany':'removalOne'
  if(issue.cause==='operationInProgress')return 'removalSync'
  return 'removalUnchanged'
}

export function ProjectRemovalIssue({issue,retry,busy=false,dismiss}:{
  issue:ActionReport;retry:()=>void;busy?:boolean;dismiss?:()=>void
}){
  const [details,show]=useState(false)
  return <div className="project-removal-issue" data-cause={issue.cause} data-outcome={issue.outcome}>
    <Notice tone="warn" actions={<>
      <Button size="sm" aria-busy={busy} aria-disabled={busy} onClick={()=>{if(!busy)retry()}}>
        {t(issue.outcome==='unchanged'?'removalReview':issue.outcome==='unavailable'?'removalUpdate':'removalVerify')}
      </Button>
      <Button variant="ghost" size="sm" onClick={()=>show(true)}>{t('tabDetails')}</Button>
      {dismiss&&issue.outcome==='unchanged'&&<Button size="sm" variant="ghost" disabled={busy} onClick={dismiss}>{t('cancel')}</Button>}
    </>}>
      <p role="status" aria-atomic="true">{t(guidance(issue))}</p>
    </Notice>
    {details&&<Details issue={issue} close={()=>show(false)}/>}
  </div>
}

type Pending={issue?:ActionReport;busy:boolean}
const pending=new Map<string,Pending>()
const listeners=new Set<()=>void>()
function subscribe(notify:()=>void){
  listeners.add(notify)
  return ()=>{listeners.delete(notify)}
}

export function ProjectRemoval({project,review,blocked}:{
  project:Project;review:Review;blocked:boolean
}){
  const key=JSON.stringify([project.environmentId,project.id,project.path])
  const {issue,busy}=useSyncExternalStore(subscribe,()=>pending.get(key))??{busy:false,issue:undefined}
  const [confirm,setConfirm]=useState(false)
  const root=useRef<HTMLElement>(null)
  const involved=project.workspaces.length>0
  const restore=useRef(false)
  useLayoutEffect(()=>()=>{
    // Once the catalog confirms a usage conflict, the linked activities
    // explain the restriction on the next visit. Keep uncertain results.
    const previous=pending.get(key)
    if(!previous?.busy&&previous?.issue?.outcome==='unavailable'&&previous.issue.attempts.at(-1)?.result==='ok')
      pending.delete(key)
  },[key])
  useLayoutEffect(()=>{
    if(!restore.current||busy||confirm)return
    restore.current=false
    if(document.activeElement===document.body)root.current?.querySelector<HTMLButtonElement>('button:enabled')?.focus()
  },[busy,confirm])
  function publish(next?:ActionReport,waiting=false){
    if(next||waiting)pending.set(key,{busy:waiting,issue:next})
    else pending.delete(key)
    for(const listener of listeners)listener()
  }
  async function run(remove=false){
    if(blocked||pending.get(key)?.busy)return
    restore.current=true
    publish(issue,true)
    const result=remove?await removeRegistration(request=>window.mirai!.command(request),review,project,issue):
      await reviewRemoval(review,project,issue)
    publish(result)
    setConfirm(false)
  }
  return <section className="project-remove" ref={root}>
    <h2>{t('removeProject')}</h2>
    <p>{t(involved?'removeProjectFromActivitiesHint':'unregisterProjectHint')}</p>
    {issue&&<Recovery source={project.name}><ProjectRemovalIssue issue={issue} busy={blocked||busy} dismiss={()=>publish()}
      retry={()=>issue.outcome==='unchanged'&&!involved?setConfirm(true):void run()}/></Recovery>}
    {involved&&<Button size="sm" loading={busy} disabled={blocked||!!issue} onClick={()=>void run()}>{t('removalUpdate')}</Button>}
    <Button variant="danger" disabled={busy||blocked||!!issue||involved} onClick={()=>setConfirm(true)}>{t('removeProject')}</Button>
    {confirm&&<ConfirmDialog title={t('confirmRemoveNamedProject',project.name)} confirm={t('removeProject')} tone="danger" busy={busy}
      onClose={()=>setConfirm(false)} onConfirm={()=>void run(true)}>
      <p>{t('projectFolderPrefix')} <code>{project.path}</code> {t('projectFolderRetainedSuffix')}</p>
    </ConfirmDialog>}
  </section>
}

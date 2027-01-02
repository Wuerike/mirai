import { Input, IconButton, Button, Page } from '../ui'
import { t } from '../settings/text'
import { useCallback, useEffect, useId, useMemo, useSyncExternalStore, useRef, useState, type CSSProperties, type Dispatch, type KeyboardEvent, type SetStateAction } from 'react'
import {createProjectCatalog} from './projectCatalog'
import {CloneForm} from './CloneForm'
import {ProjectDetailIssue} from './ProjectDetailIssue'
import {useProjectDetails} from './useProjectDetails'
import {ProjectPulls} from './ProjectPulls'
import {githubRepository} from '@mirai/contracts'
import {ProjectSyncIssue} from './ProjectSyncIssue'
import {detailFailure} from './projectDetails'
import {ProjectReference} from './ProjectReference'
import type {ActionReport} from '../tabs/tabRecovery'
import {BranchPicker} from './BranchPicker'
import {projectMatches} from './projectMatches'
import {Icon} from '../Icon'
import type {Activity} from '../workspaces/WorkspaceForm'
import {ago,iso,plural} from '../ui/format'
import {ProjectRemoval} from './ProjectRemoval'
import type {Review} from './removalRecovery'
export {invoke} from './request'

export interface Project { id: string; name: string; reference: string; path: string; environmentId: string; workspaces: string[] }
export interface Selection { projectId: string; reference: string }
export interface CatalogData { projects: Project[] }

export function useCatalog(environmentId?: string) {
  const store=useMemo(()=>createProjectCatalog(environmentId),[environmentId])
  const {projects,issue,busy,registered}=useSyncExternalStore(store.subscribe,store.get,store.get)
  useEffect(()=>{
    void store.refresh()
    return store.dispose
  },[store])
  const stage=registered?'registered' as const:projects?'stale' as const:'initial' as const
  return {catalog:{projects:projects??[]},loaded:!!projects,refresh:store.refresh,reviewRemoval:store.reviewRemoval,detach:store.detach,
    failure:issue?{issue,stage,busy,retry:store.retry}:undefined}
}

export function ProjectPicker({catalog, selection, change, rejections, disabled}: {
  rejections?:Map<string,ActionReport>; disabled?:boolean
  catalog:CatalogData; selection:Selection[]; change:Dispatch<SetStateAction<Selection[]>>
}) {
  const [query,setQuery]=useState('')
  const id=useId()
  const anchor={'--menu-anchor':`--project${id.replace(/[^a-zA-Z0-9_-]/g,'')}`} as CSSProperties
  const search=useRef<HTMLInputElement>(null)
  const picker=useRef<HTMLDivElement>(null)
  const menu=useRef<HTMLDivElement>(null)
  const [expanded,setExpanded]=useState(false)
  const [active,setActive]=useState(-1)
  const {eligible,matches}=projectMatches(catalog,selection,query)
  function show(){setExpanded(true);if(menu.current && !menu.current.matches(':popover-open'))menu.current.showPopover()}
  const close=useCallback(()=>{setExpanded(false);setActive(-1);if(menu.current?.matches(':popover-open'))menu.current.hidePopover()},[])
  useEffect(()=>{
    const dismiss=(event:PointerEvent)=>{if(event.target instanceof Node && !picker.current?.contains(event.target))close()}
    document.addEventListener('pointerdown',dismiss,true)
    return ()=>document.removeEventListener('pointerdown',dismiss,true)
  },[close])
  const selectReference=useCallback((projectId:string,reference:string)=>{
    change(current=>current.map(entry=>entry.projectId===projectId&&entry.reference!==reference ? {...entry,reference} : entry))
  },[change])
  function add(project:Project){
    change(current=>current.some(entry=>entry.projectId===project.id) ? current : [...current,{projectId:project.id,reference:''}])
    setQuery('');search.current?.focus();close()
  }
  function keyDown(event:KeyboardEvent){
    if(event.key==='Escape' && menu.current?.matches(':popover-open')){
      event.preventDefault();event.stopPropagation();search.current?.focus();close()
    }
    if(event.target!==search.current)return
    if(event.nativeEvent.isComposing)return
    if(event.key==='Enter'){
      event.preventDefault()
      const exact=matches.filter(project=>project.name.toLowerCase()===query.trim().toLowerCase())
      const choice=matches[active]??(matches.length===1?matches[0]:exact.length===1?exact[0]:undefined)
      if(menu.current?.matches(':popover-open')&&choice)add(choice)
    }
    if(event.key==='ArrowDown'||event.key==='ArrowUp'){
      event.preventDefault();show()
      if(!matches.length)return
      const index=event.key==='ArrowDown'?(active+1)%matches.length:active<1?matches.length-1:active-1
      setActive(index)
      document.getElementById(id+'-'+index)?.scrollIntoView({block:'nearest'})
    }
  }
  return <fieldset className="project-picker" disabled={disabled}><legend>{t('projects')}</legend>
    {selection.map(({projectId,reference})=>{
      const project=catalog.projects.find(item=>item.id===projectId)
      return !project?<div key={projectId} className="picked-project">
        <p role="alert">{t('selectedProjectGone')}</p>
        <Button size="sm" onClick={()=>change(current=>current.filter(entry=>entry.projectId!==projectId))}>{t('remove')}</Button>
      </div>:<div key={projectId} className="picked-project">
        <span>{project.name}</span>
        <ProjectReference key={JSON.stringify([project.environmentId,project.path])} project={project} reference={reference} change={selectReference} rejection={rejections?.get(projectId)}/>
        <IconButton icon="close" label={t('removeProjectPrefix')+project.name} onClick={()=>change(current=>current.filter(entry=>entry.projectId!==projectId))}/>
      </div>
    })}
    {catalog.projects.length ?
      // biome-ignore lint/a11y/noStaticElementInteractions: Escape closes the suggestions from either the field or its buttons.
      <div className="project-search" ref={picker} onKeyDown={keyDown} onBlur={event=>{
        if(event.relatedTarget && !event.currentTarget.contains(event.relatedTarget))close()
      }}>
        <input ref={search} type="search" role="combobox" aria-expanded={expanded}
          aria-autocomplete="list" aria-activedescendant={active>=0?id+'-'+active:undefined} className="menu-trigger" style={anchor} aria-controls={id}
          aria-label={t('searchProjects')} placeholder={t('searchForAProjectToAdd')} autoComplete="off" value={query}
          onChange={event=>{setQuery(event.target.value);setActive(-1);show()}} onFocus={show} onClick={show}/>
        <div ref={menu} id={id} role="listbox" aria-label={t('projects')} popover="manual" className="menu below project-matches" style={anchor}>
          {matches.map((project,index)=><button type="button" role="option" tabIndex={-1} id={id+'-'+index} aria-selected={false}
            data-active={active===index||undefined} onMouseDown={event=>event.preventDefault()} key={project.id} onClick={()=>add(project)}>
            <strong>{project.name}</strong><code>{project.path}</code></button>)}
          <span className="sr-only" role="status">{t('choiceCount',matches.length)}</span>
          {!matches.length && <p className="field-hint" role="status">{t(query.trim() || eligible.length ? 'projectSearchEmpty' : 'allProjectsAlreadyAdded')}</p>}
        </div>
      </div> : <p className="field-hint">{t('noRegisteredProjects')}</p>}
  </fieldset>
}

export function ProjectList({projects,selected,adding,select,add,loaded=true}:{
  projects:Project[]; loaded?:boolean; selected?:string; adding:boolean; select:(id:string)=>void; add:()=>void
}) {
  const [query,setQuery]=useState('')
  const term=query.trim().toLowerCase()
  const shown=term ? projects.filter(p=>p.name.toLowerCase().includes(term) || p.path.toLowerCase().includes(term)) : projects
  return <section className="nav-group" aria-label={t('projects')}>
    <div className="nav-heading"><h2>{t('projects')}</h2>
      <IconButton variant="accent" data-nav-add size="xs" label={t('addProjects')} title={t('addProjects')} aria-current={adding ? 'page' : undefined} onClick={add} icon="add"/></div>
    {projects.length>0 && <Input type="search" variant="compact" data-nav-search aria-label={t('searchProjects')} placeholder={t('searchInProject', plural(projects.length,t('projectNoun'),t('projectsNoun')))} autoComplete="off"
      value={query} onChange={e=>setQuery(e.target.value)}/>}
    {loaded && !projects.length && <p className="nav-empty">{t('noProjectsYet')}</p>}
    {shown.map(p=><button type="button" key={p.id} className="nav-entry" aria-current={!adding && p.id===selected ? 'page' : undefined} onClick={()=>select(p.id)}>
      <span className="nav-entry-name">{p.name}</span>
      <small>{p.reference}</small>
      {p.workspaces.length>0 && <span className="nav-count" title={t('projectLocationPrefix')+p.workspaces.length+(p.workspaces.length>1 ? ' atividades' : ' atividade')}>{p.workspaces.length}</span>}
    </button>)}
    {term && !shown.length && <p className="nav-empty">{t('noProjectsFound')}</p>}
  </section>
}

export function ProjectAdd({environmentId,registered,onSaved}:{environmentId:string;registered:string[];onSaved:(paths:string[])=>Promise<void>}) {
  return <Page title={t('addProjects')} lede={t('projectFolderSelectionHint')}>
    <CloneForm environmentId={environmentId} registered={registered} onSaved={onSaved}/>
  </Page>
}

export function ProjectDetail({project,reviewRemoval,refresh,activities,openActivity}:{
  project:Project; reviewRemoval:Review; refresh:()=>Promise<unknown>; activities:Activity[]; openActivity:(activity:Activity)=>void
}) {
  const detail=useProjectDetails(project,refresh)
  const {info,pending,failure,loading}=detail
  const busy=pending.busy
  const [invalidOrigin,invalidate]=useState<string>()
  const github=info?.remote?.host==='github.com'&&githubRepository(info.remote.url)
  const uses=project.workspaces.length
  const used=activities.filter(a=>project.workspaces.includes(a.id))
  const branches=info?.branches??[]
  const available=branches.includes(project.reference)
  const missing=(field:string)=>!info||!!info.unavailable?.includes(field)
  const unavailable=t(loading&&!info?'loading':'unavailable')
  const locked=!!busy||loading||!info
  const syncLocked=locked||missing('remote')||missing('upstream')||!!info?.busy||!!pending.sync
  const editorIssue=pending.editor
  const saveIssue=pending.save?.issue
  const remote=info?.remote?.url===invalidOrigin||info?.remote?.host==='github.com'&&!github?undefined:info?.remote
  const syncUnavailable=missing('upstream')||!!pending.sync&&(
    pending.sync.issue.outcome==='unknown'||pending.sync.operation==='project.fetch'||!info?.ahead&&!info?.behind)
  const sync=!info ? '…' : !info.upstream ? t('noRemoteBranch') : !info.ahead && !info.behind ? t('upToDate') :
    [info.behind ? info.behind+t('commitsBehindSuffix') : '',info.ahead ? info.ahead+t('commitsAheadSuffix') : ''].filter(Boolean).join(', ')
  return <Page title={project.name} className="project-detail"
    titleExtra={info?.tag && (remote && github ? <a className="project-tag" href={remote.url+'/releases/tag/'+encodeURIComponent(info.tag)} target="_blank" rel="noreferrer"
      title={t('latestTagOnBranch')+project.reference}>{info.tag}</a> : <span className="project-tag" title={t('latestTagOnBranch')+project.reference}>{info.tag}</span>)}
    actions={<>
      {remote ? <a className="button-link" href={remote.url} target="_blank" rel="noreferrer"><Icon name="external"/>{github ? 'GitHub' : remote.host}</a> :
        <Button disabled title={missing('remote')?unavailable:t('missingOriginRemote')}><Icon name="external"/>GitHub</Button>}
      <Button disabled={locked||editorIssue?.outcome==='unknown'} onClick={()=>void detail.editor()}>
        <Icon name="code"/>{busy==='editor' ? t('openingProject') : 'VS Code'}</Button>
      <Button disabled={syncLocked} onClick={()=>void detail.sync('project.fetch')}>
        <Icon name="refresh"/>{busy==='fetch' ? t('searching') : 'Git fetch'}</Button>
      <Button disabled={syncLocked||!info?.upstream||missing('changes')} title={missing('upstream')?unavailable:info && !info.upstream ? t('currentBranchHasNoRemote') : t('pullCommitsFromPrefix')+(info?.upstream ?? 'origin')+t('fastForwardOnlySuffix')} onClick={()=>void detail.sync('project.pull')}><Icon name="pull"/>{busy==='pull' ? t('pulling') : 'Git pull'}</Button>
    </>}>
    {failure&&<ProjectDetailIssue issue={failure} retry={detail.retry} busy={loading||!!busy}/>}
    {pending.sync&&<ProjectSyncIssue issue={pending.sync.issue} busy={loading||!!busy}
      retry={()=>{if(pending.sync)void detail.sync(pending.sync.operation)}}
      dismiss={pending.sync.reviewed?()=>detail.dismiss('sync'):undefined}/>}
    {info?.busy&&!pending.sync&&<div className="project-sync-busy">
      <p role="status">{t('projectSyncRunning')}</p>
      <Button size="sm" loading={loading} onClick={detail.retry}>{t('projectSyncVerify')}</Button>
    </div>}
    {editorIssue&&<ProjectDetailIssue issue={editorIssue} retry={()=>void detail.editor()}
      dismiss={()=>detail.dismiss('editor')} busy={!!busy||(editorIssue.outcome!=='unknown'&&locked)}/>}
    <dl className="project-facts">
      <div><dt>{t('currentBranch')}</dt><dd>{info ? info.current || t('detachedHead') : unavailable}</dd></div>
      <div><dt>{info?.upstream ? t('syncWithRemote')+info.upstream : t('sync')}</dt><dd data-unavailable={syncUnavailable}>{syncUnavailable?unavailable:sync}</dd></div>
      <div><dt>{t('localChanges')}</dt><dd data-unavailable={missing('changes')}>{!info||missing('changes') ? unavailable : info.changes ? plural(info.changes,t('fileNoun'),t('filesNoun')) : t('none')}</dd></div>
      <div><dt>{t('lastFetch')}</dt><dd data-unavailable={missing('fetchedAt')}>{!info||missing('fetchedAt') ? unavailable : info.fetchedAt ? <time dateTime={iso(info.fetchedAt)}>{ago(info.fetchedAt)}</time> : t('never')}</dd></div>
    </dl>
    <div className="project-columns">
      <div className="project-main">
        <section><h2>{t('defaultBranch')}</h2>
          <p>{t('defaultBranchHint')}</p>
          {info&&<BranchPicker name={project.name} label={t('defaultBranchForProject')+project.name} reference={available?project.reference:''}
            branches={branches} disabled={locked||saveIssue?.outcome==='unknown'} change={reference=>void detail.save(reference)}/>}
          {info&&!available&&!saveIssue&&<ProjectDetailIssue issue={detailFailure('project.details','projectBranchUnavailable',undefined,'changed')}
            retry={detail.retry} busy={locked}/>}
          {saveIssue&&<ProjectDetailIssue issue={saveIssue} busy={!!busy||loading} dismiss={()=>detail.dismiss('save')}
            retry={()=>void detail.save('',pending.save)}/>}
        </section>
        {github&&info?.remote&&<ProjectPulls key={JSON.stringify([project.environmentId,project.id,project.path,info.remote.url])}
          project={project} origin={info.remote.url} invalidate={invalidate} reload={detail.retryRemote}/>}
      </div>
      <aside className="project-side">
        <section><h2>{uses ? t('projectUsedInPrefix')+plural(uses,t('activityNoun'),t('activitiesNoun')) : t('activities')}</h2>
          {used.length ? <div className="project-activities">
            {used.map(a=><Button key={a.id} onClick={()=>openActivity(a)}><span>{a.title}</span>{a.archived && <small>{t('archived')}</small>}</Button>)}
          </div> : !uses&&<p>{t('noActivitiesUseThisProject')}</p>}
          {uses>used.length&&<p>{t('removalHiddenActivities')}</p>}
        </section>
        {github&&remote&&<section><h2>{t('onGithub')}</h2>
          <nav className="project-links" aria-label={t('projectLinksPrefix')+project.name+t('onGitHubSuffix')}>
            {[['issues','Issues'],['actions','Actions'],['branches','Branches'],['releases','Releases']].map(([path,label])=>
              <a key={path} href={remote!.url+'/'+path} target="_blank" rel="noreferrer">{label}<Icon name="external"/></a>)}
          </nav>
        </section>}
        <ProjectRemoval project={project} review={reviewRemoval} blocked={!!busy}/>
      </aside>
    </div>
  </Page>
}

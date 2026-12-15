import { t } from '../settings/text'
import { useCallback, useEffect, useId, useRef, useState, type CSSProperties, type Dispatch, type KeyboardEvent, type SetStateAction } from 'react'
import {invoke} from './request'
import {CloneForm} from './CloneForm'
import {BranchPicker} from './BranchPicker'
import {projectMatches} from './projectMatches'
import {Icon} from '../Icon'
import type {Activity} from '../workspaces/WorkspaceForm'
import {Page} from '../ui/Page'
import {ConfirmDialog} from '../ui/Dialog'
import {ago,iso,plural} from '../ui/format'
import {errorText} from '../ui/useAction'
export {invoke} from './request'

export interface Project { id: string; name: string; reference: string; path: string; environmentId: string; workspaces: string[] }
export interface Selection { projectId: string; reference: string }
export interface CatalogData { projects: Project[] }

export function useCatalog(environmentId?: string) {
  const [catalog, setCatalog] = useState<CatalogData>({projects:[]})
  const [loaded, setLoaded] = useState(false)
  const [error, setError] = useState('')
  const refresh = useCallback(async () => {
    if(!environmentId)return []
    const projects=(await invoke(environmentId,'catalog.list')).projects as Project[]
    setCatalog({projects});setLoaded(true)
    return projects
  },[environmentId])
  useEffect(() => { void refresh().catch(err => setError(errorText(err))) },[refresh])
  return {catalog,loaded,error,setError,refresh}
}

export function ProjectPicker({catalog, selection, change}: {
  catalog:CatalogData; selection:Selection[]; change:Dispatch<SetStateAction<Selection[]>>
}) {
  const [query,setQuery]=useState('')
  const id=useId()
  const anchor={'--menu-anchor':`--project${id.replace(/[^a-zA-Z0-9_-]/g,'')}`} as CSSProperties
  const search=useRef<HTMLInputElement>(null)
  const picker=useRef<HTMLDivElement>(null)
  const menu=useRef<HTMLDivElement>(null)
  const {eligible,matches}=projectMatches(catalog,selection,query)
  function show(){if(menu.current && !menu.current.matches(':popover-open'))menu.current.showPopover()}
  const close=useCallback(()=>{if(menu.current?.matches(':popover-open'))menu.current.hidePopover()},[])
  useEffect(()=>{
    const dismiss=(event:PointerEvent)=>{if(event.target instanceof Node && !picker.current?.contains(event.target))close()}
    document.addEventListener('pointerdown',dismiss,true)
    return ()=>document.removeEventListener('pointerdown',dismiss,true)
  },[close])
  const selectReference=useCallback((projectId:string,update:(current:string)=>string)=>{
    change(current=>current.map(entry=>entry.projectId===projectId ? {...entry,reference:update(entry.reference)} : entry))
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
    if(event.key==='Enter'){
      event.preventDefault()
      if(menu.current?.matches(':popover-open') && matches[0])add(matches[0])
    }
    if(event.key==='ArrowDown'){
      event.preventDefault();show();menu.current?.querySelector<HTMLButtonElement>('button')?.focus()
    }
  }
  return <fieldset className="project-picker"><legend>{t('projects')}</legend>
    {selection.map(({projectId,reference})=>{
      const project=catalog.projects.find(item=>item.id===projectId)
      return project && <div key={projectId} className="picked-project">
        <span>{project.name}</span>
        <ProjectReference project={project} reference={reference} change={selectReference}/>
        <button type="button" className="icon-button" aria-label={t('removeProjectPrefix')+project.name}
          onClick={()=>change(current=>current.filter(entry=>entry.projectId!==projectId))}><Icon name="close"/></button>
      </div>
    })}
    {catalog.projects.length ?
      // biome-ignore lint/a11y/noStaticElementInteractions: Escape closes the suggestions from either the field or its buttons.
      <div className="project-search" ref={picker} onKeyDown={keyDown} onBlur={event=>{
        if(event.relatedTarget && !event.currentTarget.contains(event.relatedTarget))close()
      }}>
        <input ref={search} type="search" className="menu-trigger" style={anchor} aria-controls={id}
          aria-label={t('searchProjects')} placeholder={t('searchForAProjectToAdd')} autoComplete="off" value={query}
          onChange={event=>{setQuery(event.target.value);show()}} onFocus={show} onClick={show}/>
        <div ref={menu} id={id} popover="manual" className="menu below project-matches" style={anchor}>
          {matches.map(project=><button type="button" key={project.id} onClick={()=>add(project)}>
            <strong>{project.name}</strong><code>{project.path}</code></button>)}
          {!matches.length && <p className="field-hint" role="status">{t(query.trim() || eligible.length ? 'projectSearchEmpty' : 'allProjectsAlreadyAdded')}</p>}
        </div>
      </div> : <p className="field-hint">{t('noRegisteredProjects')}</p>}
  </fieldset>
}

function ProjectReference({project,reference,change}:{
  project:Project; reference:string; change:(projectId:string,update:(current:string)=>string)=>void
}) {
  const {id,name,path,environmentId,reference:preferred}=project
  const [branches,setBranches]=useState<string[]>()
  const [error,setError]=useState('')
  useEffect(()=>{
    let active=true
    void invoke(environmentId,'project.branches',{path}).then(result=>{
      if(!active)return
      const available=result.branches as string[]
      change(id,current=>available.includes(current) ? current : available.includes(preferred) ? preferred : '')
      setBranches(available);setError('')
    }).catch(err=>{
      if(!active)return
      change(id,()=>'');setError(errorText(err))
    })
    return ()=>{active=false}
  },[environmentId,path,preferred,id,change])
  if(error)return <p role="alert">{error}</p>
  if(!branches)return <p className="field-hint" role="status">{t('loading')}</p>
  return <BranchPicker name={name} branches={branches} reference={reference} change={value=>change(id,()=>value)}/>
}

export function ProjectList({projects,selected,adding,select,add}:{
  projects:Project[]; selected?:string; adding:boolean; select:(id:string)=>void; add:()=>void
}) {
  const [query,setQuery]=useState('')
  const term=query.trim().toLowerCase()
  const shown=term ? projects.filter(p=>p.name.toLowerCase().includes(term) || p.path.toLowerCase().includes(term)) : projects
  return <section className="nav-group" aria-label={t('projects')}>
    <div className="nav-heading"><h2>{t('projects')}</h2>
      <button type="button" className="nav-add" aria-label={t('addProjects')} title={t('addProjects')} aria-current={adding ? 'page' : undefined} onClick={add}><Icon name="add"/></button></div>
    {projects.length>0 && <input type="search" className="nav-search" aria-label={t('searchProjects')} placeholder={t('searchInProject', plural(projects.length,t('projectNoun'),t('projectsNoun')))} autoComplete="off"
      value={query} onChange={e=>setQuery(e.target.value)}/>}
    {!projects.length && <p className="nav-empty">{t('noProjectsYet')}</p>}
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

interface Details {
  branches:string[]; current:string; remote?:{host:string;url:string}; upstream:string; ahead?:number; behind?:number
  changes:number; fetchedAt?:number; tag:string
}
interface Pull { number:number; title:string; author:string; branch:string; url:string; draft:boolean; updatedAt:number }

function BranchField({label,value,branches,disabled,save}:{label:string;value:string;branches:string[];disabled:boolean;save:(branch:string)=>void}) {
  const id=useId()
  const input=useRef<HTMLInputElement>(null)
  const [text,setText]=useState<string>()
  function pick(branch:string){ input.current?.blur(); if(branch!==value)save(branch) }
  return <div className="branch-field" style={{width:`min(100%, calc(${Math.max(value.length,12)}ch + 54px))`}}>
    <input ref={input} list={id} aria-label={label} title={value} placeholder={value} value={text ?? value} disabled={disabled}
      spellCheck={false} autoComplete="off" onFocus={()=>setText('')} onBlur={()=>setText(undefined)}
      onChange={e=>{
        const typed=e.target.value
        if(branches.includes(typed) && (e.nativeEvent as InputEvent).inputType!=='insertText')pick(typed)
        else setText(typed)
      }}
      onKeyDown={e=>{
        if(e.key==='Escape')e.currentTarget.blur()
        if(e.key!=='Enter')return
        e.preventDefault()
        const term=(text ?? '').trim().toLowerCase()
        const match=term && (branches.find(b=>b.toLowerCase()===term) ?? branches.find(b=>b.toLowerCase().includes(term)))
        if(match)pick(match)
      }}/>
    <button type="button" className="branch-toggle" aria-label={t('showBranches')} tabIndex={-1} disabled={disabled}
      onMouseDown={e=>e.preventDefault()} onClick={()=>{input.current?.focus();try { input.current?.showPicker() } catch { input.current?.focus() }}}><Icon name="chevron"/></button>
    <datalist id={id}>{branches.map(branch=><option key={branch} value={branch}/>)}</datalist>
  </div>
}

export function ProjectDetail({project,environmentId,refresh,activities,openActivity}:{
  project:Project; environmentId:string; refresh:()=>Promise<unknown>; activities:Activity[]; openActivity:(activity:Activity)=>void
}) {
  const [info,setInfo]=useState<Details>()
  const [busy,setBusy]=useState<'save'|'fetch'|'pull'|'editor'|'remove'>()
  const [error,setError]=useState('')
  const [removing,setRemoving]=useState(false)
  const [pulls,setPulls]=useState<{list?:Pull[];error?:string}>({})
  const load=useCallback((action:string)=>invoke(environmentId,action,{path:project.path,reference:project.reference})
    .then(data=>setInfo(data as unknown as Details)),[environmentId,project.path,project.reference])
  useEffect(()=>{ void load('project.details').catch(err=>setError(errorText(err))) },[load])
  const github=info?.remote?.host==='github.com'
  useEffect(()=>{
    if(!github)return
    void invoke(environmentId,'project.pulls',{path:project.path}).then(data=>setPulls({list:data.pulls as Pull[]}))
      .catch(err=>setPulls({error:errorText(err)}))
  },[github,environmentId,project.path])
  async function run(kind:NonNullable<typeof busy>,action:()=>Promise<unknown>,reload=true){
    setBusy(kind);setError('')
    try { await action(); if(reload)await refresh(); return true } catch(err) { setError(errorText(err)); return false } finally { setBusy(undefined) }
  }
  const used=activities.filter(a=>project.workspaces.includes(a.id))
  const known=info?.branches ?? []
  const branches=known.includes(project.reference) ? known : [project.reference,...known]
  const remote=info?.remote
  const sync=!info ? '…' : !info.upstream ? t('noRemoteBranch') : !info.ahead && !info.behind ? t('upToDate') :
    [info.behind ? info.behind+t('commitsBehindSuffix') : '',info.ahead ? info.ahead+t('commitsAheadSuffix') : ''].filter(Boolean).join(', ')
  return <Page title={project.name} className="project-detail"
    titleExtra={info?.tag && (remote && github ? <a className="project-tag" href={remote.url+'/releases/tag/'+encodeURIComponent(info.tag)} target="_blank" rel="noreferrer"
      title={t('latestTagOnBranch')+project.reference}>{info.tag}</a> : <span className="project-tag" title={t('latestTagOnBranch')+project.reference}>{info.tag}</span>)}
    actions={<>
      {remote ? <a className="button-link" href={remote.url} target="_blank" rel="noreferrer"><Icon name="external"/>{github ? 'GitHub' : remote.host}</a> :
        <button type="button" disabled title={t('missingOriginRemote')}><Icon name="external"/>GitHub</button>}
      <button type="button" disabled={!!busy} onClick={()=>void run('editor',()=>invoke(environmentId,'project.editor',{path:project.path}),false)}>
        <Icon name="code"/>{busy==='editor' ? t('openingProject') : 'VS Code'}</button>
      <button type="button" disabled={!!busy} onClick={()=>void run('fetch',()=>load('project.fetch'),false)}>
        <Icon name="refresh"/>{busy==='fetch' ? t('searching') : 'Git fetch'}</button>
      <button type="button" disabled={!!busy || !info?.upstream} title={info && !info.upstream ? t('currentBranchHasNoRemote') : t('pullCommitsFromPrefix')+(info?.upstream ?? 'origin')+t('fastForwardOnlySuffix')}
        onClick={()=>void run('pull',()=>load('project.pull'),false)}><Icon name="pull"/>{busy==='pull' ? t('pulling') : 'Git pull'}</button>
    </>}>
    <dl className="project-facts">
      <div><dt>{t('currentBranch')}</dt><dd>{info ? info.current || t('detachedHead') : '…'}</dd></div>
      <div><dt>{info?.upstream ? t('syncWithRemote')+info.upstream : t('sync')}</dt><dd>{sync}</dd></div>
      <div><dt>{t('localChanges')}</dt><dd>{!info ? '…' : info.changes ? plural(info.changes,t('fileNoun'),t('filesNoun')) : t('none')}</dd></div>
      <div><dt>{t('lastFetch')}</dt><dd>{!info ? '…' : info.fetchedAt ? <time dateTime={iso(info.fetchedAt)}>{ago(info.fetchedAt)}</time> : t('never')}</dd></div>
    </dl>
    {error && <p role="alert">{error}</p>}
    <div className="project-columns">
      <div className="project-main">
        <section><h2>{t('defaultBranch')}</h2>
          <p>{t('defaultBranchHint')}</p>
          <BranchField label={t('defaultBranchForProject')+project.name} value={project.reference} branches={branches} disabled={!!busy}
            save={reference=>void run('save',()=>invoke(environmentId,'project.save',{path:project.path,reference}))}/>
        </section>
        {github && <section><div className="section-heading"><h2>{t('recentPullRequests')}</h2>
            <a href={remote!.url+'/pulls'} target="_blank" rel="noreferrer">{t('viewOnGithub')}</a></div>
          {pulls.error && <p role="alert">{pulls.error}</p>}
          {!pulls.list && !pulls.error && <p role="status">{t('loading')}</p>}
          {pulls.list && !pulls.list.length && <p>{t('noOpenPullRequests')}</p>}
          {pulls.list && pulls.list.length>0 && <ol className="project-pulls">
            {pulls.list.map(p=><li key={p.number}><a href={p.url} target="_blank" rel="noreferrer">
              <code>#{p.number}</code>
              <span>{p.title}{p.draft && <small className="draft">{t('draft')}</small>}</span>
              <small>{p.branch}{t('pullRequestAuthorPrefix')} {p.author}{t('pullRequestUpdatedPrefix')} <time dateTime={iso(p.updatedAt)}>{ago(p.updatedAt)}</time></small>
            </a></li>)}
          </ol>}
        </section>}
      </div>
      <aside className="project-side">
        <section><h2>{used.length ? t('projectUsedInPrefix')+plural(used.length,t('activityNoun'),t('activitiesNoun')) : t('activities')}</h2>
          {used.length ? <div className="project-activities">
            {used.map(a=><button type="button" key={a.id} onClick={()=>openActivity(a)}><span>{a.title}</span>{a.archived && <small>{t('archived')}</small>}</button>)}
          </div> : <p>{t('noActivitiesUseThisProject')}</p>}
        </section>
        {github && <section><h2>{t('onGithub')}</h2>
          <nav className="project-links" aria-label={t('projectLinksPrefix')+project.name+t('onGitHubSuffix')}>
            {[['issues','Issues'],['actions','Actions'],['branches','Branches'],['releases','Releases']].map(([path,label])=>
              <a key={path} href={remote!.url+'/'+path} target="_blank" rel="noreferrer">{label}<Icon name="external"/></a>)}
          </nav>
        </section>}
        <section className="project-remove"><h2>{t('removeProject')}</h2>
          <p>{used.length ? t('removeProjectFromActivitiesHint') : t('unregisterProjectHint')}</p>
          <button type="button" className="danger" disabled={!!busy || used.length>0} onClick={()=>setRemoving(true)}>{t('removeProject')}</button>
        </section>
      </aside>
    </div>
    {removing && <ConfirmDialog title={t('confirmRemoveNamedProject', project.name)} confirm={t('removeProject')} tone="danger" busy={busy==='remove'}
      onClose={()=>setRemoving(false)} onConfirm={()=>void run('remove',()=>invoke(environmentId,'project.remove',{projectId:project.id})).then(()=>setRemoving(false))}>
      <p>{t('projectFolderPrefix')} <code>{project.path}</code> {t('projectFolderRetainedSuffix')}</p>
    </ConfirmDialog>}
  </Page>
}

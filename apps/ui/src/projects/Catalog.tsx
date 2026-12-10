import { useCallback, useEffect, useId, useRef, useState } from 'react'
import {invoke} from './request'
import {CloneForm} from './CloneForm'
import {Icon} from '../Icon'
import type {Activity} from '../workspaces/WorkspaceForm'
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
  useEffect(() => { void refresh().catch(err => setError(String(err))) },[refresh])
  return {catalog,loaded,error,setError,refresh}
}

export function ProjectPicker({catalog, selection, change}: {
  catalog:CatalogData; selection:Selection[]; change:(entries:Selection[])=>void
}) {
  const [query,setQuery]=useState('')
  const picked=selection.map(s=>({...s,project:catalog.projects.find(p=>p.id===s.projectId)})).filter(s=>s.project)
  const term=query.trim().toLowerCase()
  const matches=term ? catalog.projects.filter(p=>!selection.some(s=>s.projectId===p.id) &&
    (p.name.toLowerCase().includes(term) || p.path.toLowerCase().includes(term))).slice(0,8) : []
  const add=(project:Project)=>{change([...selection,{projectId:project.id,reference:project.reference}]);setQuery('')}
  return <fieldset className="project-picker"><legend>Projetos</legend>
    {picked.map(({project,reference,projectId})=><div key={projectId} className="picked-project">
      <span>{project!.name}</span>
      <input aria-label={'Referência de '+project!.name} required value={reference}
        onChange={e=>change(selection.map(s=>s.projectId===projectId ? {...s,reference:e.target.value} : s))}/>
      <button type="button" className="icon-button" aria-label={'Remover '+project!.name} onClick={()=>change(selection.filter(s=>s.projectId!==projectId))}><Icon name="close"/></button>
    </div>)}
    {catalog.projects.length ? <input type="search" aria-label="Buscar projeto" placeholder="Buscar projeto para adicionar" value={query}
      onChange={e=>setQuery(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();if(matches[0])add(matches[0])}}}/> :
      <p className="field-hint">Nenhum projeto cadastrado.</p>}
    {term && <div className="project-matches">
      {matches.map(project=><button type="button" key={project.id} onClick={()=>add(project)}>
        <strong>{project.name}</strong><code>{project.path}</code></button>)}
      {!matches.length && <p className="field-hint">Nenhum projeto encontrado.</p>}
    </div>}
  </fieldset>
}

export function ProjectList({projects,selected,adding,select,add}:{
  projects:Project[]; selected?:string; adding:boolean; select:(id:string)=>void; add:()=>void
}) {
  const [query,setQuery]=useState('')
  const term=query.trim().toLowerCase()
  const shown=term ? projects.filter(p=>p.name.toLowerCase().includes(term) || p.path.toLowerCase().includes(term)) : projects
  return <section className="nav-group" aria-label="Projetos">
    <div className="nav-heading"><h2>Projetos<span className="nav-count">{projects.length}</span></h2>
      <button type="button" className="nav-add" aria-label="Adicionar projetos" title="Adicionar projetos" aria-current={adding ? 'page' : undefined} onClick={add}><Icon name="add"/></button></div>
    {projects.length>0 && <input type="search" className="nav-search" aria-label="Buscar projeto" placeholder={'Buscar em '+projects.length+' projetos'}
      value={query} onChange={e=>setQuery(e.target.value)}/>}
    {!projects.length && <p className="nav-empty">Nenhum projeto ainda</p>}
    {shown.map(p=><button type="button" key={p.id} className="nav-entry" aria-current={!adding && p.id===selected ? 'page' : undefined} onClick={()=>select(p.id)}>
      <span className="nav-entry-name">{p.name}</span>
      <small>{p.reference}</small>
      {p.workspaces.length>0 && <span className="nav-count" title={'Em '+p.workspaces.length+(p.workspaces.length>1 ? ' atividades' : ' atividade')}>{p.workspaces.length}</span>}
    </button>)}
    {term && !shown.length && <p className="nav-empty">Nenhum projeto encontrado</p>}
  </section>
}

export function ProjectAdd({environmentId,registered,onSaved}:{environmentId:string;registered:string[];onSaved:(paths:string[])=>Promise<void>}) {
  return <section className="management project-add" aria-label="Adicionar projetos">
    <h2>Adicionar projetos</h2>
    <p className="field-hint">Escolha as pastas dos clones Git e a branch padrão de cada um.</p>
    <CloneForm environmentId={environmentId} registered={registered} onSaved={onSaved}/>
  </section>
}

interface Details {
  branches:string[]; current:string; remote?:{host:string;url:string}; upstream:string; ahead?:number; behind?:number
  changes:number; fetchedAt?:number; tag:string
}
interface Pull { number:number; title:string; author:string; branch:string; url:string; draft:boolean; updatedAt:number }

const relative=new Intl.RelativeTimeFormat('pt-BR',{numeric:'auto'})
const units=[['year',31536000],['month',2592000],['week',604800],['day',86400],['hour',3600],['minute',60]] as const
function ago(time:number){
  const seconds=(time-Date.now())/1000
  const unit=units.find(([,size])=>Math.abs(seconds)>=size)
  return unit ? relative.format(Math.round(seconds/unit[1]),unit[0]) : 'agora'
}
const plural=(n:number,one:string,many:string)=>n+' '+(n===1 ? one : many)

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
    <button type="button" className="branch-toggle" aria-label="Mostrar branches" tabIndex={-1} disabled={disabled}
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
  const [pulls,setPulls]=useState<{list?:Pull[];error?:string}>({})
  const load=useCallback((action:string)=>invoke(environmentId,action,{path:project.path,reference:project.reference})
    .then(data=>setInfo(data as unknown as Details)),[environmentId,project.path,project.reference])
  useEffect(()=>{ void load('project.details').catch(err=>setError((err as Error).message)) },[load])
  const github=info?.remote?.host==='github.com'
  useEffect(()=>{
    if(!github)return
    void invoke(environmentId,'project.pulls',{path:project.path}).then(data=>setPulls({list:data.pulls as Pull[]}))
      .catch(err=>setPulls({error:(err as Error).message}))
  },[github,environmentId,project.path])
  async function run(kind:NonNullable<typeof busy>,action:()=>Promise<unknown>,reload=true){
    setBusy(kind);setError('')
    try { await action(); if(reload)await refresh() } catch(err) { setError((err as Error).message) } finally { setBusy(undefined) }
  }
  const used=activities.filter(a=>project.workspaces.includes(a.id))
  const known=info?.branches ?? []
  const branches=known.includes(project.reference) ? known : [project.reference,...known]
  const remote=info?.remote
  const sync=!info ? '…' : !info.upstream ? 'Sem branch remota' : !info.ahead && !info.behind ? 'Em dia' :
    [info.behind ? info.behind+' atrás' : '',info.ahead ? info.ahead+' à frente' : ''].filter(Boolean).join(', ')
  return <section className="project-detail" aria-label={project.name}>
    <header className="project-header">
      <div className="project-title"><h2>{project.name}</h2>
        {info?.tag && (remote && github ? <a className="project-tag" href={remote.url+'/releases/tag/'+encodeURIComponent(info.tag)} target="_blank" rel="noreferrer"
          title={'Última tag em '+project.reference}>{info.tag}</a> : <span className="project-tag" title={'Última tag em '+project.reference}>{info.tag}</span>)}</div>
      <div className="project-actions">
        {remote ? <a className="button-link" href={remote.url} target="_blank" rel="noreferrer"><Icon name="external"/>{github ? 'GitHub' : remote.host}</a> :
          <button type="button" disabled title="O clone não tem remote origin"><Icon name="external"/>GitHub</button>}
        <button type="button" disabled={!!busy} onClick={()=>void run('editor',()=>invoke(environmentId,'project.editor',{path:project.path}),false)}>
          <Icon name="code"/>{busy==='editor' ? 'Abrindo…' : 'VS Code'}</button>
        <button type="button" disabled={!!busy} onClick={()=>void run('fetch',()=>load('project.fetch'),false)}>
          <Icon name="refresh"/>{busy==='fetch' ? 'Buscando…' : 'Git fetch'}</button>
        <button type="button" disabled={!!busy || !info?.upstream} title={info && !info.upstream ? 'A branch atual não tem branch remota' : 'Traz os commits de '+(info?.upstream ?? 'origin')+' sem criar merge'}
          onClick={()=>void run('pull',()=>load('project.pull'),false)}><Icon name="pull"/>{busy==='pull' ? 'Puxando…' : 'Git pull'}</button>
      </div>
    </header>
    <dl className="project-facts">
      <div><dt>Branch atual</dt><dd>{info ? info.current || 'HEAD destacado' : '…'}</dd></div>
      <div><dt>{info?.upstream ? 'Sincronia com '+info.upstream : 'Sincronia'}</dt><dd>{sync}</dd></div>
      <div><dt>Alterações locais</dt><dd>{!info ? '…' : info.changes ? plural(info.changes,'arquivo','arquivos') : 'Nenhuma'}</dd></div>
      <div><dt>Último fetch</dt><dd>{!info ? '…' : info.fetchedAt ? <time dateTime={new Date(info.fetchedAt).toISOString()}>{ago(info.fetchedAt)}</time> : 'Nunca'}</dd></div>
    </dl>
    <div className="project-columns">
      <div className="project-main">
        <section><h3>Branch padrão</h3>
          <p>Ponto de partida das novas atividades com este projeto.</p>
          <BranchField label={'Branch padrão de '+project.name} value={project.reference} branches={branches} disabled={!!busy}
            save={reference=>void run('save',()=>invoke(environmentId,'project.save',{path:project.path,reference}))}/>
        </section>
        {github && <section><div className="section-heading"><h3>Pull requests mais recentes</h3>
            <a href={remote!.url+'/pulls'} target="_blank" rel="noreferrer">Ver no GitHub</a></div>
          {pulls.error && <p>{pulls.error}</p>}
          {!pulls.list && !pulls.error && <p>Carregando…</p>}
          {pulls.list && !pulls.list.length && <p>Nenhum pull request aberto.</p>}
          {pulls.list && pulls.list.length>0 && <ol className="project-pulls">
            {pulls.list.map(p=><li key={p.number}><a href={p.url} target="_blank" rel="noreferrer">
              <code>#{p.number}</code>
              <span>{p.title}{p.draft && <small className="draft">Rascunho</small>}</span>
              <small>{p.branch}, por {p.author}, atualizado <time dateTime={new Date(p.updatedAt).toISOString()}>{ago(p.updatedAt)}</time></small>
            </a></li>)}
          </ol>}
        </section>}
      </div>
      <aside className="project-side">
        <section><h3>{used.length ? 'Usado em '+plural(used.length,'atividade','atividades') : 'Atividades'}</h3>
          {used.length ? <div className="project-activities">
            {used.map(a=><button type="button" key={a.id} onClick={()=>openActivity(a)}><span>{a.title}</span>{a.archived && <small>Arquivada</small>}</button>)}
          </div> : <p>Nenhuma atividade usa este projeto.</p>}
        </section>
        {github && <section><h3>No GitHub</h3>
          <nav className="project-links" aria-label={'Links de '+project.name+' no GitHub'}>
            {[['issues','Issues'],['actions','Actions'],['branches','Branches'],['releases','Releases']].map(([path,label])=>
              <a key={path} href={remote!.url+'/'+path} target="_blank" rel="noreferrer">{label}<Icon name="external"/></a>)}
          </nav>
        </section>}
        <section className="project-remove"><h3>Remover projeto</h3>
          <p>{used.length ? 'A pasta continua no disco. Tire o projeto das atividades acima para liberar a remoção.' : 'A pasta continua no disco; só o cadastro sai do Mirai.'}</p>
          <button type="button" disabled={!!busy || used.length>0} onClick={()=>void run('remove',()=>invoke(environmentId,'project.remove',{projectId:project.id}))}>Remover</button>
        </section>
      </aside>
    </div>
    {error && <p role="alert">{error}</p>}
  </section>
}

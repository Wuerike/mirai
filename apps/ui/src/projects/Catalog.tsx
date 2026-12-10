import { useEffect, useState, type FormEvent } from 'react'
import { command, type Data } from '@mirai/contracts'

export interface Project { id: string; name: string; reference: string; path: string; environmentId: string }
export interface Selection { projectId: string; reference: string }
interface Group { id: string; name: string }
export interface CatalogData { projects: Project[]; groups: Group[] }

export function invoke(environmentId: string, action: string, payload: Data = {}) {
  return window.mirai!.command(command(action,{environmentId},payload))
}
export function useCatalog(environmentId: string) {
  const [catalog, setCatalog] = useState<CatalogData>({projects:[],groups:[]})
  const [error, setError] = useState('')
  const [revision, refresh] = useState(0)
  useEffect(() => {
    let active = true
    invoke(environmentId,'catalog.list').then(data => {
      if (active) setCatalog({ projects:data.projects as Project[], groups:data.groups as Group[] })
    }).catch(err => { if (active) setError(String(err)) })
    return () => { active = false }
  },[environmentId,revision])
  return {catalog, error, setError, refresh: () => refresh(n => n+1)}
}

export function ProjectPicker({environmentId, catalog, selection, change, editReferences=true, onError}: {
  environmentId:string; catalog:CatalogData; selection:Selection[]; change:(entries:Selection[])=>void
  editReferences?:boolean; onError:(error:string)=>void
}) {
  const [loading, setLoading] = useState(false)
  async function group(id: string) {
    if (!id) return
    setLoading(true)
    try { change((await invoke(environmentId,'group.apply',{groupId:id})).selection as Selection[]) }
    catch (err) { onError(String(err)) } finally { setLoading(false) }
  }
  return <fieldset disabled={loading}><legend>Seleção de projetos</legend>
    {catalog.groups.length > 0 && <label>Usar grupo<select value="" onChange={e => void group(e.target.value)}>
      <option value="">Escolher grupo</option>{catalog.groups.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}
    </select></label>}
    {catalog.projects.map(project => {
      const picked = selection.find(s => s.projectId === project.id)
      return <div key={project.id}><label className="check-row"><input type="checkbox" checked={!!picked}
        onChange={e => change(e.target.checked ? [...selection,{projectId:project.id,reference:project.reference}] :
          selection.filter(s => s.projectId !== project.id))}/>{project.name}</label>
        {picked && editReferences && <label>Referência de {project.name}<input required value={picked.reference}
          onChange={e => change(selection.map(s => s === picked ? {...s,reference:e.target.value} : s))}/></label>}
      </div>
    })}
  </fieldset>
}

export function Catalog({environmentId,label}: {environmentId:string; label:string}) {
  const {catalog,error,setError,refresh} = useCatalog(environmentId)
  const [selection, setSelection] = useState<Selection[]>([])
  async function save(e: FormEvent<HTMLFormElement>, action: string) {
    e.preventDefault()
    const form = e.currentTarget
    const payload = Object.fromEntries(new FormData(form))
    try {
      await invoke(environmentId,action,action === 'group.save' ? {...payload,projectIds:selection.map(s=>s.projectId)} : payload)
      setError(''); form.reset(); refresh()
    } catch (err) { setError(String(err)) }
  }
  return <section className="management"><h2>Projetos e grupos</h2>
    <form onSubmit={e => void save(e,'project.save')}>
      <label>Nome do projeto<input name="name" required/></label>
      <label>Caminho do clone<input name="path" required/></label>
      <label>Referência padrão<input name="reference" required placeholder="origin/main"/></label>
      <button>Salvar projeto</button></form>
    <section aria-label="Clones cadastrados">{catalog.projects.map(p => <article key={p.id}>
      <strong>{p.name}</strong><span>{label}</span><code>{p.path}</code><span>{p.reference}</span>
    </article>)}</section>
    <form onSubmit={e => void save(e,'group.save')}><h3>Grupos</h3>
      <label>Nome do grupo<input name="name" required list="group-names"/></label>
      <datalist id="group-names">{catalog.groups.map(g=><option key={g.id} value={g.name}/>)}</datalist>
      <ProjectPicker environmentId={environmentId} catalog={catalog} selection={selection} change={setSelection} editReferences={false} onError={setError}/>
      <button>Salvar grupo</button></form>
    {error && <p role="alert">{error}</p>}
  </section>
}

export function ActivitySelection({environmentId}: {environmentId:string}) {
  const {catalog,error,setError} = useCatalog(environmentId)
  const [selection, setSelection] = useState<Selection[]>([])
  return <section className="management"><h2>Nova atividade</h2>
    <ProjectPicker environmentId={environmentId} catalog={catalog} selection={selection} change={setSelection} onError={setError}/>
    {error && <p role="alert">{error}</p>}</section>
}

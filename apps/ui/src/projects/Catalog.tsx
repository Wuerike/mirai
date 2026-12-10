import { useCallback, useEffect, useState, type FormEvent } from 'react'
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
  const refresh = useCallback(async () => {
    const data = await invoke(environmentId,'catalog.list')
    setCatalog({projects:data.projects as Project[],groups:data.groups as Group[]})
  },[environmentId])
  useEffect(() => { void refresh().catch(err => setError(String(err))) },[refresh])
  return {catalog,error,setError,refresh}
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
    {!catalog.projects.length && <p className="field-hint">Nenhum projeto disponível.</p>}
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
      setError(''); form.reset(); await refresh()
    } catch (err) { setError(String(err)) }
  }
  return <section className="management catalog" aria-label="Projetos e grupos">
    <div className="catalog-layout"><section className="catalog-projects"><h3>Cadastrar projeto</h3>
    <form onSubmit={e => void save(e,'project.save')}>
      <label>Nome do projeto<input name="name" required/></label>
      <label>Caminho do clone<input name="path" required/></label>
      <label>Referência padrão<input name="reference" required placeholder="origin/main"/></label>
      <button type="submit">Salvar projeto</button></form>
    </section><section className="catalog-groups">
    <form onSubmit={e => void save(e,'group.save')}><h3>Grupos</h3>
      <label>Nome do grupo<input name="name" required list="group-names"/></label>
      <datalist id="group-names">{catalog.groups.map(g=><option key={g.id} value={g.name}/>)}</datalist>
      <ProjectPicker environmentId={environmentId} catalog={catalog} selection={selection} change={setSelection} editReferences={false} onError={setError}/>
      <button type="submit">Salvar grupo</button></form>
    </section></div>
    <section className="catalog-list" aria-label="Clones cadastrados"><h3>Clones cadastrados</h3>
      {catalog.projects.length ? catalog.projects.map(p => <article key={p.id}>
        <div><strong>{p.name}</strong><code>{p.path}</code></div><span>{label}</span><code>{p.reference}</code>
      </article>) : <p className="field-hint">Os projetos cadastrados neste ambiente aparecem aqui.</p>}
    </section>
    {error && <p role="alert">{error}</p>}
  </section>
}

import { useCallback, useEffect, useState } from 'react'
import {invoke} from './request'
import {CloneForm} from './CloneForm'
export {invoke} from './request'

export interface Project { id: string; name: string; reference: string; path: string; environmentId: string }
export interface Selection { projectId: string; reference: string }
export interface CatalogData { projects: Project[] }

export function useCatalog(environmentId: string) {
  const [catalog, setCatalog] = useState<CatalogData>({projects:[]})
  const [error, setError] = useState('')
  const refresh = useCallback(async () => {
    const data = await invoke(environmentId,'catalog.list')
    setCatalog({projects:data.projects as Project[]})
  },[environmentId])
  useEffect(() => { void refresh().catch(err => setError(String(err))) },[refresh])
  return {catalog,error,setError,refresh}
}

export function ProjectPicker({catalog, selection, change, editReferences=true}: {
  catalog:CatalogData; selection:Selection[]; change:(entries:Selection[])=>void; editReferences?:boolean
}) {
  return <fieldset><legend>Seleção de projetos</legend>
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

export function Catalog({environmentId}: {environmentId:string}) {
  const {catalog,error,refresh} = useCatalog(environmentId)
  return <section className="management catalog" aria-label="Projetos">
    <section className="catalog-projects"><h3>Cadastrar projeto</h3>
    <CloneForm environmentId={environmentId} onSaved={refresh}/>
    </section>
    <section className="catalog-list" aria-label="Clones cadastrados"><h3>Clones cadastrados</h3>
      {catalog.projects.length ? catalog.projects.map(p => <article key={p.id}>
        <div><strong>{p.name}</strong><code>{p.path}</code></div><code>{p.reference}</code>
      </article>) : <p className="field-hint">Os projetos cadastrados aparecem aqui.</p>}
    </section>
    {error && <p role="alert">{error}</p>}
  </section>
}

import { useEffect, useRef, useState, type FormEvent } from 'react'
import { command, type Event, type Target } from '@mirai/contracts'
import { invoke, ProjectPicker, type Selection, useCatalog } from '../projects/Catalog'

export interface Activity { id:string; title:string; path:string; target:Target }
export function projectActivities(events:Event[]) {
  const activities = new Map<string,Activity>()
  for (const event of events) {
    const id = event.target.workspaceId
    if (!id) continue
    if (event.kind === 'workspace.created') activities.set(id,{id,title:String(event.payload.title),path:String(event.payload.path),target:event.target})
    if (event.kind === 'session.reset') {
      const a = activities.get(id)
      if (a && a.target.sessionId === event.target.sessionId) a.target=event.target
    }
    if (event.kind === 'workspace.renamed') {
      const a = activities.get(id)
      if (a) a.title = String(event.payload.title)
    }
  }
  return [...activities.values()]
}

export function WorkspaceForm({environmentId, activities, onOpen}: {environmentId:string;activities:Activity[];onOpen:(t:Target)=>void}) {
  const {catalog,error,setError} = useCatalog(environmentId)
  const [selection,setSelection] = useState<Selection[]>([])
  const [title,setTitle] = useState('')
  const [preview,setPreview] = useState({title:'',path:''})
  const [busy,setBusy] = useState(false)
  const previous = useRef<{key:string;id:string} | undefined>(undefined)
  useEffect(() => {
    let active = true
    if (title.trim()) void invoke(environmentId,'workspace.preview',{title}).then(r=>{
      if (active) setPreview({title,path:String(r.path)})
    }).catch(err=>{if(active) setError(String(err))})
    return () => { active=false }
  },[title,environmentId,setError])
  async function source(id:string) {
    if (!id) return
    setBusy(true)
    try {
      const r = await window.mirai!.command(command('workspace.selection',{environmentId,workspaceId:id}))
      setSelection(r.selection as Selection[])
    } catch(err) {setError(String(err))} finally {setBusy(false)}
  }
  async function submit(e:FormEvent) {
    e.preventDefault()
    if (busy || !title.trim() || preview.title !== title) return
    const key = JSON.stringify([environmentId,title,selection])
    if (previous.current?.key !== key) previous.current = {key,id:crypto.randomUUID()}
    setBusy(true)
    try {
      const r = await window.mirai!.command(command('workspace.create',{environmentId},{title,selection},previous.current.id))
      onOpen(r.target as Target)
    } catch(err) {setError(String(err))} finally {setBusy(false)}
  }
  return <section className="management"><h2>Nova atividade</h2><form onSubmit={submit}>
    <label>Título da atividade<input required value={title} onChange={e=>setTitle(e.target.value)}/></label>
    <output aria-label="Caminho de criação">{preview.title === title ? preview.path : ''}</output>
    {activities.length>0 && <label>Partir de atividade<select disabled={busy} value="" onChange={e=>void source(e.target.value)}>
      <option value="">Escolher atividade</option>{activities.map(a=><option key={a.id} value={a.id}>{a.title}</option>)}
    </select></label>}
    <ProjectPicker environmentId={environmentId} catalog={catalog} selection={selection} change={setSelection} onError={setError}/>
    <button type="submit" disabled={busy || !title.trim() || preview.title !== title}>Criar atividade</button>
    {error && <p role="alert">{error}</p>}
  </form></section>
}

export function WorkspaceDetails({activity}: {activity:Activity}) {
  const [renaming,setRenaming] = useState(false)
  const [title,setTitle] = useState(activity.title)
  const [selection,setSelection] = useState<Selection[]>([])
  const {catalog,error,setError} = useCatalog(activity.target.environmentId)
  const {id,target:{environmentId}} = activity
  useEffect(()=>{
    let active=true
    void window.mirai!.command(command('workspace.selection',{environmentId,workspaceId:id}))
      .then(r=>{if(active) setSelection(r.selection as Selection[])}).catch(err=>{if(active) setError(String(err))})
    return ()=>{active=false}
  },[id,environmentId,setError])
  async function rename(e:FormEvent) {
    e.preventDefault()
    try { await window.mirai!.command(command('workspace.rename',{environmentId,workspaceId:id},{title})); setRenaming(false) }
    catch(err) {setError(String(err))}
  }
  return <section><h2>{activity.title}</h2>
    {renaming ? <form onSubmit={rename}><label>Novo título<input required value={title} onChange={e=>setTitle(e.target.value)}/></label>
      <button type="submit">Salvar título</button></form> :
      <button type="button" onClick={()=>{setTitle(activity.title);setRenaming(true)}}>Renomear atividade</button>}
    {selection.length>0 && <ul aria-label="Projetos da atividade">{selection.map(s=><li key={s.projectId}>
      {catalog.projects.find(p=>p.id===s.projectId)?.name} · {s.reference}</li>)}</ul>}
    {error && <p role="alert">{error}</p>}</section>
}

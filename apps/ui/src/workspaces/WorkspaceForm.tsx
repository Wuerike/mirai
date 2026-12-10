import { AccessModePicker } from '../sessions/AccessModePicker'
import { useSessionAccessMode, useSessionProvider } from '../sessions/defaults'
import { Icon } from '../Icon'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { command, type AccessMode, type Event, type Target } from '@mirai/contracts'
import { ProviderPicker } from '../sessions/ProviderPicker'
import { invoke, ProjectPicker, type Selection, useCatalog } from '../projects/Catalog'

export interface Activity { archived?:boolean; expiresAt?:number; id:string; title:string; path:string; target:Target }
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

interface WorkspaceFormProps {
  environmentId: string
  environments: {id: string; label: string}[]
  onEnvironment: (id: string) => void
  origin?:Activity
  cancel:()=>void
  onOpen: (target: Target) => void
}

export function WorkspaceForm(props: WorkspaceFormProps) {
  const [seed,setSeed]=useState<Seed>()
  const [error,setError]=useState('')
  const target=props.origin?.target
  useEffect(()=>{
    if(!target)return
    let active=true
    void window.mirai!.command(command('workspace.selection',target)).then(data=>{
      if(active)setSeed(data as Seed)
    }).catch(err=>{if(active)setError(String(err))})
    return ()=>{active=false}
  },[target])
  if(props.origin && !seed)return <section aria-label="Nova atividade">{error ? <p role="alert">{error}</p> : <p role="status">Carregando repositórios…</p>}
    <button type="button" onClick={props.cancel}>Cancelar</button></section>
  return <ConfiguredForm {...props} seed={seed}/>
}
type Seed={provider:string;accessMode:AccessMode;selection:Selection[]}
function ConfiguredForm(props:WorkspaceFormProps & {seed?:Seed}){
  const [title, setTitle] = useState('')
  const [accessMode,setAccessMode]=useSessionAccessMode(props.seed?.accessMode)
  const [provider, setProvider] = useSessionProvider(props.seed?.provider)
  const focusEnvironment = useRef(false)
  return <ActivityForm initialSelection={props.origin?.target.environmentId===props.environmentId ? props.seed?.selection : undefined} key={props.environmentId} {...props} title={title} setTitle={setTitle}
    accessMode={accessMode} setAccessMode={setAccessMode} provider={provider} setProvider={setProvider} focusEnvironment={focusEnvironment}/>
}

function ActivityForm({environmentId, environments, onEnvironment, initialSelection, origin,cancel,onOpen, title, setTitle, provider, setProvider, accessMode,setAccessMode, focusEnvironment}: WorkspaceFormProps & {
  initialSelection?:Selection[];title: string; setTitle: (title: string) => void
  accessMode:AccessMode; setAccessMode:(mode:AccessMode)=>void
  provider: string; setProvider: (provider: string) => void
  focusEnvironment: {current: boolean}
}) {
  const {catalog,error,setError} = useCatalog(environmentId)
  const [selection,setSelection] = useState<Selection[]>(initialSelection ?? [])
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
  async function submit(e:FormEvent) {
    e.preventDefault()
    if (busy || !title.trim() || preview.title !== title) return
    const key = JSON.stringify([environmentId,title,selection,provider,accessMode])
    if (previous.current?.key !== key) previous.current = {key,id:crypto.randomUUID()}
    setBusy(true)
    try {
      const r = await window.mirai!.command(command('workspace.create',{environmentId},{title,selection,provider,accessMode},previous.current.id))
      onOpen(r.target as Target)
    } catch(err) {setError(String(err))} finally {setBusy(false)}
  }
  return <section className="management" aria-label="Nova atividade"><form onSubmit={submit}>
    <label>Título da atividade<input required value={title} onChange={e=>setTitle(e.target.value)}/></label>
    <output aria-label="Caminho de criação">{preview.title === title ? preview.path : ''}</output>
    <div className="activity-session-fields">
      <ProviderPicker label="Provedor da principal" value={provider} onChange={setProvider}/>
      <AccessModePicker label="Modo de acesso da principal" value={accessMode} onChange={setAccessMode}/>
      {environments.length > 1 && <label>Ambiente<select value={environmentId} disabled={busy}
        ref={element => {
          if (element && focusEnvironment.current) { element.focus(); focusEnvironment.current = false }
        }}
        onChange={e => { focusEnvironment.current = true; onEnvironment(e.target.value) }}>
        {environments.map(env => <option key={env.id} value={env.id}>{env.label}</option>)}
      </select></label>}
    </div>
    <ProjectPicker environmentId={environmentId} catalog={catalog} selection={selection} change={setSelection} onError={setError}/>
    <button type="submit" disabled={busy || !title.trim() || preview.title !== title}>Criar atividade</button>
    {origin && <button type="button" onClick={cancel} disabled={busy}>Cancelar</button>}
    {error && <p role="alert">{error}</p>}
  </form></section>
}

export function WorkspaceDetails({activity}: {activity:Activity}) {
  const [renaming,setRenaming] = useState(false)
  const dialog=useRef<HTMLDialogElement>(null)
  useEffect(()=>{
    if(!renaming)return
    const element=dialog.current!
    element.showModal()
    return ()=>element.close()
  },[renaming])
  const [title,setTitle] = useState(activity.title)
  const [error,setError] = useState('')
  const {id,target:{environmentId}} = activity
  async function rename(e:FormEvent) {
    e.preventDefault()
    try { await window.mirai!.command(command('workspace.rename',{environmentId,workspaceId:id},{title})); setRenaming(false) }
    catch(err) {setError(String(err))}
  }
  return <section className="workspace-title"><h2>{activity.title}</h2>
    {renaming ? <dialog className="rename-dialog" aria-label="Renomear atividade" ref={dialog} onCancel={()=>setRenaming(false)}><form onSubmit={rename}><label>Novo título<input required value={title} onChange={e=>setTitle(e.target.value)}/></label>
      <button type="submit">Salvar título</button><button type="button" onClick={()=>setRenaming(false)}>Cancelar</button>{error && <p role="alert">{error}</p>}</form></dialog> :
      <button className="icon-button" type="button" aria-label="Renomear atividade" title="Renomear atividade" onClick={()=>{setTitle(activity.title);setRenaming(true)}}><Icon name="edit"/></button>}
    </section>
}

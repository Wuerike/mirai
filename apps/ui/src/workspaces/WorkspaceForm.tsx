import { t } from '../settings/text'
import { DirectoryAccess } from './DirectoryAccess'
import { Icon } from '../Icon'
import { useContext, useEffect, useRef, useState, type FormEvent } from 'react'
import { command, type Event, type Target } from '@mirai/contracts'
import { invoke, ProjectPicker, type Selection, useCatalog } from '../projects/Catalog'
import { SessionDefaultsContext } from '../sessions/defaults'
import { Dialog } from '../ui/Dialog'
import { Page } from '../ui/Page'
import { errorText } from '../ui/useAction'

export interface Activity { archived?:boolean; expiresAt?:number; id:string; title:string; path:string; target:Target }
export function projectActivities(events:Event[]) {
  const activities = new Map<string,Activity>()
  for (const event of events) {
    const id = event.target.workspaceId
    if (!id) continue
    if (event.kind === 'workspace.created') activities.set(id,{id,title:String(event.payload.title),path:String(event.payload.path),target:{environmentId:event.target.environmentId,workspaceId:id}})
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

export function WorkspaceForm({environmentId, onOpen}: {environmentId: string; onOpen: (target: Target) => void}) {
  const {accessMode,provider}=useContext(SessionDefaultsContext)
  const [title, setTitle] = useState('')
  const {catalog,error,setError} = useCatalog(environmentId)
  const [selection,setSelection] = useState<Selection[]>([])
  const [preview,setPreview] = useState({title:'',path:''})
  const [busy,setBusy] = useState(false)
  const previous = useRef<{key:string;id:string} | undefined>(undefined)
  useEffect(() => {
    let active = true
    if (title.trim()) void invoke(environmentId,'workspace.preview',{title}).then(r=>{
      if (active) setPreview({title,path:String(r.path)})
    }).catch(err=>{if(active) setError(errorText(err))})
    return () => { active=false }
  },[title,environmentId,setError])
  async function submit(e:FormEvent) {
    e.preventDefault()
    if (busy || !title.trim() || preview.title !== title) return
    const key = JSON.stringify([environmentId,title,selection,accessMode,provider])
    if (previous.current?.key !== key) previous.current = {key,id:crypto.randomUUID()}
    setBusy(true)
    try {
      const r = await window.mirai!.command(command('workspace.create',{environmentId},{title,selection,accessMode,provider},previous.current.id))
      onOpen(r.target as Target)
    } catch(err) {setError(errorText(err))} finally {setBusy(false)}
  }
  const path=preview.title === title ? preview.path : ''
  return <Page title={t("Nova atividade")} lede={t("Dê um nome à tarefa e escolha os projetos que ela usa.")}>
    <form className="form" onSubmit={submit}>
      <div className="field-group">
        <label>{t("Título da atividade")}<input required value={title} autoComplete="off" placeholder={t("Ex.: Corrigir login com SSO…")} onChange={e=>setTitle(e.target.value)}/></label>
        <p className="field-hint path-preview">{path ? <>{t("Pasta:")} <output aria-label={t("Caminho de criação")}>{path}</output></> : t("A pasta da atividade aparece aqui.")}</p>
      </div>
      <DirectoryAccess environmentId={environmentId}/>
      <ProjectPicker catalog={catalog} selection={selection} change={setSelection}/>
      <button type="submit" className="primary" disabled={busy || !title.trim() || preview.title !== title}>{busy ? t("Criando…") : t("Criar atividade")}</button>
      {error && <p role="alert">{error}</p>}
    </form>
  </Page>
}

/** The pencil that renames an activity, with its dialog. */
export function RenameActivity({activity,disabled}: {activity:Activity;disabled?:boolean}) {
  const [renaming,setRenaming] = useState(false)
  const [title,setTitle] = useState(activity.title)
  const [error,setError] = useState('')
  const {id,target:{environmentId}} = activity
  async function rename(e:FormEvent) {
    e.preventDefault()
    try { await window.mirai!.command(command('workspace.rename',{environmentId,workspaceId:id},{title})); setRenaming(false) }
    catch(err) {setError(errorText(err))}
  }
  return <>
    <button className="session-icon" type="button" disabled={disabled} aria-label={t("Renomear {0}", activity.title)} title={t("Renomear atividade")}
      onClick={()=>{setTitle(activity.title);setError('');setRenaming(true)}}><Icon name="edit"/></button>
    {renaming && <Dialog label={t("Renomear atividade")} onClose={()=>setRenaming(false)}><form className="form" onSubmit={rename}>
      <h2>{t("Renomear atividade")}</h2>
      <label>{t("Novo título")}<input required value={title} autoComplete="off" onChange={e=>setTitle(e.target.value)}/></label>
      {error && <p role="alert">{error}</p>}
      <div className="dialog-actions"><button type="button" onClick={()=>setRenaming(false)}>{t("Cancelar")}</button><button type="submit" className="primary">{t("Salvar título")}</button></div>
    </form></Dialog>}
  </>
}

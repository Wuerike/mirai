import { loadEditor, saveDraft, writeDraft } from './editorDrafts'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { command, type Target } from '@mirai/contracts'

export interface OpenFile { kind:'file'; target:Target; path:string }
type Entry = {name:string; directory:boolean}
type BrowserProps = {initialExpanded?:boolean;target:Target; label:string; onFile:(file:OpenFile)=>void}

export function FileBrowser({target,label,onFile,initialExpanded=false}:BrowserProps) {
  const [expanded,setExpanded] = useState(initialExpanded)
  const [directory,setDirectory] = useState('')
  const [entries,setEntries] = useState<Entry[]>([])
  const [name,setName] = useState('')
  const [creating,setCreating] = useState(false)
  const [busy,setBusy] = useState(false)
  const [error,setError] = useState('')
  const [revision,setRevision] = useState(0)
  const {environmentId,workspaceId,projectId,worktreeId} = target
  useEffect(() => {
    if (!expanded) return
    let active = true
    setError('')
    setEntries([])
    void window.mirai!.command(command('files.list',{environmentId,workspaceId,...(projectId ? {projectId,worktreeId} : {})},
      {path:directory, revision})).then(result => {
      if (active) setEntries(result.entries as Entry[])
    }).catch(err => {if (active) setError(String(err))})
    return () => {active=false}
  },[expanded,directory,environmentId,workspaceId,projectId,worktreeId,revision])
  function child(file:string) { return directory ? directory+'/'+file : file }
  async function create(event:FormEvent) {
    event.preventDefault()
    const path = child(name)
    setBusy(true)
    try {
      await window.mirai!.command(command('files.create',target,{path}))
      setCreating(false); setName(''); setRevision(value=>value+1)
      onFile({kind:'file',target,path})
    } catch(err) {setError(String(err))} finally {setBusy(false)}
  }
  return <div className="file-browser">
    <button type="button" aria-expanded={expanded} onClick={()=>setExpanded(!expanded)}>{label}</button>
    {expanded && <section aria-label={label}>
      {directory && <button type="button" onClick={()=>setDirectory(directory.split('/').slice(0,-1).join('/'))}>↑ {directory}</button>}
      {entries.map(entry => <button type="button" key={entry.name} onClick={()=>
        entry.directory ? setDirectory(child(entry.name)) : onFile({kind:'file',target,path:child(entry.name)})}>
        {entry.name}{entry.directory && '/'}</button>)}
      {creating ? <form onSubmit={create}>
        <label>Nome do arquivo<input value={name} onChange={e=>setName(e.target.value)} required/></label>
        <button type="submit" disabled={busy}>Criar</button>
        <button type="button" onClick={()=>setCreating(false)}>Cancelar</button>
      </form> : <button type="button" onClick={()=>setCreating(true)}>Novo arquivo</button>}
      {error && <p role="alert">{error}</p>}
    </section>}
  </div>
}

export function FileView({file}:{file:OpenFile}) {
  const [content,setContent] = useState('')
  const [saved,setSaved] = useState('')
  const [absolute,setAbsolute] = useState('')
  const version=useRef({revision:0,base:''})
  const [error,setError] = useState('')
  const [busy,setBusy] = useState(false)
  useEffect(()=>{
    let active = true
    const editorId=crypto.randomUUID()
    const lease=(action:string)=>window.mirai!.command(command(action,file.target,{path:file.path,editorId}))
    const hold=file.target.worktreeId ? lease('files.hold') : Promise.resolve()
    const release=()=>{if(file.target.worktreeId) void hold.then(()=>lease('files.release')).catch(()=>{})}
    window.addEventListener('pagehide',release)
    void hold.then(()=>loadEditor(file)).then(result => {
      if (active) {
        version.current={revision:result.revision,base:result.base}
        setAbsolute(result.path);setContent(result.content);setSaved(result.saved)
      }
    }).catch(err=>{if(active) setError(String(err))})
    return ()=>{active=false;window.removeEventListener('pagehide',release);release()}
  },[file])
  async function save() {
    setBusy(true);setError('')
    try {await saveDraft(file,version.current); setSaved(content)}
    catch(err) {setError(String(err))} finally {setBusy(false)}
  }
  return <section className="file-view">
    <div className="editor-actions">
      {absolute && content!==saved && <span role="status">Não salvo</span>}
      {absolute && <button type="button" disabled={busy || saved===content} onClick={()=>void save()}>Salvar arquivo</button>}
    </div>
    {absolute && <div className="file-editor"><label>Conteúdo do arquivo
      <textarea spellCheck={false} value={content} disabled={busy} onChange={e=>{
        const text=e.target.value
        setContent(text);setError('')
        void writeDraft(file,text,version.current).catch(err=>setError(String(err)))
      }}/></label></div>}
    {absolute && <details className="resource-location"><summary>Local do arquivo</summary><code className="path">{absolute}</code></details>}
    {error && <p role="alert">{error}</p>}
  </section>
}

import { loadEditor, saveDraft, writeDraft } from './editorDrafts'
import { useEffect, useId, useRef, useState, type FormEvent, type Ref } from 'react'
import { command, type Target } from '@mirai/contracts'
import { Icon } from '../Icon'
import { errorText } from '../ui/useAction'

export interface OpenFile { kind:'file'; target:Target; path:string }
type Entry = {name:string; directory:boolean}
type BrowserProps = {target:Target; label:string; onFile:(file:OpenFile)=>void}

const directoryChanges = new EventTarget()
function directoryKey(target:Target, directory:string) {
  return JSON.stringify([target.environmentId,target.workspaceId,target.worktreeId,directory])
}

async function createFile(target:Target, path:string):Promise<OpenFile> {
  await window.mirai!.command(command('files.create',target,{path}))
  directoryChanges.dispatchEvent(new Event(directoryKey(target,path.split('/').slice(0,-1).join('/'))))
  return {kind:'file',target,path}
}

export async function createUntitledFile(target:Target):Promise<OpenFile> {
  const {entries}=await window.mirai!.command(command('files.list',target,{path:''}))
  const names=new Set((entries as Entry[]).map(entry=>entry.name))
  for(let number=1;;number++) {
    const name=`Sem título-${number}`
    if(names.has(name)) continue
    try {return await createFile(target,name)}
    catch(error) {
      // Another window may have taken this name since files.list. files.create is exclusive.
      if(!/\bEEXIST\b/.test(String(error))) throw error
    }
  }
}

export function FileView({file,editorRef}:{file:OpenFile;editorRef:Ref<HTMLTextAreaElement>}) {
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
    }).catch(err=>{if(active) setError(errorText(err))})
    return ()=>{active=false;window.removeEventListener('pagehide',release);release()}
  },[file])
  async function save() {
    setBusy(true);setError('')
    try {await saveDraft(file,version.current); setSaved(content)}
    catch(err) {setError(errorText(err))} finally {setBusy(false)}
  }
  const dirty=!!absolute && content!==saved
  return <section className="file-view">
    <div className="editor-actions">
      {dirty && <span className="field-hint" role="status">Não salvo</span>}
      {absolute && <button type="button" disabled={busy || !dirty} title="Salvar (Ctrl+S)" onClick={()=>void save()}>{busy ? 'Salvando…' : 'Salvar arquivo'}</button>}
    </div>
    {absolute && <div className="file-editor">
      <label className="sr-only" htmlFor="file-editor">Conteúdo do arquivo</label>
      <textarea id="file-editor" ref={editorRef} spellCheck={false} value={content} readOnly={busy} onChange={e=>{
        const text=e.target.value
        setContent(text);setError('')
        void writeDraft(file,text,version.current).catch(err=>setError(errorText(err)))
      }} onKeyDown={e=>{
        if((e.ctrlKey || e.metaKey) && e.key.toLowerCase()==='s'){e.preventDefault();if(!busy && dirty)void save()}
      }}/></div>}
    {error && <p className="file-error" role="alert">{error}</p>}
    {absolute && <details className="resource-location"><summary>Local do arquivo</summary><code className="path">{absolute}</code></details>}
  </section>
}

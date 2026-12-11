import { loadEditor, saveDraft, writeDraft } from './editorDrafts'
import { lazy, Suspense, useEffect, useRef, useState, type Ref } from 'react'
import { command, type Target } from '@mirai/contracts'
import { errorText } from '../ui/useAction'
import type { Cursor, EditorHandle } from './editorTypes'
import { languageLabel } from './languages'

// Monaco and the grammars load with the first file opened, not with the app.
const CodeEditor=lazy(()=>import('./CodeEditor'))

export interface OpenFile { kind:'file'; target:Target; path:string }
type Entry = {name:string; directory:boolean}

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

export function FileView({file,editorRef}:{file:OpenFile;editorRef:Ref<EditorHandle>}) {
  const [content,setContent] = useState<string>()
  const [saved,setSaved] = useState('')
  const [absolute,setAbsolute] = useState('')
  const [cursor,setCursor] = useState<Cursor>()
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
  const dirty=content!==undefined && content!==saved
  async function save() {
    if(busy || !dirty || content===undefined) return
    setBusy(true);setError('')
    try {await saveDraft(file,version.current); setSaved(content)}
    catch(err) {setError(errorText(err))} finally {setBusy(false)}
  }
  function edit(text:string) {
    setContent(text);setError('')
    void writeDraft(file,text,version.current,saved).catch(err=>setError(errorText(err)))
  }
  const view=useRef<HTMLElement>(null)
  const saveLatest=useRef(save)
  saveLatest.current=save
  useEffect(()=>{
    // Ctrl+S from any view of the file: the code editor, the rendered Markdown or the query.
    const section=view.current
    function keys(event:KeyboardEvent) {
      if((event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase()==='s'){event.preventDefault();void saveLatest.current()}
    }
    section?.addEventListener('keydown',keys)
    return ()=>section?.removeEventListener('keydown',keys)
  },[])
  const parts=file.path.split('/')
  return <section className="file-view" ref={view}>
    <div className="file-bar">
      <nav className="file-crumbs" aria-label="Caminho do arquivo" title={absolute || file.path}>
        {parts.map((part,index)=><span key={parts.slice(0,index+1).join('/')}>{part}</span>)}
      </nav>
    </div>
    <div className="file-body">
      {content!==undefined && <Suspense><CodeEditor path={file.path} value={content} onChange={edit} onCursor={setCursor} handle={editorRef}/></Suspense>}
      {error && <p className="file-error" role="alert">{error}</p>}
    </div>
    <footer className="file-status">
      <span role="status">{busy ? 'Salvando…' : dirty ? 'Não salvo' : ''}</span>
      {cursor && <>
        <span>Ln {cursor.line}, Col {cursor.column}{cursor.selected ? ` (${cursor.selected} selecionados)` : ''}</span>
        <span>{cursor.indent}</span><span>UTF-8</span><span>{cursor.eol}</span><span>{languageLabel(cursor.language)}</span>
      </>}
    </footer>
  </section>
}

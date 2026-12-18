import { shortcut } from '../settings/keyboard'
import { t } from '../settings/text'
import { FileDraftEditor, unsavedKey, useUnsaved } from './editorDrafts'
import { DraftRecovery } from './DraftRecovery'
import { QueryView } from './QueryView'
import { ImageView } from './ImageView'
import { HtmlPreview } from '../chat/RichBlocks'
import { lazy, Suspense, useEffect, useImperativeHandle, useRef, useState, useSyncExternalStore, type Ref } from 'react'
import { ApplicationError, appError, command, tabKey, type Target } from '@mirai/contracts'
import { errorText, useAction } from '../ui/useAction'
import { Icon } from '../Icon'
import type { Cursor, EditorHandle } from './editorTypes'
import { languageLabel } from './languages'
import { rememberedView, rememberView, viewLabels, viewsOf, type ViewMode } from './views'
import { visibleFiles } from '../explorer/visibleFiles'

// Monaco, the grammars and the Markdown editor load with the first file that needs them, not with the app.
const CodeEditor=lazy(()=>import('./CodeEditor'))
const MarkdownEditor=lazy(()=>import('./MarkdownEditor'))

export interface OpenFile { kind:'file'; target:Target; path:string }
type Entry = {name:string; directory:boolean}

const directoryChanges = new EventTarget()
function directoryKey(target:Target, directory:string) {
  return JSON.stringify([target.environmentId,target.workspaceId,target.worktreeId,directory])
}

export async function createFile(target:Target, path:string):Promise<OpenFile> {
  await window.mirai!.command(command('files.create',target,{path}))
  directoryChanges.dispatchEvent(new Event(directoryKey(target,path.split('/').slice(0,-1).join('/'))))
  return {kind:'file',target,path}
}

export async function suggestFile(target:Target) {
  const {entries,path}=await window.mirai!.command(command('files.list',target,{path:''}))
  const names=new Set((entries as Entry[]).map(entry=>entry.name))
  for(let number=1;;number++) {
    const name=t('untitledFileName', number)
    if(!names.has(name))return {name,folder:String(path),target}
  }
}

export function FileView({file,editorRef,saveRef}:{file:OpenFile;editorRef:Ref<EditorHandle>;saveRef?:Ref<()=>void>}) {
  const [draftEditor] = useState(()=>new FileDraftEditor(file))
  const {draft,error:failure,saving:busy} = useSyncExternalStore(draftEditor.subscribe,draftEditor.snapshot)
  const content=draft?.content
  const absolute=draft?.path
  const dirty=!!draft?.dirty
  const [cursor,setCursor] = useState<Cursor>()
  const [imageInfo,setImageInfo] = useState('')
  const views=viewsOf(file.path)
  const unsaved=useUnsaved()
  const [mode,setMode] = useState<ViewMode>(()=>rememberedView(tabKey(file),file.path))
  // Only the text views read the file; a Parquet file or a large CSV in a query never loads into memory.
  const needsText=mode!=='query' && mode!=='image'
  const binary=needsText && failure instanceof ApplicationError && failure.issue.code==='binaryFile'
  const unsupported=binary && !dirty
  const reveal=useAction()
  const missing=needsText&&(!!draft?.missing||!!failure&&/\bENOENT\b/.test(errorText(failure)))
  const changedOnDisk=(binary && dirty) || (!failure && draft?.conflict)
  const cause=changedOnDisk ? appError('theFileChangedOnDiskYourDraftWas') : failure
  const error=missing?'':unsupported ? reveal.error : needsText && cause ? errorText(cause) : ''
  const hold=useRef<Promise<unknown>>(Promise.resolve())
  useEffect(()=>{
    const editorId=crypto.randomUUID()
    const lease=(action:string)=>window.mirai!.command(command(action,file.target,{path:file.path,editorId}))
    const held=file.target.worktreeId ? lease('files.hold') : Promise.resolve()
    hold.current=held.catch(()=>{})
    const release=()=>{if(file.target.worktreeId) void held.then(()=>lease('files.release')).catch(()=>{})}
    window.addEventListener('pagehide',release)
    return ()=>{window.removeEventListener('pagehide',release);release()}
  },[file])
  useEffect(()=>{
    let active=true
    const {target,path}=draftEditor.file
    const observation=visibleFiles.observe(target,'files',[path],()=>{
      if(needsText)void hold.current.then(()=>{if(active)void draftEditor.refresh()})
    })
    return ()=>{active=false;observation.close();draftEditor.cancelReads()}
  },[draftEditor,needsText])
  function show(next:ViewMode) {
    rememberView(tabKey(file),next);setMode(next)
  }
  const edit=(text:string)=>void draftEditor.edit(text)
  const view=useRef<HTMLElement>(null)
  const cycle=useRef<(()=>void)|undefined>(undefined)
  cycle.current=views.length>1 ? ()=>show(views[(views.indexOf(mode)+1)%views.length]) : undefined
  useImperativeHandle(saveRef,()=>()=>void draftEditor.save(),[draftEditor])
  useEffect(()=>{
    // Ctrl+S from any view of the file: the code editor, the rendered Markdown or the query.
    const section=view.current
    function keys(event:KeyboardEvent) {
      if((event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && event.key.toLowerCase()==='s'){event.preventDefault();void draftEditor.save()}
      // Ctrl+Shift+V moves to the next view, as VS Code's "open preview".
      if((event.ctrlKey || event.metaKey) && event.shiftKey && !event.altKey && event.key.toLowerCase()==='v' && cycle.current){event.preventDefault();cycle.current()}
    }
    section?.addEventListener('keydown',keys)
    return ()=>section?.removeEventListener('keydown',keys)
  },[draftEditor])
  const tab=tabKey(file)
  const parts=file.path.split('/')
  const viewName=(item:ViewMode)=>item==='query'?t('sqlView'):item==='code'&&views.includes('query')
    ? t('editDataFile',file.path.split('.').at(-1)?.toUpperCase()) : viewLabels[item]
  return <section className="file-view" ref={view}>
    <div className="file-bar">
      <nav className="file-crumbs" aria-label={t('filePath')} title={absolute || file.path}>
        {parts.map((part,index)=><span key={parts.slice(0,index+1).join('/')}>{part}</span>)}
      </nav>
      {views.length>1 && <fieldset className="segmented file-views"><legend className="sr-only">{t('viewMode')}</legend>
        {views.map(item=><button type="button" key={item} aria-pressed={item===mode} title={t('viewSwitchShortcutHint', viewName(item),shortcut("file.mode","Mod+Shift+V"))}
          onClick={()=>show(item)}>{viewName(item)}</button>)}
      </fieldset>}
    </div>
    <div className="file-body">
      {unsupported ? <div className="file-no-preview">
        <p role="status">{t('noPreviewForFileFormat')}</p>
        <button type="button" disabled={reveal.busy} onClick={()=>void reveal.run(()=>
          window.mirai!.command(command('files.reveal',file.target,{path:file.path})))}>
          <Icon name="folderOpen"/>{t('revealInFileManager')}
        </button>
      </div> : <>
        {content!==undefined && mode==='code' && <Suspense><CodeEditor tab={tab} path={file.path} value={content} onChange={edit} onCursor={setCursor} handle={editorRef}/></Suspense>}
        {content!==undefined && mode==='rich' && <Suspense><MarkdownEditor tab={tab} value={content} onChange={edit} target={file.target} path={file.path}/></Suspense>}
        {content!==undefined && mode==='preview' && <HtmlPreview tab={tab} code={content}/>}
        {mode==='image' && <ImageView tab={tab} target={file.target} path={file.path} onInfo={setImageInfo}/>}
        {mode==='query' && <QueryView file={file} dirty={unsaved.has(unsavedKey(file))}/>}
      </>}
      {missing&&<div className="file-error">
        <p role="alert">{t(content===undefined?'fileMissing':'fileMissingOpen')}</p>
        {draft&&<DraftRecovery file={file} text={draft.content}/>}
        <details><summary>{t('technicalInfo')}</summary><code>{draft?.missing??errorText(failure)}</code></details>
      </div>}
      {needsText&&!missing&&changedOnDisk&&draft&&<DraftRecovery file={file} text={draft.content} disk={binary?undefined:draft.saved}/>}
      {error && <p className="file-error" role="alert">{error}</p>}
    </div>
    <footer className="file-status">
      <span role="status">{busy ? t('saving') : dirty ? t('unsaved') : ''}</span>
      {mode==='image' && imageInfo && <span>{imageInfo}</span>}
      {mode==='code' && cursor && !unsupported && <>
        <span>Ln {cursor.line}, Col {cursor.column}{cursor.selected ? ` (${t('selectionCount',cursor.selected)})` : ''}</span>
        <span>{cursor.indent}</span><span>UTF-8</span><span>{cursor.eol}</span><span>{languageLabel(cursor.language)}</span>
      </>}
    </footer>
  </section>
}

import { MenuItem, Button, ContextMenu } from '../ui'
import type { Session } from '../navigation'
import { markdownSnippet, type Snippet } from './snippets'
import { shortcut } from '../settings/keyboard'
import { t } from '../settings/text'
import { FileDraftEditor, unsavedKey, useUnsaved } from './editorDrafts'
import { DraftRecovery } from './DraftRecovery'
import { QueryView } from './QueryView'
import { ImageView } from './ImageView'
import { HtmlPreview } from '../chat/RichBlocks'
import { lazy, Suspense, useEffect, useImperativeHandle, useRef, useState, useSyncExternalStore, type ComponentProps, type Ref } from 'react'
import { ApplicationError, appError, command, tabKey, type Target } from '@mirai/contracts'
import { errorText, useAction } from '../ui/useAction'
import { Icon } from '../Icon'
import type { Cursor, EditorHandle, SelectionAnchor } from './editorTypes'
import { languageLabel } from './languages'
import { rememberedView, rememberView, viewLabels, viewsOf, type ViewMode } from './views'
import { visibleFiles } from '../explorer/visibleFiles'

// Monaco, the grammars and the Markdown editor load with the first file that needs them, not with the app.
const CodeEditor=lazy(()=>import('./CodeEditor'))
// A large document must mount independently of Suspense retries from the workspace.
function MarkdownEditor(props: ComponentProps<typeof import('./MarkdownEditor').default>) {
  const [Editor,setEditor]=useState<typeof import('./MarkdownEditor').default>()
  const [failure,setFailure]=useState('')
  useEffect(()=>{
    let active=true
    void import('./MarkdownEditor').then(
      module=>{if(active)setEditor(()=>module.default)},
      error=>{if(active)setFailure(errorText(error))},
    )
    return ()=>{active=false}
  },[])
  if(failure)return <p role="alert">{failure}</p>
  return Editor?<Editor {...props}/>:<p role="status">{t('loadingCodeEditor')}</p>
}

export interface OpenFile { kind:'file'; target:Target; path:string }
export function FileView({file,editorRef,saveRef,destinations:getDestinations,onSnippet}:{
  destinations:()=>Session[];onSnippet:(session:Session,path:string,snippet:Snippet)=>void
  file:OpenFile;editorRef:Ref<EditorHandle>;saveRef?:Ref<()=>void>}) {
  const [draftEditor] = useState(()=>new FileDraftEditor(file))
  const {draft,error:failure,saving:busy} = useSyncExternalStore(draftEditor.subscribe,draftEditor.snapshot)
  const content=draft?.content
  const absolute=draft?.path
  const dirty=!!draft?.dirty
  const [cursor,setCursor] = useState<Cursor>()
  const [richSelection,setRichSelection]=useState<{text:string;anchor:()=>SelectionAnchor}>()
  const [imageInfo,setImageInfo] = useState('')
  const views=viewsOf(file.path)
  const unsaved=useUnsaved()
  const [mode,setMode] = useState<ViewMode>(()=>rememberedView(tabKey(file),file.path))
  // Load Mermaid in parallel with the lazy Markdown editor on first open.
  const hasDiagram=mode==='rich' && !!content && /^[ \t]*(?:`{3,}|~{3,})[ \t]*mermaid\b/im.test(content)
  useEffect(()=>{
    if(hasDiagram) void import('mermaid').catch(()=>{}) // The preview handles import failures.
  },[hasDiagram])
  const snippet=mode==='code' ? cursor?.snippet : mode==='rich' && richSelection && content
    ? ()=>markdownSnippet(content,richSelection.text) : undefined
  const [picker,setPicker]=useState<{point:SelectionAnchor;selection:Snippet;actions:boolean}>()
  const destinations=snippet || picker ? getDestinations() : []
  function chooseSession(point?:SelectionAnchor,actions=false){
    if(!snippet || !destinations.length)return
    const anchor=point ?? (mode==='code' ? cursor?.anchor?.() : richSelection?.anchor())
    if(anchor)setPicker({point:anchor,selection:snippet(),actions})
  }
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
    if(next===mode)return
    setPicker(undefined)
    setRichSelection(undefined)
    setCursor(undefined)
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
  return <section className="file-view" ref={view} onKeyDownCapture={event=>{
    if(!snippet || !destinations.length || picker || unsupported || !(event.target as Element).closest('.monaco-editor,.ProseMirror'))return
    if((event.ctrlKey || event.metaKey) && event.shiftKey && !event.altKey && event.key.toLowerCase()==='j'){
      event.preventDefault()
      event.stopPropagation()
      if(!event.repeat)chooseSession()
    }
  }}>
    {picker?.actions && <ContextMenu key="actions" {...picker.point} label={t('sendSelection')} onClose={()=>setPicker(undefined)}>
      <MenuItem onClick={()=>setPicker({...picker,actions:false})}>
        {t('sendSelection')}<kbd>{shortcut('file.sendSelection','Mod+Shift+J')}</kbd>
      </MenuItem>
      <MenuItem onClick={()=>void navigator.clipboard.writeText(picker.selection.text)}>{t('copy')}</MenuItem>
    </ContextMenu>}
    {picker && !picker.actions && <ContextMenu key="sessions" {...picker.point} label={t('sendSelection')} onClose={()=>setPicker(undefined)}>
      <p className="composer-menu-note">{t('selectionDraft')}</p>
      {destinations.map(session=><MenuItem key={session.key}
        onClick={()=>{setPicker(undefined);onSnippet(session,absolute || file.path,picker.selection)}}>
        {session.title}{destinations.some(other=>other!==session && other.title===session.title) && ' · '+session.target.sessionId?.slice(-8)}
      </MenuItem>)}
    </ContextMenu>}
    <div className="file-bar" data-density="compact">
      <nav className="file-crumbs" aria-label={t('filePath')} title={absolute || file.path}>
        {parts.map((part,index)=><span key={parts.slice(0,index+1).join('/')}>{part}</span>)}
      </nav>
      {views.length>1 && <fieldset className="segmented file-views"><legend className="sr-only">{t('viewMode')}</legend>
        {views.map(item=><Button key={item} aria-pressed={item===mode} title={t('viewSwitchShortcutHint', viewName(item),shortcut("file.mode","Mod+Shift+V"))} onClick={()=>show(item)}>{viewName(item)}</Button>)}
      </fieldset>}
    </div>
    <div className="file-body">
      {unsupported ? <div className="file-no-preview">
        <p role="status">{t('noPreviewForFileFormat')}</p>
        <Button disabled={reveal.busy} onClick={()=>void reveal.run(()=>
          window.mirai!.command(command('files.reveal',file.target,{path:file.path})))}>
          <Icon name="folderOpen"/>{t('revealInFileManager')}
        </Button>
      </div> : <>
        {content!==undefined && mode==='code' && <Suspense><CodeEditor tab={tab} path={file.path} value={content} onChange={edit} onCursor={setCursor} onSendSelection={destinations.length && snippet ? chooseSession : undefined} handle={editorRef}/></Suspense>}
        {content!==undefined && mode==='rich' && <MarkdownEditor onSelection={setRichSelection}
          onSelectionMenu={snippet && destinations.length ? point=>chooseSession(point,true) : undefined} tab={tab} value={content} onChange={edit} target={file.target} path={file.path}/>}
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

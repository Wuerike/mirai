import type {OpenLink} from './fileLinks'
import { LoadingStatus, MenuItem, Button, ContextMenu, SegmentedControl } from '../ui'
import type { Session } from '../navigation'
import {useSnippetTransfer} from './useSnippetTransfer'
import {SnippetIssue} from './SnippetIssue'
import { markdownSnippet } from './snippets'
import { shortcut } from '../settings/keyboard'
import { t } from '../settings/text'
import { unsavedKey, useUnsaved } from './editorDrafts'
import { DraftRecovery } from './DraftRecovery'
import { QueryView } from './QueryView'
import { ImageView } from './ImageView'
import { HtmlPreview } from '../chat/RichBlocks'
import { Component, type ReactNode, useEffect, useImperativeHandle, useRef, useState, type ComponentProps, type Ref } from 'react'
import { command, tabKey, type Target } from '@mirai/contracts'
import {MarkdownIssue} from './MarkdownIssue'
import type { Cursor, EditorHandle, SelectionAnchor } from './editorTypes'
import { languageLabel } from './languages'
import { rememberView, viewLabels, viewsOf, type ViewMode } from './views'
import {classify} from '../tabs/tabRecovery'
import {detailCall} from '../projects/projectDetails'
import {FileIssue} from './FileIssue'
import {documentProblem,revealProblem,type FileProblem} from './fileRecovery'
import {useOpenFile} from './OpenDocument'

import {DocumentEditor} from './DocumentEditor'

class PreviewBoundary extends Component<{children:ReactNode;fallback:ReactNode}>{
  state={failed:false}
  static getDerivedStateFromError(){return {failed:true}}
  render(){return this.state.failed?this.props.fallback:this.props.children}
}

type MarkdownComponent=typeof import('./MarkdownEditor').default
let loadedMarkdown:MarkdownComponent|undefined

// A failed preview never replaces the Markdown draft.
function MarkdownEditor({restoreFocus,...props}:ComponentProps<typeof import('./MarkdownEditor').default>&{restoreFocus:()=>void}){
  const [Editor,setEditor]=useState<MarkdownComponent|undefined>(()=>loadedMarkdown)
  const [failed,setFailed]=useState(false)
  const [revision,retry]=useState(0)
  useEffect(()=>{
    if(failed||Editor)return
    let active=true
    void import('./MarkdownEditor').then(
      module=>{loadedMarkdown=module.default;if(active)setEditor(()=>module.default)},
      ()=>{if(active)setFailed(true)}
    )
    return ()=>{active=false}
  },[Editor,failed])
  const fallback=<MarkdownIssue operation="markdown.load" cause="unknown" source={props.openSource}
    recover={()=>{restoreFocus();setFailed(false);retry(value=>value+1)}}/>
  if(failed)return fallback
  return Editor?<PreviewBoundary key={revision} fallback={fallback}>
    <Editor {...props}/>
  </PreviewBoundary>:<LoadingStatus label={t('loadingCodeEditor')}/>
}

export interface OpenFile { kind:'file'; target:Target; path:string }
export function FileView({file,openFile,editorRef,saveRef,destinations:getDestinations,onSnippet}:{
  openFile:OpenLink
  destinations:()=>Session[];onSnippet:(session:Session)=>void
  file:OpenFile;editorRef:Ref<EditorHandle>;saveRef?:Ref<()=>void>}) {
  const {editor:draftEditor,state,mode,setMode,held,reservation,reserve,watch,retryWatch,imageRevision}=useOpenFile()
  const {draft,error:failure,saving:busy,operation,conflictBase} = state
  const content=draft?.content
  const absolute=draft?.path
  const dirty=!!draft?.dirty
  const [cursor,setCursor] = useState<Cursor>()
  const [richSelection,setRichSelection]=useState<{text:string;anchor:()=>SelectionAnchor}>()
  const [imageInfo,setImageInfo] = useState('')
  const views=viewsOf(file.path)
  const unsaved=useUnsaved()
  // Load Mermaid in parallel with the lazy Markdown editor on first open.
  const hasDiagram=mode==='rich' && !!content && /^[ \t]*(?:`{3,}|~{3,})[ \t]*mermaid\b/im.test(content)
  useEffect(()=>{
    if(hasDiagram) void import('mermaid').catch(()=>{}) // The preview handles import failures.
  },[hasDiagram])
  const snippet=mode==='code' ? cursor?.snippet : mode==='rich' && richSelection && content
    ? ()=>markdownSnippet(content,richSelection.text) : undefined
  const transfer=useSnippetTransfer(file,absolute||file.path,getDestinations,onSnippet)
  const {picker,setPicker}=transfer
  const destinations=snippet || picker ? getDestinations() : []
  function chooseSession(point?:SelectionAnchor,actions=false){
    if(!snippet)return
    const anchor=point ?? (mode==='code' ? cursor?.anchor?.() : richSelection?.anchor())
    if(anchor)transfer.choose({point:anchor,selection:snippet(),actions})
  }
  // Only the text views read the file; a Parquet file or a large CSV in a query never loads into memory.
  const needsText=mode!=='query' && mode!=='image'
  const binary=needsText&&classify(failure)==='binaryFile'
  const unsupported=binary&&!dirty
  // A watcher can detect a divergence long before the user asks to save.
  const issue=needsText&&held?documentProblem({error:failure,operation,dirty,missing:draft?.missing}):undefined
  const conflict=needsText&&held&&!issue&&draft?.conflict&&conflictBase!==undefined
    ? {disk:draft.saved,changed:conflictBase!==draft.diskBase,saving:busy,overwrite:()=>void draftEditor.save(conflictBase)}
    : undefined
  const [reveal,setReveal]=useState<FileProblem>()
  const [acting,setActing]=useState(false)
  const action=useRef(false)
  const fileAction=useRef<HTMLButtonElement>(null)
  const revealButton=useRef<HTMLButtonElement>(null)
  useEffect(()=>{if(!unsupported)setReveal(undefined)},[unsupported])
  async function perform(job:()=>Promise<unknown>){
    if(action.current)return
    const trigger=document.activeElement
    action.current=true
    setActing(true)
    try{await job()}finally{
      action.current=false
      setActing(false)
      requestAnimationFrame(()=>{
        if(!trigger||document.activeElement!==document.body||trigger.isConnected&&trigger!==revealButton.current)return
        const focus=fileAction.current??revealButton.current??
          view.current?.querySelector<HTMLElement>('.monaco-editor textarea,.ProseMirror')??view.current?.querySelector<HTMLElement>('.file-crumbs')
        focus?.focus()
      })
    }
  }
  async function revealFile(){
    if(!held)return
    try{
      await detailCall(request=>window.mirai!.command(request),command('files.reveal',file.target,{path:file.path}))
      setReveal(undefined)
    }catch(error){setReveal(revealProblem(error))}
  }
  function show(next:ViewMode) {
    if(next===mode)return
    setPicker(undefined)
    setRichSelection(undefined)
    setCursor(undefined)
    rememberView(tabKey(file),next);setMode(next)
  }
  const edit=(text:string)=>{if(held)void draftEditor.edit(text)}
  const view=useRef<HTMLElement>(null)
  const cancelFocus=useRef<()=>void>(()=>{})
  useEffect(()=>()=>cancelFocus.current(),[])
  // Both editors mount asynchronously. Focus only the requested surface,
  // and stop waiting if the person moves to another control in the meantime.
  function afterRecovery(mode:'rich'|'code'){
    cancelFocus.current()
    const container=view.current
    if(!container)return
    const selector=mode==='code'?'.code-editor textarea,.editor-fallback textarea':'.md-document,.markdown-issue button'
    const monitor=new MutationObserver(()=>{
      const next=container.querySelector<HTMLElement>(selector)
      if(!next)return
      stop()
      if(document.activeElement===document.body&&next.getClientRects().length)next.focus()
    })
    function stop(){
      monitor.disconnect()
      document.removeEventListener('focusin',stop)
    }
    cancelFocus.current=stop
    document.addEventListener('focusin',stop)
    monitor.observe(container,{childList:true,subtree:true})
  }
  const cycle=useRef<(()=>void)|undefined>(undefined)
  cycle.current=views.length>1 ? ()=>show(views[(views.indexOf(mode)+1)%views.length]) : undefined
  useImperativeHandle(saveRef,()=>()=>{if(held)void draftEditor.save()},[draftEditor,held])
  useEffect(()=>{
    // Ctrl+S from any view of the file: the code editor, the rendered Markdown or the query.
    const section=view.current
    function keys(event:KeyboardEvent) {
      if(event.target instanceof Element&&event.target.closest('dialog'))return
      if((event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && event.key.toLowerCase()==='s'){event.preventDefault();if(held)void draftEditor.save()}
      // Ctrl+Shift+V moves to the next view, as VS Code's "open preview".
      if((event.ctrlKey || event.metaKey) && event.shiftKey && !event.altKey && event.key.toLowerCase()==='v' && cycle.current){event.preventDefault();cycle.current()}
    }
    section?.addEventListener('keydown',keys)
    return ()=>section?.removeEventListener('keydown',keys)
  },[draftEditor,held])
  const tab=tabKey(file)
  const parts=file.path.split('/')
  const viewName=(item:ViewMode)=>item==='query'?t('sqlView'):item==='code'&&views.includes('query')
    ? t('editDataFile',file.path.split('.').at(-1)?.toUpperCase()) : viewLabels[item]
  return <section className="file-view" ref={view} onKeyDownCapture={event=>{
    if(!snippet || picker || unsupported || !(event.target as Element).closest('.monaco-editor,.ProseMirror'))return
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
      <MenuItem onClick={()=>void transfer.copy(picker)}>{t('copy')}</MenuItem>
    </ContextMenu>}
    {picker && !picker.actions && <ContextMenu key="sessions" {...picker.point} label={t('sendSelection')} onClose={()=>setPicker(undefined)}>
      <p className="composer-menu-note">{t('selectionDraft')}</p>
      {!destinations.length&&<p role="status">{t('snippetNoSession')}</p>}
      {destinations.map(session=><MenuItem key={session.key}
        onClick={()=>transfer.send(picker,session)}>
        {session.title}{destinations.some(other=>other!==session && other.title===session.title) && ' · '+session.target.sessionId?.slice(-8)}
      </MenuItem>)}
    </ContextMenu>}
    <div className="file-bar" data-density="compact">
      <nav className="file-crumbs" tabIndex={-1} aria-label={t('filePath')} title={absolute || file.path}>
        {parts.map((part,index)=><span key={parts.slice(0,index+1).join('/')}>{part}</span>)}
      </nav>
      {views.length>1 && <SegmentedControl fit label={t('viewMode')} value={mode} onChange={show}
        options={views.map(item=>({value:item,label:viewName(item),title:t('viewSwitchShortcutHint',viewName(item),shortcut('file.mode','Mod+Shift+V'))}))}/>}
    </div>
    <div className="file-body">
      {held&& (unsupported ? <div className="file-no-preview">
        <p role="status">{t('noPreviewForFileFormat')}</p>
        <Button ref={revealButton} disabled={acting||!!reveal} onClick={()=>void perform(revealFile)}>
          {t('revealInFileManager')}
        </Button>
      </div> : <>
        {content!==undefined && mode==='code' && <DocumentEditor openFile={openFile} tab={tab} path={file.path} value={content} onChange={edit} onCursor={setCursor} onSendSelection={snippet ? chooseSession : undefined} handle={editorRef}/>}
        {content!==undefined && mode==='rich' && <MarkdownEditor openFile={openFile} restoreFocus={()=>afterRecovery('rich')} openSource={()=>{afterRecovery('code');show('code')}} onSelection={setRichSelection}
          onSelectionMenu={snippet ? point=>chooseSession(point,true) : undefined} tab={tab} value={content} onChange={edit} target={file.target} path={file.path}/>}
        {content!==undefined && mode==='preview' && <HtmlPreview tab={tab} code={content}/>}
        {mode==='image' && <ImageView revision={imageRevision} tab={tab} target={file.target} path={file.path} onInfo={setImageInfo}/>}
        {mode==='query' && <QueryView file={file} dirty={unsaved.has(unsavedKey(file))}/>}
      </>)}
      {!held&&!reservation&&<p role="status">{t('documentReserving')}</p>}
      {reservation&&<FileIssue local actionRef={fileAction} operation="files.hold" cause={reservation} recover={()=>void perform(reserve)} busy={acting}/>}
      {held&&watch&&<FileIssue operation="files.watch" cause={watch} recover={retryWatch}/>}
      {held&&unsupported&&reveal&&<FileIssue actionRef={fileAction} {...reveal} busy={acting} recover={()=>{
        if(reveal.state==='unknown'){setReveal(undefined);requestAnimationFrame(()=>revealButton.current?.focus())}
        else void perform(revealFile)
      }}/>}
      {!transfer.issue&&transfer.waiting&&<div className="snippet-issue actions">
        <span role="status">{t(transfer.copying?'snippetCopying':'snippetVerifying')}</span>
        {!transfer.copying&&<Button size="sm" onClick={transfer.cancel}>{t('cancel')}</Button>}
      </div>}
      {transfer.issue&&<SnippetIssue issue={transfer.issue} busy={transfer.busy} recover={transfer.recover} cancel={transfer.cancel}/>}
      {issue&&<FileIssue local={content===undefined} actionRef={fileAction} {...issue} hasText={content!==undefined} busy={acting||busy} recover={()=>void perform(()=>draftEditor.retry())}/>}
      {draft&&
        <DraftRecovery file={file} text={draft.content} conflict={conflict}
          active={!!conflict||issue?.state==='missing'||issue?.state==='conflict'}
          canCompare={!!conflict||issue?.state==='conflict'&&!binary&&issue.cause!=='theDraftRevisionChanged'}/>}
    </div>
    <footer className="file-status" data-recovery-protect>
      <span role="status">{busy ? t('saving') : dirty ? t('unsaved') : ''}</span>
      {transfer.copied&&<span role="status">{t('snippetCopied')}</span>}
      {mode==='image' && imageInfo && <span>{imageInfo}</span>}
      {mode==='code' && cursor && !unsupported && <>
        <span>Ln {cursor.line}, Col {cursor.column}{cursor.selected ? ` (${t('selectionCount',cursor.selected)})` : ''}</span>
        <span>{cursor.indent}</span><span>UTF-8</span><span>{cursor.eol}</span><span>{languageLabel(cursor.language)}</span>
      </>}
    </footer>
  </section>
}

import {createContext,useContext,useEffect,useState,useSyncExternalStore,type ReactNode} from 'react'
import {tabKey,type UntitledTab} from '@mirai/contracts'
import {flushTabs} from '../tabs/useTabStrips'
import {FileDraftEditor,type DocumentTab} from './editorDrafts'
import type {OpenFile} from './FileView'
import type {monaco} from './monaco'
import {useDocument} from './useDocument'
import {rememberedView,type ViewMode} from './views'

type FileSession = ReturnType<typeof useDocument> & {
  state:ReturnType<FileDraftEditor['snapshot']>
  editor:FileDraftEditor<OpenFile>
  mode:ViewMode
  setMode:(mode:ViewMode)=>void
}
const FileContext=createContext<FileSession|null>(null)
const UntitledContext=createContext<{editor:FileDraftEditor<UntitledTab>;state:FileSession['state']}|null>(null)

export function useOpenFile(){
  const session=useContext(FileContext)
  if(!session)throw Error('Missing file session')
  return session
}

export function useUntitled(){
  const editor=useContext(UntitledContext)
  if(!editor)throw Error('Missing untitled session')
  return editor
}

// The panel owns the reusable view. The tab owns the model, including its undo stack.
export type EditorSurface={node:HTMLElement;instance:monaco.editor.IStandaloneCodeEditor}
export type DocumentModel={
  model?:monaco.editor.ITextModel
  grammarFailed?:boolean
  markdown?:import('./MarkdownEditor').MarkdownModel
}
export const ModelContext=createContext<DocumentModel|null>(null)
export const SurfaceContext=createContext<Map<string,EditorSurface>|null>(null)
export const GroupContext=createContext<string|undefined>(undefined)

function FileSession({file,children}:{file:OpenFile;children:ReactNode}){
  const [editor]=useState(()=>new FileDraftEditor(file))
  const state=useSyncExternalStore(editor.subscribe,editor.snapshot)
  const [mode,setMode]=useState(()=>rememberedView(tabKey(file),file.path))
  const session=useDocument(editor,mode!=='query'&&mode!=='image')
  return <FileContext.Provider value={{...session,editor,state,mode,setMode}}>{children}</FileContext.Provider>
}

function UntitledSession({file,children}:{file:UntitledTab;children:ReactNode}){
  const [editor]=useState(()=>new FileDraftEditor(file))
  useEffect(()=>{
    let active=true
    void flushTabs().then(()=>{if(active)void editor.refresh()})
    return ()=>{active=false;editor.cancelReads()}
  },[editor])
  const state=useSyncExternalStore(editor.subscribe,editor.snapshot)
  return <UntitledContext.Provider value={{editor,state}}>{children}</UntitledContext.Provider>
}

// Restoring a strip must not read every file. Start on the first visit and
// keep observing the document until the tab closes or the activity changes.
export function OpenDocument({file,children}:{file:DocumentTab;children?:ReactNode}){
  const [visited,setVisited]=useState(!!children)
  const [buffer]=useState<DocumentModel>(()=>({}))
  useEffect(()=>()=>{
    buffer.model?.dispose()
    buffer.model=undefined
    buffer.markdown?.editor.destroy()
    buffer.markdown=undefined
  },[buffer])
  if(!visited){
    if(!children)return null
    setVisited(true)
  }
  return <ModelContext.Provider value={buffer}>
    {file.kind==='file'?<FileSession file={file}>{children}</FileSession>:<UntitledSession file={file}>{children}</UntitledSession>}
  </ModelContext.Provider>
}

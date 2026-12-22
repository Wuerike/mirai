import { Button } from '../ui'
import { lazy, Suspense, useEffect, useImperativeHandle, useRef, useState, useSyncExternalStore, type Ref } from 'react'
import { tabKey, type UntitledTab } from '@mirai/contracts'
import { t } from '../settings/text'
import { eventKey, shortcut } from '../settings/keyboard'
import { flushTabs } from '../tabs/useTabStrips'
import { errorText } from '../ui/useAction'
import { FileDraftEditor } from './editorDrafts'
import type { Cursor, EditorHandle } from './editorTypes'
import type { OpenFile } from './FileView'
import { languageLabel } from './languages'
import { rememberView, viewsOf } from './views'
import { SaveUntitledDialog } from './SaveUntitledDialog'

const CodeEditor=lazy(()=>import('./CodeEditor'))

export function UntitledView({file,editorRef,saveRef,onSaved}:{file:UntitledTab;editorRef:Ref<EditorHandle>;
  saveRef?:Ref<()=>void>;onSaved:(file:OpenFile)=>void}) {
  const [editor]=useState(()=>new FileDraftEditor(file))
  const {draft,error}=useSyncExternalStore(editor.subscribe,editor.snapshot)
  const [naming,setNaming]=useState(false)
  const [cursor,setCursor]=useState<Cursor>()
  const code=useRef<EditorHandle|null>(null)
  useEffect(()=>{
    let active=true
    // New tabs render optimistically, but their draft must belong to a persisted tab.
    void flushTabs().then(()=>{if(active)void editor.refresh()})
    return ()=>{active=false;editor.cancelReads()}
  },[editor])
  useImperativeHandle(saveRef,()=>()=>{if(draft)setNaming(true)},[draft])
  function saved(next:OpenFile){
    const key=tabKey(next)
    if(viewsOf(next.path).includes('code')){
      rememberView(key,'code')
      code.current?.copyViewState?.(key)
    }
    setNaming(false);onSaved(next)
  }
  const name=t('untitledFileName',file.number)
  // The capture handles save before Monaco processes the editor's own shortcuts.
  // biome-ignore lint/a11y/noStaticElementInteractions: the editor and tab strip share the save command.
  return <section className="file-view" onKeyDownCapture={event=>{
    if(draft && event.target instanceof Element && !event.target.closest('dialog') &&
      eventKey(event.nativeEvent)===shortcut('file.save','Mod+S')){
      event.preventDefault();event.stopPropagation();setNaming(true)
    }
  }}>
    <div className="file-bar" data-density="compact">
      <nav className="file-crumbs" aria-label={t('filePath')}><span>{name}</span></nav>
      <Button size="xs" disabled={!draft||naming} onClick={()=>setNaming(true)}>{t('save')}</Button>
    </div>
    <div className="file-body">
      {draft&&<Suspense><CodeEditor tab={tabKey(file)} path={name} value={draft.content} onChange={text=>void editor.edit(text)} onCursor={setCursor} handle={value=>{
        code.current=value
        if(typeof editorRef==='function')editorRef(value)
        else if(editorRef)editorRef.current=value
      }}/></Suspense>}
      {!!error&&<p className="file-error" role="alert">{errorText(error)}
        {!draft&&<Button onClick={()=>void editor.refresh()}>{t('tryAgain')}</Button>}
      </p>}
    </div>
    <footer className="file-status">
      <span role="status">{draft?.dirty?t('unsaved'):''}</span>
      {cursor&&<>
        <span>Ln {cursor.line}, Col {cursor.column}{cursor.selected ? ` (${t('selectionCount',cursor.selected)})` : ''}</span>
        <span>{cursor.indent}</span><span>UTF-8</span><span>{cursor.eol}</span><span>{languageLabel(cursor.language)}</span>
      </>}
    </footer>
    {naming&&<SaveUntitledDialog file={file} onClose={()=>setNaming(false)} onSaved={saved}/>}
  </section>
}

import { Button } from '../ui'
import { useEffect, useImperativeHandle, useRef, useState, useSyncExternalStore, type Ref } from 'react'
import { tabKey, type UntitledTab } from '@mirai/contracts'
import { t } from '../settings/text'
import { eventKey, shortcut } from '../settings/keyboard'
import { flushTabs } from '../tabs/useTabStrips'
import {classify} from '../tabs/tabRecovery'
import {FileIssue} from './FileIssue'
import {DocumentEditor} from './DocumentEditor'
import { FileDraftEditor } from './editorDrafts'
import type { Cursor, EditorHandle } from './editorTypes'
import type { OpenFile } from './FileView'
import { languageLabel } from './languages'
import { rememberView, viewsOf } from './views'
import { SaveUntitledDialog,pendingSaveAs,subscribeSaveAs } from './SaveUntitledDialog'


export function UntitledView({file,editorRef,saveRef,onSaved}:{file:UntitledTab;editorRef:Ref<EditorHandle>;
  saveRef?:Ref<()=>void>;onSaved:(file:OpenFile)=>void}) {
  const [editor]=useState(()=>new FileDraftEditor(file))
  const {draft,error,operation}=useSyncExternalStore(editor.subscribe,editor.snapshot)
  const [checking,setChecking]=useState(false)
  const checkingRef=useRef(false)
  const [naming,setNaming]=useState(false)
  const [cursor,setCursor]=useState<Cursor>()
  const code=useRef<EditorHandle|null>(null)
  useEffect(()=>{
    let active=true
    // New tabs render optimistically, but their draft must belong to a persisted tab.
    void flushTabs().then(()=>{if(active)void editor.refresh()})
    return ()=>{active=false;editor.cancelReads()}
  },[editor])
  const pending=useSyncExternalStore(subscribeSaveAs,()=>pendingSaveAs(file))
  const canSave=!!pending||!!draft&&!error&&!checking
  useImperativeHandle(saveRef,()=>()=>{if(canSave)setNaming(true)},[canSave])
  async function recover(){
    if(checkingRef.current)return
    checkingRef.current=true
    setChecking(true)
    try{
      await flushTabs()
      await editor.retry()
      requestAnimationFrame(()=>{
        if(!editor.snapshot().error&&document.activeElement===document.body)code.current?.focus()
      })
    }finally{checkingRef.current=false;setChecking(false)}
  }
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
    if((draft||pending) && event.target instanceof Element && !event.target.closest('dialog') &&
      eventKey(event.nativeEvent)===shortcut('file.save','Mod+S')){
      event.preventDefault();event.stopPropagation();if(canSave)setNaming(true)
    }
  }}>
    <div className="file-bar" data-density="compact">
      <nav className="file-crumbs" aria-label={t('filePath')}><span>{name}</span></nav>
      <Button size="xs" disabled={!canSave||naming} onClick={()=>setNaming(true)}>{t(pending?.diverged?'saveAsReview':pending?'saveAsCheck':'save')}</Button>
    </div>
    <div className="file-body">
      {(draft||pending)&&<DocumentEditor untitled readOnly={!!pending} tab={tabKey(file)} path={name} value={pending?.content??draft?.content??''} onChange={text=>{if(!pendingSaveAs(file))void editor.edit(text)}} onCursor={setCursor} handle={value=>{
        code.current=value
        if(typeof editorRef==='function')editorRef(value)
        else if(editorRef)editorRef.current=value
      }}/>}
      {pending&&<p role="status">{t(pending.diverged?'saveAsReviewHeld':'saveAsHeld')}</p>}
      {!!error&&!pending&&<FileIssue operation={operation??'draft.read'} cause={classify(error)} hasText={!!draft} untitled
        state={operation==='draft.put'?'unknown':'failed'} busy={checking} recover={()=>void recover()}/>}
    </div>
    <footer className="file-status" data-recovery-protect>
      <span role="status">{draft?.dirty?t('unsaved'):''}</span>
      {cursor&&<>
        <span>Ln {cursor.line}, Col {cursor.column}{cursor.selected ? ` (${t('selectionCount',cursor.selected)})` : ''}</span>
        <span>{cursor.indent}</span><span>UTF-8</span><span>{cursor.eol}</span><span>{languageLabel(cursor.language)}</span>
      </>}
    </footer>
    {naming&&<SaveUntitledDialog file={file} expected={draft} onClose={()=>setNaming(false)} onSaved={saved}/>}
  </section>
}

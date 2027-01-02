import {Recovery, DialogFooter, Button, Dialog, Notice } from '../ui'
import { t } from '../settings/text'
import { DraftRecovery } from './DraftRecovery'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { OpenFile } from './FileView'
import { SaveUntitledDialog } from './SaveUntitledDialog'
import { untitledTitle, type DocumentTab, type Loaded } from './editorDrafts'
import { draftHint,pendingClose,resolveClose,type CloseState } from './closeDraft'
import { Details } from '../tabs/TabRecoveryNotice'

export function CloseDraftIssue({issue,draft}:{issue?:CloseState['issue'];draft?:Loaded}){
  const [details,show]=useState(false)
  if(!issue&&!draft?.conflict)return null
  const check=issue?.outcome==='unknown'
  const effect=issue?.intent==='checkDraft'?'closeDraftRead':check?
    issue?.intent==='discardDraft'?'closeDiscardUnconfirmed':'closeSaveUnconfirmed':
    issue?.intent==='discardDraft'?'closeDraftDiscard':'closeDraftSave'
  const changed=issue?.outcome==='changed'
  return <Recovery><div className="close-draft-issue" data-operation={issue?.operation??'draft.read'}
    data-outcome={issue?.outcome??'conflict'}>
    <Notice tone="warn" actions={issue&&<Button variant="ghost" onClick={()=>show(true)}>{t('tabDetails')}</Button>}>
      <p role="alert" aria-atomic="true">{changed?t('closeDraftNewer'):<>
        {issue&&t(effect)+' '}
        {draft?.conflict&&!check?t(draft.missing?'closeDraftMissing':'closeDraftConflict'):
          issue&&(!check||issue.intent==='checkDraft')&&t(draftHint(issue.cause))}
      </>}</p>
    </Notice>
    {details&&issue&&<Details issue={issue} close={()=>show(false)}/>}
  </div></Recovery>
}

export function UnsavedDialog({file,onDone,onClose,onSaved}:{file:DocumentTab;onDone:()=>void;onClose:()=>void;onSaved:(file:OpenFile)=>void}) {
  const [naming,setNaming]=useState(false)
  const [saving,setBusy]=useState(true)
  const [copying,setCopying]=useState(false)
  const [pendingCopy,setPendingCopy]=useState(false)
  const busy=saving||copying
  const [state,setState]=useState<CloseState>(()=>pendingClose(file)??{})
  const {draft,issue}=state
  const lock=useRef(false)
  const title=useRef<HTMLHeadingElement>(null)
  const cancel=useRef<HTMLButtonElement>(null)
  useEffect(()=>{
    let active=true
    const previous=pendingClose(file)
    if(previous){setState(previous);setBusy(false);return}
    void resolveClose(file,'checkDraft').then(result=>{
      if(active){setState(result);setBusy(false)}
    })
    return ()=>{active=false}
  },[file])
  useLayoutEffect(()=>{
    if(saving)title.current?.focus()
    else cancel.current?.focus()
  },[saving])
  const name=file.kind==='untitled' ? untitledTitle(file)||t('untitledFileName',file.number) : file.path.split('/').at(-1)
  async function finish(action:'saveDraft'|'discardDraft'|'checkDraft',overwriteDiskBase?:string){
    if(lock.current || busy||pendingCopy&&action!=='checkDraft')return
    lock.current=true
    setBusy(true)
    try{
      const result=await resolveClose(file,action,state,overwriteDiskBase)
      if(result.done)onDone()
      else setState(result)
    }finally{lock.current=false;setBusy(false)}
  }
  if(file.kind==='untitled'&&naming)return <SaveUntitledDialog file={file} expected={draft} onClose={onClose} onSaved={onSaved}/>
  const check=issue?.outcome==='unknown'
  const blocked=issue?.outcome==='changed' || !check&&issue?.cause==='activityArchived'
  return <Dialog label={t('confirmSaveFile', name)} onClose={()=>{if(!busy)onClose()}}>
    <h2 ref={title} tabIndex={-1}>{t('saveChangesToFile', name)}</h2>
    {!issue && draft && !draft.conflict && <p>{t('discardUnsavedChangesWarning')}</p>}
    {busy && <span role="status" className="sr-only">{t('loading')}</span>}
    <CloseDraftIssue issue={issue} draft={draft}/>
    {file.kind==='file'&&draft&&!check&&!blocked&&<DraftRecovery file={file} active={draft.conflict} onBusy={setCopying} onPending={setPendingCopy} text={draft.content} canCompare={draft.conflict&&!draft.missing}/>}
    <DialogFooter>
      <Button ref={cancel} disabled={busy} onClick={onClose}>{t(blocked?'closeDraftReturn':'cancel')}</Button>
      {check?<Button variant="primary" disabled={busy} onClick={()=>void finish('checkDraft')}>{t('closeDraftCheck')}</Button>:!blocked&&<>
        <Button variant="danger" disabled={busy||pendingCopy} onClick={()=>void finish('discardDraft')}>{t('discardWithoutSaving')}</Button>
        {file.kind==='file'&&draft?.conflict&&!draft.missing?
          <Button variant="danger" disabled={busy||pendingCopy} onClick={()=>void finish('saveDraft',draft.diskBase)}>{t('overwriteDisk')}</Button>:
          <Button variant="primary" disabled={busy||pendingCopy||!!draft?.conflict} onClick={()=>file.kind==='untitled'?setNaming(true):void finish('saveDraft')}>{t('save')}</Button>}
      </>}
    </DialogFooter>
  </Dialog>
}

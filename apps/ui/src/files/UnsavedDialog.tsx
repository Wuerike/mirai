import { t } from '../settings/text'
import {DraftRecovery} from './DraftRecovery'
import {useEffect, useState} from 'react'
import type { OpenFile } from './FileView'
import { SaveUntitledDialog } from './SaveUntitledDialog'
import { Dialog } from '../ui/Dialog'
import { errorText } from '../ui/useAction'
import { loadEditor, discardFile, saveFile, untitledTitle, type DocumentTab } from './editorDrafts'

/** "Salvar", "Não salvar" or "Cancelar" for a file with edits that were never written to disk. */
export function UnsavedDialog({file,onDone,onClose,onSaved}:{file:DocumentTab;onDone:()=>void;onClose:()=>void;onSaved:(file:OpenFile)=>void}) {
  const [naming,setNaming]=useState(false)
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  const [conflict,setConflict]=useState<{content:string;saved:string;missing?:string}>()
  useEffect(()=>{
    let active=true
    void loadEditor(file).then(value=>{if(active)setConflict(value.conflict?value:undefined)}).catch(()=>{})
    return ()=>{active=false}
  },[file])
  const name=file.kind==='untitled' ? untitledTitle(file)||t('untitledFileName',file.number) : file.path.split('/').at(-1)
  async function finish(action:()=>Promise<void>) {
    setBusy(true);setError('')
    try {await action();onDone()}
    catch(err) {
      setError(errorText(err));setBusy(false)
      const current=await loadEditor(file).catch(()=>undefined)
      if(current?.conflict)setConflict(current)
    }
  }
  if(file.kind==='untitled'&&naming)return <SaveUntitledDialog file={file} onClose={onClose} onSaved={onSaved}/>
  return <Dialog label={t('confirmSaveFile', name)} onClose={()=>{if(!busy)onClose()}}>
    <h2>{t('saveChangesToFile', name)}</h2>
    <p>{t('discardUnsavedChangesWarning')}</p>
    {error && <p role="alert">{error}</p>}
    {file.kind==='file'&&conflict&&<DraftRecovery file={file} text={conflict.content} disk={conflict.missing?undefined:conflict.saved}/>}
    <div className="dialog-actions">
      <button type="button" disabled={busy} onClick={onClose}>{t('cancel')}</button>
      <button type="button" className="danger" disabled={busy} onClick={()=>void finish(()=>discardFile(file))}>{t('discardWithoutSaving')}</button>
      <button type="button" className="primary" disabled={busy||!!conflict} onClick={()=>file.kind==='untitled'?setNaming(true):void finish(()=>saveFile(file))}>{busy ? t('saving') : t('save')}</button>
    </div>
  </Dialog>
}

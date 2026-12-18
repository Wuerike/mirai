import { t } from '../settings/text'
import {DraftRecovery} from './DraftRecovery'
import {useEffect, useState} from 'react'
import type { WorkspaceTab } from '@mirai/contracts'
import { Dialog } from '../ui/Dialog'
import { errorText } from '../ui/useAction'
import { loadEditor, discardFile, saveFile } from './editorDrafts'

type FileTab = Extract<WorkspaceTab,{kind:'file'}>

/** "Salvar", "Não salvar" or "Cancelar" for a file with edits that were never written to disk. */
export function UnsavedDialog({file,onDone,onClose}:{file:FileTab;onDone:()=>void;onClose:()=>void}) {
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  const [conflict,setConflict]=useState<{content:string;saved:string;missing?:string}>()
  useEffect(()=>{
    let active=true
    void loadEditor(file).then(value=>{if(active)setConflict(value.conflict?value:undefined)}).catch(()=>{})
    return ()=>{active=false}
  },[file])
  const name=file.path.split('/').at(-1)
  async function finish(action:(file:FileTab)=>Promise<void>) {
    setBusy(true);setError('')
    try {await action(file);onDone()}
    catch(err) {
      setError(errorText(err));setBusy(false)
      const current=await loadEditor(file).catch(()=>undefined)
      if(current?.conflict)setConflict(current)
    }
  }
  return <Dialog label={t('confirmSaveFile', name)} onClose={onClose}>
    <h2>{t('saveChangesToFile', name)}</h2>
    <p>{t('discardUnsavedChangesWarning')}</p>
    {error && <p role="alert">{error}</p>}
    {conflict&&<DraftRecovery file={file} text={conflict.content} disk={conflict.missing?undefined:conflict.saved}/>}
    <div className="dialog-actions">
      <button type="button" onClick={onClose}>{t('cancel')}</button>
      <button type="button" className="danger" disabled={busy} onClick={()=>void finish(discardFile)}>{t('discardWithoutSaving')}</button>
      <button type="button" className="primary" disabled={busy||!!conflict} onClick={()=>void finish(saveFile)}>{busy ? t('saving') : t('save')}</button>
    </div>
  </Dialog>
}

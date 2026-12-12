import { t } from '../settings/text'
import { useState } from 'react'
import type { WorkspaceTab } from '@mirai/contracts'
import { Dialog } from '../ui/Dialog'
import { errorText } from '../ui/useAction'
import { discardFile, saveFile } from './editorDrafts'

type FileTab = Extract<WorkspaceTab,{kind:'file'}>

/** "Salvar", "Não salvar" or "Cancelar" for a file with edits that were never written to disk. */
export function UnsavedDialog({file,onDone,onClose}:{file:FileTab;onDone:()=>void;onClose:()=>void}) {
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  const name=file.path.split('/').at(-1)
  async function finish(action:(file:FileTab)=>Promise<void>) {
    setBusy(true);setError('')
    try {await action(file);onDone()}
    catch(err) {setError(errorText(err));setBusy(false)}
  }
  return <Dialog label={t("Salvar {0}?", name)} onClose={onClose}>
    <h2>{t("Deseja salvar as alterações em")} {name}?</h2>
    <p>{t("Suas alterações serão perdidas se você não salvá-las.")}</p>
    {error && <p role="alert">{error}</p>}
    <div className="dialog-actions">
      <button type="button" onClick={onClose}>{t("Cancelar")}</button>
      <button type="button" className="danger" disabled={busy} onClick={()=>void finish(discardFile)}>{t("Não salvar")}</button>
      <button type="button" className="primary" disabled={busy} onClick={()=>void finish(saveFile)}>{busy ? t("Salvando…") : t("Salvar")}</button>
    </div>
  </Dialog>
}

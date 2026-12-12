import { t } from '../settings/text'
import { useSyncExternalStore } from 'react'
import type { DiffMode } from '../chat/diff'

const key = 'mirai.diff.mode'
const changed = new EventTarget()
function subscribe(listener: () => void) {
  changed.addEventListener('change',listener)
  window.addEventListener('storage',listener)
  return () => { changed.removeEventListener('change',listener); window.removeEventListener('storage',listener) }
}
export const useDiffMode = () => useSyncExternalStore(subscribe, (): DiffMode => localStorage.getItem(key)==='split' ? 'split' : 'unified')

export function ModePicker({mode}:{mode:DiffMode}) {
  return <fieldset className="diff-modes"><legend className="sr-only">{t("Disposição do diff")}</legend>
    {(['unified','split'] as const).map(value=><button key={value} type="button" data-diff-mode={value} aria-pressed={mode===value}
      onClick={()=>{localStorage.setItem(key,value);changed.dispatchEvent(new Event('change'))}}>
      {value==='unified'?t("Unificado"):t("Lado a lado")}</button>)}
  </fieldset>
}

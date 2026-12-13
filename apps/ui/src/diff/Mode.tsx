import { t } from '../settings/text'
import { eventKey,shortcut } from '../settings/keyboard'
import { useState,useSyncExternalStore,type KeyboardEvent } from 'react'
import type { DiffMode } from '../chat/diff'

export const changeLabel=(staged:boolean)=>staged?t("No índice"):t("Alterações locais")

const key = 'mirai.diff.mode'
const changed = new EventTarget()
function subscribe(listener: () => void) {
  changed.addEventListener('change',listener)
  window.addEventListener('storage',listener)
  return () => { changed.removeEventListener('change',listener); window.removeEventListener('storage',listener) }
}
export const useDiffMode = () => useSyncExternalStore(subscribe, (): DiffMode => localStorage.getItem(key)==='split' ? 'split' : 'unified')

export function useWordWrap(){
  const [wrap,setWrap]=useState(false)
  function onKeyDownCapture(event:KeyboardEvent){
    if(eventKey(event.nativeEvent)!==shortcut('wrap.toggle','Alt+Z'))return
    event.preventDefault();event.stopPropagation()
    if(!event.repeat)setWrap(value=>!value)
  }
  return {wrap,onKeyDownCapture}
}

export function ModePicker({mode}:{mode:DiffMode}) {
  return <fieldset className="diff-modes"><legend className="sr-only">{t("Disposição do diff")}</legend>
    {(['unified','split'] as const).map(value=><button key={value} type="button" data-diff-mode={value} aria-pressed={mode===value}
      onClick={()=>{localStorage.setItem(key,value);changed.dispatchEvent(new Event('change'))}}>
      {value==='unified'?t("Unificado"):t("Lado a lado")}</button>)}
  </fieldset>
}

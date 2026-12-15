import { t } from '../settings/text'
import { eventKey,shortcut } from '../settings/keyboard'
import { useState,useSyncExternalStore,type KeyboardEvent } from 'react'
import { Icon } from '../Icon'
import type { DiffMode } from '../chat/diff'

export const changeLabel=(staged:boolean)=>staged?t('inIndex'):t('localChanges')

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

export function ModePicker({mode,compact=false}:{mode:DiffMode;compact?:boolean}) {
  const choices=[
    {value:'unified',label:t('unified'),icon:'unified'},
    {value:'split',label:t('sideBySide'),icon:'split'},
  ] as const
  return <fieldset className={compact?'segmented file-views':'diff-modes'}><legend className="sr-only">{t('diffLayout')}</legend>
    {choices.map(({value,label,icon})=><button key={value} type="button" data-diff-mode={value} title={label} aria-label={label} aria-pressed={mode===value}
      onClick={()=>{localStorage.setItem(key,value);changed.dispatchEvent(new Event('change'))}}>
      {compact && <Icon name={icon}/>}<span>{label}</span></button>)}
  </fieldset>
}

import { SegmentedControl } from '../ui'
import { t } from '../settings/text'
import { eventKey,shortcut } from '../settings/keyboard'
import { useState,useSyncExternalStore,type KeyboardEvent } from 'react'
import { readTabView,writeTabView } from '../tabs/tabViewState'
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

export function useWordWrap(tab:string|undefined,view="wrap"){
  const [wrap,setWrap]=useState(()=>tab?readTabView<boolean>(tab,view)??false:false)
  function onKeyDownCapture(event:KeyboardEvent){
    if(eventKey(event.nativeEvent)!==shortcut('wrap.toggle','Alt+Z'))return
    event.preventDefault();event.stopPropagation()
    if(!event.repeat){if(tab)writeTabView(tab,view,!wrap);setWrap(!wrap)}
  }
  return {wrap,onKeyDownCapture}
}

export function ModePicker({mode,compact=false}:{mode:DiffMode;compact?:boolean}) {
  const choices=[
    {value:'unified',label:t('unified'),icon:'unified'},
    {value:'split',label:t('sideBySide'),icon:'split'},
  ] as const
  return <SegmentedControl label={t('diffLayout')} value={mode} fit={compact}
    options={choices.map(({value,label,icon})=>({value,label,icon:compact?icon:undefined}))}
    onChange={value=>{localStorage.setItem(key,value);changed.dispatchEvent(new Event('change'))}}/>
}

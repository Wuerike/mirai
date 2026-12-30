import {diffPreference} from './diffPreference'
import { SegmentedControl } from '../ui'
import { t } from '../settings/text'
import { eventKey,shortcut } from '../settings/keyboard'
import { useState,useSyncExternalStore,type KeyboardEvent } from 'react'
import { readTabView,writeTabView } from '../tabs/tabViewState'
import type { DiffMode } from '../chat/diff'

export const changeLabel=(staged:boolean)=>staged?t('inIndex'):t('localChanges')

const preference=diffPreference(()=>localStorage)
export const useDiffMode=()=>useSyncExternalStore(preference.subscribe,preference.mode)
export function useDiffModeIssue(){
  const issue=useSyncExternalStore(preference.subscribe,preference.issue)
  return issue?{issue,recover:preference.recover}:undefined
}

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
    onChange={preference.select}/>
}

import { t } from '../settings/text'
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { tabKey,type TabStrip,type Target,type WorkspaceTab } from '@mirai/contracts'
import { Icon } from '../Icon'
import { sessionKey,type Session } from '../navigation'
import { loadUnsaved, unsavedKey, useUnsaved } from '../files/editorDrafts'
import { UnsavedDialog } from '../files/UnsavedDialog'

const tabIcons = { session:'chat', file:'file', terminal:'terminal', diff:'diff', subagent:'tasks' } as const

export function tabTitle(tab:WorkspaceTab,sessions:Session[]) {
  if(tab.kind==='file') return tab.path.split('/').at(-1)!
  if(tab.kind==='session') return sessions.find(s=>s.key===sessionKey(tab.target))?.title ?? t('session')
  if(tab.kind==='subagent') return tab.name || t('subagent')
  if(tab.kind==='diff' && tab.file) return 'Diff · '+tab.file.split('/').at(-1)
  return (tab.kind==='terminal' ? 'Terminal' : 'Diff')+' · '+tab.name
}

export function WorkspaceTabs({activity,strip,sessions,open,close:remove,children}:{activity:Target;strip:TabStrip;sessions:Session[];open:(tab:WorkspaceTab)=>void;close:(key:string)=>void;children:ReactNode}) {
  const list=useRef<HTMLDivElement>(null)
  // Scroll only this strip. Revealing the tab must preserve focus and the workspace scroll position.
  // biome-ignore lint/correctness/useExhaustiveDependencies: selection and membership change the DOM nodes to observe.
  useLayoutEffect(()=>{
    const tabs=list.current
    const selected=tabs?.querySelector<HTMLElement>('[aria-selected=true]')
    if(!tabs || !selected)return
    const reveal=()=>{
      const view=tabs.getBoundingClientRect()
      const bounds=selected.parentElement!.getBoundingClientRect()
      const inset=parseFloat(getComputedStyle(tabs).paddingInlineStart)
      if(bounds.left<view.left+inset)tabs.scrollLeft+=bounds.left-view.left-inset
      else if(bounds.right>view.right-inset)tabs.scrollLeft+=bounds.right-view.right+inset
    }
    reveal()
    const observer=new ResizeObserver(reveal)
    observer.observe(tabs)
    for(const item of tabs.children)observer.observe(item)
    return ()=>observer.disconnect()
  },[strip.selected,strip.tabs])
  const unsaved=useUnsaved()
  const [asking,setAsking]=useState<Extract<WorkspaceTab,{kind:'file'}>>()
  // biome-ignore lint/correctness/useExhaustiveDependencies: the activity's ids name it; the object changes with every event.
  useEffect(()=>{void loadUnsaved(activity).catch(()=>{})},[activity.environmentId,activity.workspaceId])
  const selectedClose=useRef<(()=>void)|undefined>(undefined)
  selectedClose.current=strip.selected ? ()=>close(strip.selected!) : undefined
  useEffect(()=>{
    // Ctrl+W closes the selected tab, as in VS Code. A terminal keeps the key: there it erases the word before the cursor.
    function keys(event:KeyboardEvent) {
      if(!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey || event.key.toLowerCase()!=='w') return
      if((event.target as HTMLElement | null)?.closest?.('.xterm')) return
      event.preventDefault()
      if(!document.querySelector('dialog[open]')) selectedClose.current?.()
    }
    window.addEventListener('keydown',keys)
    return ()=>window.removeEventListener('keydown',keys)
  },[])
  const dirty=(tab:WorkspaceTab)=>tab.kind==='file' && unsaved.has(unsavedKey(tab))
  function close(id:string) {
    const tab=strip.tabs.find(t=>tabKey(t)===id)
    if(tab?.kind==='file' && dirty(tab)) setAsking(tab)
    else remove(id)
  }
  return <div className="workspace-tabs"><div role="tablist" ref={list} aria-label={t('activityTabs')}>
    {strip.tabs.map((tab,i)=>{
      const id=tabKey(tab),title=tabTitle(tab,sessions)
      return <div key={id} className="workspace-tab" data-selected={id===strip.selected} data-dirty={dirty(tab) || undefined}
        onAuxClick={event=>{if(event.button===1){event.preventDefault();close(id)}}}>
        <button role="tab" type="button" aria-selected={id===strip.selected} tabIndex={id===strip.selected?0:-1}
          onClick={()=>open(tab)} onKeyDown={event=>{
            const n=strip.tabs.length
            const index=event.key==='ArrowLeft'?(i+n-1)%n:event.key==='ArrowRight'?(i+1)%n:event.key==='Home'?0:event.key==='End'?n-1:-1
            if(index>=0){event.preventDefault();open(strip.tabs[index]);list.current?.querySelectorAll<HTMLElement>('[role=tab]')[index]?.focus()}
            if(event.key==='Delete'){event.preventDefault();close(id)}
          }} title={tab.kind==='file'?tab.path+(dirty(tab)?t('unsavedTabSuffix'):''):tab.kind==='subagent'?t('subagentTabPrefix')+title:title}><Icon name={tabIcons[tab.kind]}/><span>{title}</span></button>
        <button type="button" className="icon-button tab-close" aria-label={(dirty(tab) ? t('closeUnsavedTabPrefix') : t('closeTabPrefix'))+title} title={t('closeTab')}
          onClick={()=>close(id)}><Icon name="close"/><span className="tab-dirty" aria-hidden="true"/></button>
      </div>})}
    </div>{children}
    {asking && <UnsavedDialog file={asking} onClose={()=>setAsking(undefined)} onDone={()=>{setAsking(undefined);remove(tabKey(asking))}}/>}
  </div>
}

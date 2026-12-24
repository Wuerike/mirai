import { createPortal } from 'react-dom'
import type { TabPreview } from './useTabDrag'
import { eventKey, shortcut } from '../settings/keyboard'
import { t } from '../settings/text'
import { useLayoutEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react'
import { command,tabKey,type TabAnchor,type TabGroup,type WorkspaceTab } from '@mirai/contracts'
import { InlineName } from '../ActivityItemRow'
import { Icon } from '../Icon'
import { sessionKey,type Session } from '../navigation'
import { loadEditor, unsavedKey, untitledTitle, useUnsaved, type DocumentTab } from '../files/editorDrafts'
import type { OpenFile } from '../files/FileView'
import { UnsavedDialog } from '../files/UnsavedDialog'
import { flushTabs } from './useTabStrips'

const tabIcons = { session:'chat', file:'file', untitled:'file', terminal:'terminal', diff:'diff', subagent:'tasks' } as const
export const tabButtonId = (key:string)=>'workspace-tab-'+encodeURIComponent(key)
export const tabPanelId = (key:string)=>'workspace-panel-'+encodeURIComponent(key)

export function tabTitle(tab:WorkspaceTab,sessions:Session[]) {
  if(tab.kind==='file') return tab.path.split('/').at(-1)!
  if(tab.kind==='untitled') return untitledTitle(tab)||t('untitledFileName',tab.number)
  if(tab.kind==='session') return sessions.find(s=>s.key===sessionKey(tab.target))?.title ?? t('session')
  if(tab.kind==='subagent') return tab.name || t('subagent')
  if(tab.kind==='diff' && tab.file) return 'Diff · '+tab.file.split('/').at(-1)
  return (tab.kind==='terminal' ? 'Terminal' : 'Diff')+' · '+tab.name
}

type Props = {group:TabGroup;tabs:WorkspaceTab[];area:string;label:string;focused:boolean;focus:()=>void;
  sessions:Session[];editable:boolean;open:(tab:WorkspaceTab)=>void;close:(key:string)=>void;saved:(file:OpenFile)=>void;children?:ReactNode
  drag:(event:PointerEvent<HTMLButtonElement>,key:string)=>void;preview?:TabPreview;drop?:TabAnchor}

export function WorkspaceTabs({group,tabs,area,label,focused,focus,sessions,editable,open,close:remove,saved,children,drag,preview,drop}:Props) {
  const list=useRef<HTMLDivElement>(null),strip=useRef<HTMLDivElement>(null)
  const [editing,setEditing]=useState<string>(),restore=useRef<string|undefined>(undefined)
  useLayoutEffect(()=>{
    if(!editing&&restore.current){document.getElementById(tabButtonId(restore.current))?.focus({preventScroll:true});restore.current=undefined}
  },[editing])
  function finish(id:string){restore.current=id;setEditing(undefined)}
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
  },[group.selected,tabs,editing])
  const unsaved=useUnsaved()
  const [asking,setAsking]=useState<DocumentTab>()
  const selectedClose=useRef<(()=>void)|undefined>(undefined)
  const selected=group.selected
  selectedClose.current=focused && selected ? ()=>close(selected) : undefined
  useLayoutEffect(()=>{
    // Capture the configured close shortcut before xterm sends it to the shell.
    function keys(event:KeyboardEvent) {
      if(!selectedClose.current || !(event.target instanceof Element) || event.target.closest('[data-key-capture]'))return
      const combo=eventKey(event)
      if(!combo || combo!==shortcut('app.close','Mod+W'))return
      event.preventDefault()
      event.stopImmediatePropagation()
      if(!document.querySelector('dialog[open]')) selectedClose.current()
    }
    window.addEventListener('keydown',keys,true)
    return ()=>window.removeEventListener('keydown',keys,true)
  },[])
  const dirty=(tab:WorkspaceTab)=>(tab.kind==='file'||tab.kind==='untitled') && unsaved.has(unsavedKey(tab))
  function close(id:string) {
    const tab=tabs.find(t=>tabKey(t)===id)
    if(tab?.kind==='untitled'){
      // A background buffer can be restored before the initial dirty-state list arrives.
      // Wait for its stored contents and any queued edits before allowing a clean close.
      void flushTabs().then(()=>loadEditor(tab)).then(
        value=>{if(value.dirty)setAsking(tab);else remove(id)},
        ()=>setAsking(tab))
    }else if(tab?.kind==='file'&&dirty(tab))setAsking(tab)
    else remove(id)
  }
  // Close buttons and the inline editor share the scrolling surface but are not tabs.
  const ownedTabs=tabs.map(tabKey).filter(key=>key!==editing).map(tabButtonId).join(' ')
  // biome-ignore lint/a11y/noStaticElementInteractions: pressing or focusing a control chooses its column for workspace commands.
  return <div ref={strip} className="workspace-tabs" data-pane={group.id} data-focused={focused} style={{gridArea:area}}
    onPointerDownCapture={focus} onFocusCapture={focus}>
    {ownedTabs&&<div className="sr-only" role="tablist" aria-label={label} aria-owns={ownedTabs}/>}
    <div className="tab-strip" ref={list}>
    {tabs.map((tab,i)=>{
      const id=tabKey(tab),title=tabTitle(tab,sessions)
      const terminal=tab.kind==='terminal'?[title,tab.target.worktreeId?tab.path.split(/[\\/]/).filter(Boolean).at(-1):t('drafts'),tab.path].filter(Boolean).join(' · '):undefined
      const session=tab.kind==='session'?sessions.find(s=>s.key===sessionKey(tab.target)):undefined
      const renameable=editable&&(tab.kind==='terminal'||!!session&&!session.ended)
      return <div key={id} className="workspace-tab panel-tab" data-renameable={renameable} data-tab-key={id} data-selected={id===group.selected} data-dirty={dirty(tab) || undefined}
        data-dragging={preview?.key===id || undefined}
        onAuxClick={event=>{if(event.button===1){event.preventDefault();close(id)}}}>
        {editing===id&&(tab.kind==='session'||tab.kind==='terminal')?<InlineName name={tab.kind==='session'?title:tab.name}
          label={tab.kind==='session'?t('sessionName'):t('terminalName')} disabled={!renameable} errorHost={strip.current} finish={()=>finish(id)}
          rename={name=>window.mirai!.command(tab.kind==='session'?command('session.rename',tab.target,{title:name}):command('terminal.rename',tab.target,{id:tab.terminalId,name}))}/>:<>
        <button id={tabButtonId(id)} role="tab" type="button" aria-label={terminal} aria-controls={tabPanelId(id)} aria-selected={id===group.selected} tabIndex={id===group.selected?0:-1}
          onPointerDown={event=>drag(event,id)} onClick={()=>open(tab)} onKeyDown={event=>{
            if(event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.nativeEvent.isComposing)return
            if(event.key==='F2'&&renameable){event.preventDefault();setEditing(id);return}
            const n=tabs.length
            const index=event.key==='ArrowLeft'?(i+n-1)%n:event.key==='ArrowRight'?(i+1)%n:event.key==='Home'?0:event.key==='End'?n-1:-1
            if(index>=0){event.preventDefault();open(tabs[index]);list.current?.querySelectorAll<HTMLElement>('[role=tab]')[index]?.focus({preventScroll:true})}
            if(event.key==='Delete'){event.preventDefault();close(id)}
          }} title={tab.kind==='file'?tab.path+(dirty(tab)?t('unsavedTabSuffix'):''):tab.kind==='untitled'?t('untitledFileName',tab.number)+(dirty(tab)?t('unsavedTabSuffix'):''):tab.kind==='subagent'?t('subagentTabPrefix')+title:terminal??title}><Icon name={tabIcons[tab.kind]}/><span>{title}</span></button>
        <button type="button" className="icon-button tab-close" data-size="sm" aria-label={(dirty(tab) ? t('closeUnsavedTabPrefix') : t('closeTabPrefix'))+title} title={terminal?t('keepShellRunning',title):t('closeTabPrefix')+title}
          onClick={()=>close(id)}><Icon name="close"/><span className="tab-dirty" aria-hidden="true"/></button></>}
        {preview?.key===id && createPortal(<div aria-hidden="true" className="tab-drag-preview"
          style={{width:preview.width,height:preview.height,transform:`translate3d(${preview.x}px,${preview.y}px,0)`}}>
          <Icon name={tabIcons[tab.kind]}/><span>{title}</span>
          {dirty(tab) && <span className="tab-dirty"/>}
        </div>,document.body)}
        {drop?.key===id && <span className="tab-drop-marker" data-edge={drop.edge} aria-hidden="true"/>}
      </div>})}
    </div>{children}
    {asking && <UnsavedDialog file={asking} onClose={()=>setAsking(undefined)} onDone={()=>{setAsking(undefined);remove(tabKey(asking))}} onSaved={file=>{setAsking(undefined);saved(file)}}/>}
  </div>
}

import { createPortal } from 'react-dom'
import type { TabPreview } from './useTabDrag'
import { eventKey, shortcut } from '../settings/keyboard'
import { t } from '../settings/text'
import { useLayoutEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react'
import { tabKey,type TabAnchor,type TabGroup,type WorkspaceTab } from '@mirai/contracts'
import { TabNameEditor } from './TabNameEditor'
import { Icon } from '../Icon'
import { TabOverflowMenu } from './TabOverflowMenu'
import { revealTab, useTabOverflow } from './useTabOverflow'
import { sessionKey,type Session } from '../navigation'
import { draftsKnown, visibleDraft, loadEditor, unsavedKey, untitledTitle, useUnsaved, type DocumentTab } from '../files/editorDrafts'
import type { OpenFile } from '../files/FileView'
import {pendingSaveAs,SaveUntitledDialog} from '../files/SaveUntitledDialog'
import { pendingClose } from '../files/closeDraft'
import { UnsavedDialog } from '../files/UnsavedDialog'
import { TabRecoveryNotice, type RecoveryActions } from './TabRecoveryNotice'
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

type Props = {recovery?:RecoveryActions;group:TabGroup;tabs:WorkspaceTab[];area:string;label:string;focused:boolean;focus:()=>void;
  sessions:Session[];editable:boolean;open:(tab:WorkspaceTab)=>void;close:(key:string)=>void;saved:(file:OpenFile)=>void;children?:ReactNode
  drag:(event:PointerEvent<HTMLButtonElement>,key:string)=>void;preview?:TabPreview;drop?:TabAnchor}

export function WorkspaceTabs({recovery,group,tabs,area,label,focused,focus,sessions,editable,open,close:remove,saved,children,drag,preview,drop}:Props) {
  const strip=useRef<HTMLDivElement>(null)
  const [editing,setEditing]=useState<string>(),restore=useRef<string|undefined>(undefined)
  useLayoutEffect(()=>{
    if(!editing&&restore.current){document.getElementById(tabButtonId(restore.current))?.focus({preventScroll:true});restore.current=undefined}
  },[editing])
  function finish(id:string){restore.current=id;setEditing(undefined)}
  const {list,hidden}=useTabOverflow(tabs,group.selected,editing)
  const unsaved=useUnsaved()
  const [asking,setAsking]=useState<DocumentTab>()
  const [checkingSave,setCheckingSave]=useState<Extract<WorkspaceTab,{kind:'untitled'}>>()
  const selectedClose=useRef<(()=>void)|undefined>(undefined)
  const selected=group.selected
  selectedClose.current=focused && selected ? ()=>close(selected) : undefined
  useLayoutEffect(()=>{
    // Capture the configured close shortcut before xterm sends it to the shell.
    function keys(event:KeyboardEvent) {
      if(!selectedClose.current || !(event.target instanceof Element) || event.target.closest('[data-key-capture],.session-rename,.tab-rename-error'))return
      const combo=eventKey(event)
      if(!combo || combo!==shortcut('app.close','Mod+W'))return
      event.preventDefault()
      event.stopImmediatePropagation()
      if(!document.querySelector('dialog[open]')) selectedClose.current()
    }
    window.addEventListener('keydown',keys,true)
    return ()=>window.removeEventListener('keydown',keys,true)
  },[])
  const dirty=(tab:WorkspaceTab)=>(tab.kind==='file'||tab.kind==='untitled') && (unsaved.has(unsavedKey(tab))||visibleDraft(tab)?.dirty===true)
  function close(id:string) {
    const tab=tabs.find(t=>tabKey(t)===id)
    // The service may already have replaced the original tab. Resolve that save before a close or discard.
    if(tab?.kind==='untitled'&&pendingSaveAs(tab)){setCheckingSave(tab);return}
    if((tab?.kind==='untitled'||tab?.kind==='file')&&pendingClose(tab)){setAsking(tab);return}
    if(tab?.kind==='untitled'||tab?.kind==='file'&&!dirty(tab)&&!draftsKnown(tab.target)){
      // A background buffer can be restored before the initial dirty-state list arrives.
      // Wait for its stored contents and any queued edits before allowing a clean close.
      void flushTabs().then(()=>loadEditor(tab)).then(
        value=>{if(value.dirty)setAsking(tab);else remove(id)},
        ()=>setAsking(tab))
    }else if(tab?.kind==='file'&&dirty(tab))setAsking(tab)
    else remove(id)
  }
  const items=tabs.map(tab=>{
    const id=tabKey(tab),title=tabTitle(tab,sessions)
    const terminal=tab.kind==='terminal'?[title,tab.target.worktreeId?tab.path.split(/[\\/]/).filter(Boolean).at(-1):t('drafts'),tab.path].filter(Boolean).join(' · '):undefined
    const session=tab.kind==='session'?sessions.find(s=>s.key===sessionKey(tab.target)):undefined
    const renameable=editable&&(tab.kind==='terminal'||!!session&&!session.ended)
    const modified=dirty(tab)
    const closeLabel=(modified?t('closeUnsavedTabPrefix'):t('closeTabPrefix'))+title
    const closeTitle=terminal?t('keepShellRunning',title):closeLabel
    const detail=tab.kind==='file'||tab.kind==='terminal'?tab.path:tab.kind==='diff'?tab.file:undefined
    return {tab,id,title,terminal,renameable,closeLabel,closeTitle,detail,modified,icon:tabIcons[tab.kind]}
  })
  // Close buttons and the inline editor share the scrolling surface but are not tabs.
  const ownedTabs=items.map(item=>item.id).filter(key=>key!==editing).map(tabButtonId).join(' ')
  return <div ref={strip} className="workspace-tabs" data-density="header" data-pane={group.id} data-focused={focused} style={{gridArea:area}}
    onPointerDownCapture={event=>{if(!(event.target as Element).closest('.tab-recovery'))focus()}}
    onFocusCapture={event=>{if(!event.target.closest('.tab-recovery'))focus()}}>
    {ownedTabs&&<div className="sr-only" role="tablist" aria-label={label} aria-owns={ownedTabs}/>}
    <div className="tab-viewport">
      <div className="tab-strip" ref={list} data-left={hidden.left||undefined} data-right={hidden.right||undefined}>
      {items.map(({tab,id,title,terminal,renameable,closeLabel,closeTitle,modified,icon},i)=>{
        return <div key={id} className="workspace-tab panel-tab" data-renameable={renameable} data-tab-key={id} data-selected={id===group.selected} data-dirty={modified || undefined}
          data-dragging={preview?.key===id || undefined}
          onAuxClick={event=>{if(event.button===1 && editing!==id){event.preventDefault();close(id)}}}>
          {editing===id&&(tab.kind==='session'||tab.kind==='terminal')?<TabNameEditor tab={tab} name={tab.kind==='session'?title:tab.name}
            disabled={!renameable} host={strip} finish={()=>finish(id)}/>:<>
          <button id={tabButtonId(id)} role="tab" type="button" aria-label={terminal} aria-controls={tabPanelId(id)} aria-selected={id===group.selected} tabIndex={id===group.selected?0:-1}
            onPointerDown={event=>drag(event,id)} onClick={()=>open(tab)} onKeyDown={event=>{
              if(event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.nativeEvent.isComposing)return
              if(event.key==='F2'&&renameable){event.preventDefault();setEditing(id);return}
              const n=tabs.length
              const index=event.key==='ArrowLeft'?(i+n-1)%n:event.key==='ArrowRight'?(i+1)%n:event.key==='Home'?0:event.key==='End'?n-1:-1
              if(index>=0){event.preventDefault();open(tabs[index]);list.current?.querySelectorAll<HTMLElement>('[role=tab]')[index]?.focus({preventScroll:true})}
              if(event.key==='Delete'){event.preventDefault();close(id)}
            }} title={tab.kind==='file'?tab.path+(modified?t('unsavedTabSuffix'):''):tab.kind==='untitled'?t('untitledFileName',tab.number)+(modified?t('unsavedTabSuffix'):''):tab.kind==='subagent'?t('subagentTabPrefix')+title:terminal??title}><Icon name={icon}/><span>{title}</span></button>
          <button type="button" className="icon-button tab-close" data-size="xs" aria-label={closeLabel} title={closeTitle}
            onClick={()=>close(id)}><Icon name="close"/><span className="tab-dirty" aria-hidden="true"/></button></>}
          {preview?.key===id && createPortal(<div aria-hidden="true" className="tab-drag-preview"
            style={{width:preview.width,height:preview.height,transform:`translate3d(${preview.x}px,${preview.y}px,0)`}}>
            <Icon name={icon}/><span>{title}</span>
            {modified && <span className="tab-dirty"/>}
          </div>,document.body)}
          {drop?.key===id && <span className="tab-drop-marker" data-edge={drop.edge} aria-hidden="true"/>}
        </div>})}
      </div>
      <TabOverflowMenu items={items} hidden={hidden} close={close} list={list} open={item=>{
        const button=document.getElementById(tabButtonId(item.id))
        if(list.current&&button?.parentElement)revealTab(list.current,button.parentElement)
        open(item.tab)
        button?.focus({preventScroll:true})
      }}/>
    </div>{children}
    {recovery && <TabRecoveryNotice actions={{...recovery,retry:async issue=>{
      const tab=tabs.find(item=>tabKey(item)===issue.key)
      if(issue.intent==='closeTab' && issue.outcome==='confirmedOpen' && (tab?.kind==='file'||tab?.kind==='untitled')){
        if(dirty(tab) || await loadEditor(tab).then(value=>value.dirty,()=>true)){
          setAsking(tab)
          return
        }
      }
      await recovery.retry(issue)
    }}}/>}
    {checkingSave&&<SaveUntitledDialog file={checkingSave} onClose={()=>setCheckingSave(undefined)}
      onSaved={file=>{setCheckingSave(undefined);saved(file)}}/>}
    {asking && <UnsavedDialog file={asking} onClose={()=>setAsking(undefined)} onDone={()=>{setAsking(undefined);remove(tabKey(asking))}} onSaved={file=>{setAsking(undefined);saved(file)}}/>}
  </div>
}

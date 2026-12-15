import { layoutFor, tabKey, type TabGroupId, type TabStrip, type Target, type WorkspaceTab } from '@mirai/contracts'
import { type CSSProperties, type ReactNode, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { loadUnsaved } from '../files/editorDrafts'
import type { Session } from '../navigation'
import { eventKey, registerTabNavigation, shortcut } from '../settings/keyboard'
import type { TabNavigation } from '../settings/keymap'
import { t } from '../settings/text'
import { minPaneWidth, PaneDivider } from './PaneDivider'
import { tabButtonId, tabPanelId, WorkspaceTabs } from './WorkspaceTabs'
import { useTabDrag } from './useTabDrag'
import type { TabEdit } from './useTabStrips'

type Props = {
  activity:Target; strip:TabStrip; sessions:Session[]; edit:(edit:TabEdit)=>void; select:(tab:WorkspaceTab)=>void
  save:()=>boolean
  actions:(group:TabGroupId, selected:WorkspaceTab|undefined, last:boolean)=>ReactNode
  content:(tab:WorkspaceTab, group:TabGroupId, focused:boolean)=>ReactNode
}

export function WorkspacePane({activity,strip,sessions,edit,select,save,actions,content}:Props) {
  const [preview,setPreview]=useState<number>()
  const frame=useRef<HTMLDivElement>(null)
  const {layout,panes}=useMemo(()=>{
    const layout=layoutFor(strip)
    const tabs=new Map(strip.tabs.map(tab=>[tabKey(tab),tab]))
    const panes=layout.groups.map((group,index)=>({
      group,column:1+2*index,focused:layout.focus===group.id,
      items:group.keys.flatMap(key=>tabs.get(key) ?? []),
      selected:group.selected ? tabs.get(group.selected) : undefined,
    }))
    return {layout,panes}
  },[strip])
  const dragging=useTabDrag(layout,edit)
  const drop=dragging.feedback?.drop
  const split=layout.groups.length===2
  const ratio=preview ?? layout.ratio
  // biome-ignore lint/correctness/useExhaustiveDependencies: the activity's ids name it; the object changes with every event.
  useEffect(()=>{void loadUnsaved(activity).catch(()=>{})},[activity.environmentId,activity.workspaceId])
  useEffect(()=>{if(!split)setPreview(undefined)},[split])
  const pendingFocus=useRef<{key:string;composer:boolean}>(undefined)
  const navigate=useRef<(navigation:TabNavigation,source:Element)=>boolean>(()=>false)
  navigate.current=(navigation,source)=>{
    if(!frame.current || frame.current.closest('[inert]'))return false
    if(navigation==='reopen'){edit({reopen:true});return true}
    const pane=panes.find(pane=>pane.focused)
    const selected=pane?.group.selected
    if(!pane || !selected || !pane.items.length)return true
    const {items,group}=pane
    const current=group.keys.indexOf(selected)
    const next=typeof navigation==='number' ? navigation-1 : navigation==='last' ? items.length-1
      : (current+items.length+(navigation==='next' ? 1 : -1))%items.length
    const item=items[next]
    if(!item)return true
    const key=tabKey(item)
    if(key===selected)return true
    if(frame.current.contains(source))pendingFocus.current={key,composer:!!source.closest('.composer-field')}
    select(item)
    return true
  }
  useLayoutEffect(()=>registerTabNavigation((navigation,source)=>navigate.current(navigation,source)),[])
  useLayoutEffect(()=>{
    const intent=pendingFocus.current
    if(!intent || intent.key!==strip.selected)return
    pendingFocus.current=undefined
    const composer=intent.composer && document.getElementById(tabPanelId(intent.key))?.querySelector<HTMLTextAreaElement>('.composer-field textarea')
    const control=composer || document.getElementById(tabButtonId(intent.key))
    control?.focus({preventScroll:true})
  },[strip.selected])
  function focus(group:TabGroupId){
    if(layout.focus!==group)edit({focus:group})
  }
  // biome-ignore lint/a11y/noStaticElementInteractions: keyboard save also works when focus is on the selected file tab.
  return <div className="workspace-panes" ref={frame} data-split={split} {...dragging.handlers} onKeyDown={event=>{
    if(!event.defaultPrevented && event.target instanceof Element && !event.target.closest('dialog,[data-key-capture]') &&
      eventKey(event.nativeEvent)===shortcut('file.save','Mod+S') && save())event.preventDefault()
  }} style={{
    '--pane-left':`${ratio}fr`,'--pane-right':`${1-ratio}fr`,'--pane-minimum':`${minPaneWidth}px`,
  } as CSSProperties}>
    {split && <PaneDivider ratio={ratio} preview={setPreview} resize={value=>edit({resize:value})}/>}
    {panes.map(({group,items,column,focused,selected},index)=>
      <WorkspaceTabs key={group.id} group={group} tabs={items} column={column} sessions={sessions}
        label={t(split ? (index===0 ? 'leftActivityTabs' : 'rightActivityTabs') : 'activityTabs')}
        focused={focused} focus={()=>focus(group.id)} open={select} close={key=>edit({close:key,remember:true})}
        drag={dragging.begin} preview={dragging.feedback?.preview} drop={drop?.group===group.id && 'anchor' in drop ? drop.anchor : undefined}>
        {actions(group.id,selected,index===panes.length-1)}
      </WorkspaceTabs>
    )}
    {/* The selected views share one keyed list, so a tab moving between columns keeps its mounted view. */}
    {panes.map(({group,selected,column,focused})=>{
      if(!selected)return null
      const key=tabKey(selected)
      return <section key={key} id={tabPanelId(key)} role="tabpanel" aria-labelledby={tabButtonId(key)}
        className={'workspace-pane-content'+(selected.kind==='session' || selected.kind==='subagent' ? ' chat-view' : '')}
        data-pane={group.id} data-focused={focused} data-split-edge={drop?.group===group.id && 'side' in drop ? drop.side : undefined}
        style={{gridColumn:column}}
        onPointerDownCapture={()=>focus(group.id)} onFocusCapture={()=>focus(group.id)}>
        {content(selected,group.id,focused)}
      </section>
    })}
  </div>
}

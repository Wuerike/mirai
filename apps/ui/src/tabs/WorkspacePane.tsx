import { hasTabAxis, layoutFor, tabKey, type TabAxis, type TabGroupId, type TabSplit, type TabStrip, type Target, type WorkspaceTab } from '@mirai/contracts'
import { type CSSProperties, type ReactNode, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import {OpenDocument,SurfaceContext,GroupContext,type EditorSurface} from '../files/OpenDocument'
import { ReleaseIssue } from '../files/ReleaseIssue'
import type { OpenFile } from '../files/FileView'
import { loadUnsaved } from '../files/editorDrafts'
import type { Session } from '../navigation'
import { eventKey, registerTabNavigation, shortcut } from '../settings/keyboard'
import type { TabNavigation } from '../settings/keymap'
import { t } from '../settings/text'
import { panelGap } from '../SidebarResizer'
import { classify, type TabIssue } from './tabRecovery'
import type { RecoveryActions } from './TabRecoveryNotice'
import { PaneDivider } from './PaneDivider'
import { RecoverySource } from '../ui'
import { tabTitle } from './tabTitle'
import { tabButtonId, tabPanelId, WorkspaceTabs } from './WorkspaceTabs'
import { TabViewContext } from './tabViewState'
import { useTabDrag } from './useTabDrag'
import type { TabEdit } from './useTabStrips'

type Props = {
  recovery?:RecoveryActions
  frameWidth:number; minimum:number; allowSplit:boolean
  activity:Target; strip:TabStrip; sessions:Session[]; editable:boolean; edit:(edit:TabEdit)=>void; select:(tab:WorkspaceTab)=>void
  save:()=>boolean; saved:(file:OpenFile)=>void
  actions:(group:TabGroupId, selected:WorkspaceTab|undefined)=>ReactNode
  content:(tab:WorkspaceTab, group:TabGroupId, focused:boolean)=>ReactNode
}

type GridBounds = {left:number;right:number;top:number;bottom:number}
type Divider = {axis:TabAxis; bounds:GridBounds}

function grid(node:TabGroupId|TabSplit,bounds:GridBounds,panels:Map<TabGroupId,GridBounds>,dividers:Divider[]) {
  if(typeof node==='string'){panels.set(node,bounds);return}
  const {axis,first,second}=node
  if(axis==='columns'){
    grid(first,{...bounds,right:2},panels,dividers)
    grid(second,{...bounds,left:3},panels,dividers)
    dividers.push({axis,bounds:{...bounds,left:2,right:3}})
  }else{
    grid(first,{...bounds,bottom:3},panels,dividers)
    grid(second,{...bounds,top:4},panels,dividers)
    dividers.push({axis,bounds:{...bounds,top:3,bottom:4}})
  }
}

function area({top,left,bottom,right}:GridBounds) {
  return `${top} / ${left} / ${bottom} / ${right}`
}

function paneLabel({top,left,bottom,right}:GridBounds,columns:boolean,rows:boolean) {
  const column=columns && (left===3 ? 'right' : right===2 ? 'left' : undefined)
  const row=rows && (top===4 ? 'bottom' : bottom===3 ? 'top' : undefined)
  if(row==='top')return t(column==='left'?'topLeftActivityTabs':column==='right'?'topRightActivityTabs':'topActivityTabs')
  if(row==='bottom')return t(column==='left'?'bottomLeftActivityTabs':column==='right'?'bottomRightActivityTabs':'bottomActivityTabs')
  return t(column==='left'?'leftActivityTabs':column==='right'?'rightActivityTabs':'activityTabs')
}

export function WorkspacePane({recovery,frameWidth,minimum,allowSplit,activity,strip,sessions,editable,edit,select,save,saved,actions,content}:Props) {
  const [preview,setPreview]=useState<Partial<Record<TabAxis,number>>>({})
  const frame=useRef<HTMLDivElement>(null)
  const {layout,panes,columns,rows,dividers}=useMemo(()=>{
    const saved=layoutFor(strip)
    // Only project the visible tabs. Resizing must never write a flattened layout.
    const layout=allowSplit || !saved.split ? saved : {
      ...saved,split:undefined,
      groups:[{id:saved.focus,keys:strip.tabs.map(tabKey),selected:strip.selected}],
    }
    const tabs=new Map(strip.tabs.map(tab=>[tabKey(tab),tab]))
    const columns=hasTabAxis(layout.split,'columns'), rows=hasTabAxis(layout.split,'rows')
    const panels=new Map<TabGroupId,GridBounds>(), dividers:Divider[]=[]
    grid(layout.split ?? layout.groups[0].id,{top:1,left:1,bottom:rows?6:3,right:columns?4:2},panels,dividers)
    const panes=layout.groups.map(group=>({
      group,bounds:panels.get(group.id)!,focused:layout.focus===group.id,
      items:group.keys.flatMap(key=>tabs.get(key) ?? []),
      selected:group.selected ? tabs.get(group.selected) : undefined,
    }))
    return {layout,panes,columns,rows,dividers}
  },[strip,allowSplit])
  const [surfaces]=useState(()=>new Map<string,EditorSurface>())
  useEffect(()=>{
    for(const [id,surface] of surfaces){
      if(panes.some(pane=>pane.group.id===id&&pane.items.some(item=>item.kind==='file'||item.kind==='untitled')))continue
      surface.instance.dispose()
      surfaces.delete(id)
    }
  },[panes,surfaces])
  useEffect(()=>()=>{for(const surface of surfaces.values())surface.instance.dispose();surfaces.clear()},[surfaces])
  const dragging=useTabDrag(layout,edit,allowSplit,strip.layout)
  const drop=dragging.feedback?.drop
  const reorient=drop && 'side' in drop && layout.groups.some(group=>
    group.keys.length===1 && group.keys[0]===dragging.feedback?.preview.key)
  const length=frameWidth-panelGap
  const limit=columns ? minimum/length : 0
  const width=Math.max(limit,Math.min(1-limit,preview.columns ?? layout.ratio))
  const height=preview.rows ?? layout.rowRatio ?? .5
  const {environmentId,workspaceId}=activity
  const [draftIssue,setDraftIssue]=useState<TabIssue>()
  const request=useRef<AbortController>(undefined)
  const readDrafts=useCallback(async()=>{
    request.current?.abort()
    const controller=new AbortController()
    request.current=controller
    try{
      await loadUnsaved({environmentId,workspaceId},controller.signal)
      if(!controller.signal.aborted)setDraftIssue(undefined)
    }catch(error){
      if(controller.signal.aborted)return
      setDraftIssue(previous=>({id:-1,intent:'loadDrafts',operation:'draft.list',cause:classify(error),outcome:'unknown',
        attempts:[...previous?.attempts??[],{operation:'draft.list',result:'failed'}]}))
    }
  },[environmentId,workspaceId])
  useEffect(()=>{
    void readDrafts()
    return ()=>request.current?.abort()
  },[readDrafts])
  const showDraftIssue=strip.tabs.some(tab=>tab.kind==='file'||tab.kind==='untitled')
  const issues=showDraftIssue && draftIssue ? [...recovery?.issues??[],draftIssue] : recovery?.issues??[]
  useEffect(()=>{
    setPreview(current=>!columns && current.columns!==undefined || !rows && current.rows!==undefined
      ? {columns:columns?current.columns:undefined,rows:rows?current.rows:undefined} : current)
  },[columns,rows])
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
  return <>
  {/* biome-ignore lint/a11y/noStaticElementInteractions: keyboard save also works when focus is on the selected file tab. */}
  <div className="workspace-panes" ref={frame} data-split={columns || rows} data-columns={columns} data-rows={rows} {...dragging.handlers} onKeyDown={event=>{
    if(!event.defaultPrevented && event.target instanceof Element && !event.target.closest('dialog,[data-key-capture]') &&
      eventKey(event.nativeEvent)===shortcut('file.save','Mod+S') && save())event.preventDefault()
  }} style={{
    '--pane-left':`${width*length}px`,
    '--pane-top':`${height*100}%`,'--pane-row-fraction':height,
  } as CSSProperties}>
    {dividers.map(({axis,bounds})=><PaneDivider key={area(bounds)} axis={axis} area={area(bounds)} columnLimit={limit} ratio={axis==='columns'?width:height}
      preview={value=>setPreview(current=>({...current,[axis]:value}))} resize={value=>edit({resize:value,axis})}/>)}
    {panes.map(({group,items,bounds,focused,selected})=>
      <WorkspaceTabs key={group.id} group={group} tabs={items} area={area({...bounds,bottom:bounds.top+1})} sessions={sessions} editable={editable}
        recovery={recovery && {...recovery,retry:issue=>issue.intent==='loadDrafts'?readDrafts():recovery.retry(issue),
          issues:issues.filter(issue=>
          issue.key && strip.tabs.some(tab=>tabKey(tab)===issue.key) ? group.keys.includes(issue.key) : group===layout.groups[0])}}
        label={paneLabel(bounds,columns,rows)}
        focused={focused} focus={()=>focus(group.id)} open={select} close={key=>edit({close:key,remember:true})} saved={saved}
        drag={dragging.begin} preview={dragging.feedback?.preview} drop={drop?.group===group.id && 'anchor' in drop ? drop.anchor : undefined}>
        {actions(group.id,selected)}
      </WorkspaceTabs>
    )}
    {/* The selected views share one keyed list, so a tab moving between panels keeps its mounted view. */}
    <SurfaceContext.Provider value={surfaces}>
    {panes.flatMap(({group,selected,bounds,focused,items})=>items.map(item=>{
      const key=tabKey(item)
      const documentTab=item.kind==='file'||item.kind==='untitled'
      if(item!==selected)return documentTab?<OpenDocument key={key} file={item}/>:null
      const panel=<section key={key} id={tabPanelId(key)} role="tabpanel" aria-labelledby={tabButtonId(key)}
        className={'workspace-pane-content'+(selected.kind==='session' || selected.kind==='subagent' ? ' chat-view' : '')}
        data-pane={group.id} data-focused={focused} data-split-edge={(reorient || drop?.group===group.id) && drop && 'side' in drop ? drop.side : undefined}
        style={{gridArea:area({...bounds,top:bounds.top+1})}}
        tabIndex={-1} onPointerDownCapture={event=>{
          if(event.button===1&&event.target instanceof Element&&event.target.closest('.md-document a,.code-editor .file-link'))return
          focus(group.id)
          if(event.target instanceof Element&&!event.target.closest("button,a,input,textarea,select,[contenteditable=true],.monaco-editor,.xterm"))event.currentTarget.focus({preventScroll:true})
        }} onFocusCapture={()=>focus(group.id)}>
        <TabViewContext.Provider value={key}>
          <RecoverySource.Provider value={tabTitle(selected,sessions)}>{content(selected,group.id,focused)}</RecoverySource.Provider>
        </TabViewContext.Provider>
      </section>
      return documentTab?<OpenDocument key={key} file={item}>
        <GroupContext.Provider value={group.id}>{panel}</GroupContext.Provider>
      </OpenDocument>:panel
    }))}
    </SurfaceContext.Provider>
  </div>
  <ReleaseIssue activity={activity}/>
  </>
}

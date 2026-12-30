import { t } from './settings/text'
import {clearWindowIssue,reportWindow} from './windowRecovery'
import { clampExplorerWidth, explorerWidth, readExplorerWidth, saveExplorerWidth } from './explorer/rules'
import { type PointerEvent, useEffect, useRef, useState } from 'react'

const key='mirai.sidebar.width', initial=400, min=220, max=560
export const defaultPanelWidths={navigation:initial,explorer:explorerWidth.initial}
export const rail=48
export const panelGap=4
const clamp=(value:number)=>Math.round(Math.min(max,Math.max(min,value)))

function usePanelWidth(side:'navigation'|'explorer'){
  const [initialValue]=useState(()=>{
    try{return {width:readWidth(side)}}
    catch(error){return {width:defaultPanelWidths[side],error}}
  })
  const [width,setWidth]=useState(initialValue.width)
  const reading=`${side}.width.read` as const
  const writing=`${side}.width` as const
  useEffect(()=>{
    if('error' in initialValue)reportWindow(reading,initialValue.error,()=>setWidth(readWidth(side)))
    return ()=>{clearWindowIssue(reading);clearWindowIssue(writing)}
  },[initialValue,reading,writing,side])
  function resize(value:number){
    const next=side==='navigation'?clamp(value):clampExplorerWidth(value)
    setWidth(next)
    clearWindowIssue(reading)
    const save=()=>{
      if(side==='navigation')localStorage.setItem(key,String(next))
      else saveExplorerWidth(localStorage,next)
    }
    try{save();clearWindowIssue(writing)}
    catch(error){reportWindow(writing,error,save)}
  }
  return [width,resize] as const
}

function readWidth(side:'navigation'|'explorer'){
  return side==='navigation'?clamp(Number(localStorage.getItem(key))||initial):readExplorerWidth(localStorage)
}

export function useSidebarWidth(){return usePanelWidth('navigation')}

type ResizerProps={
  width:number
  available:number
  resize:(value:number)=>void
  preview?:(value:number|undefined)=>void
}

// A drawer previews the visible width until release. A docked panel resizes live.
function useResizeDrag({width,available,resize:commit,preview}:ResizerProps, direction:1|-1) {
  const minimum=direction===1?min:explorerWidth.min
  const limit=Math.min(direction===1?max:explorerWidth.max,available)
  const bound=(value:number)=>Math.round(Math.max(minimum,Math.min(limit,value)))
  const resize=(value:number)=>commit(bound(value))
  const start=useRef({x:0,width})
  const valueAt=(x:number)=>bound(start.current.width+direction*(x-start.current.x))
  const drag={
    onPointerDown(event:PointerEvent<HTMLHRElement>) {
      if(event.button!==0 || !event.isPrimary)return
      event.preventDefault()
      start.current={x:event.clientX,width}
      event.currentTarget.setPointerCapture(event.pointerId)
    },
    onPointerMove(event:PointerEvent<HTMLHRElement>) {
      if(!event.currentTarget.hasPointerCapture(event.pointerId))return
      const next=valueAt(event.clientX)
      if(preview)preview(next)
      else commit(next)
    },
    onPointerUp(event:PointerEvent<HTMLHRElement>) {
      if(!event.currentTarget.hasPointerCapture(event.pointerId))return
      const next=valueAt(event.clientX)
      preview?.(undefined)
      if(!preview || next!==start.current.width)commit(next)
    },
    onLostPointerCapture:()=>preview?.(undefined),
  }
  return {drag,resize,limit}
}

export function SidebarResizer(props:ResizerProps) {
  const {width}=props
  const {drag,resize,limit}=useResizeDrag(props,1)
  return <hr className="sidebar-resizer" aria-orientation="vertical" aria-label={t('sidebarWidth')} tabIndex={0}
    aria-valuenow={width} aria-valuemin={min} aria-valuemax={limit} title={t('resizeSidebarHint')}
    {...drag}
    onDoubleClick={()=>resize(initial)}
    onKeyDown={e=>{
      if(e.key==='ArrowLeft'){e.preventDefault();resize(width-16)}
      if(e.key==='ArrowRight'){e.preventDefault();resize(width+16)}
      if(e.key==='Home'){e.preventDefault();resize(min)}
      if(e.key==='End'){e.preventDefault();resize(max)}
    }}/>
}

export function useExplorerWidth(){return usePanelWidth('explorer')}

/** The right edge's handle: the explorer's width is measured from the window's right side. */
export function ExplorerResizer(props:ResizerProps) {
  const {width}=props
  const {drag,resize,limit}=useResizeDrag(props,-1)
  return <hr className="explorer-resizer" aria-orientation="vertical" aria-label={t('explorerWidth')} tabIndex={0}
    aria-valuenow={width} aria-valuemin={explorerWidth.min} aria-valuemax={limit} title={t('resizeSidebarHint')}
    {...drag}
    onDoubleClick={()=>resize(explorerWidth.initial)}
    onKeyDown={e=>{
      if(e.key==='ArrowLeft'){e.preventDefault();resize(width+16)}
      if(e.key==='ArrowRight'){e.preventDefault();resize(width-16)}
      if(e.key==='Home'){e.preventDefault();resize(explorerWidth.max)}
      if(e.key==='End'){e.preventDefault();resize(explorerWidth.min)}
    }}/>
}

import { t } from './settings/text'
import { explorerWidth, readExplorerWidth, saveExplorerWidth } from './explorer/rules'
import { type PointerEvent, useRef, useState } from 'react'

const key='mirai.sidebar.width', initial=400, min=220, max=560
export const rail=48
export const panelGap=4
const clamp=(value:number)=>Math.round(Math.min(max,Math.max(min,value)))

export function useSidebarWidth() {
  const [width,setWidth]=useState(()=>clamp(Number(localStorage.getItem(key)) || initial))
  function resize(value:number){
    const next=clamp(value)
    setWidth(next);localStorage.setItem(key,String(next))
  }
  return [width,resize] as const
}

// Measure from the grab point so the frame inset and the handle width never shift the panel.
function useResizeDrag(width:number, resize:(value:number)=>void, direction:1|-1) {
  const start=useRef({x:0,width})
  function move(event:PointerEvent<HTMLHRElement>) {
    if(event.currentTarget.hasPointerCapture(event.pointerId)) {
      resize(start.current.width + direction*(event.clientX-start.current.x))
    }
  }
  return {
    onPointerDown(event:PointerEvent<HTMLHRElement>) {
      if(event.button!==0 || !event.isPrimary)return
      event.preventDefault()
      start.current={x:event.clientX,width}
      event.currentTarget.setPointerCapture(event.pointerId)
    },
    onPointerMove:move,
    onPointerUp:move,
  }
}

export function SidebarResizer({width,resize}:{width:number;resize:(value:number)=>void}) {
  return <hr className="sidebar-resizer" aria-orientation="vertical" aria-label={t('sidebarWidth')} tabIndex={0}
    aria-valuenow={width} aria-valuemin={min} aria-valuemax={max} title={t('resizeSidebarHint')}
    {...useResizeDrag(width,resize,1)}
    onDoubleClick={()=>resize(initial)}
    onKeyDown={e=>{
      if(e.key==='ArrowLeft'){e.preventDefault();resize(width-16)}
      if(e.key==='ArrowRight'){e.preventDefault();resize(width+16)}
      if(e.key==='Home'){e.preventDefault();resize(min)}
      if(e.key==='End'){e.preventDefault();resize(max)}
    }}/>
}

export function useExplorerWidth() {
  const [width,setWidth]=useState(()=>readExplorerWidth(localStorage))
  const resize=(value:number)=>setWidth(saveExplorerWidth(localStorage,value))
  return [width,resize] as const
}

/** The right edge's handle: the explorer's width is measured from the window's right side. */
export function ExplorerResizer({width,resize}:{width:number;resize:(value:number)=>void}) {
  return <hr className="explorer-resizer" aria-orientation="vertical" aria-label={t('explorerWidth')} tabIndex={0}
    aria-valuenow={width} aria-valuemin={explorerWidth.min} aria-valuemax={explorerWidth.max} title={t('resizeSidebarHint')}
    {...useResizeDrag(width,resize,-1)}
    onDoubleClick={()=>resize(explorerWidth.initial)}
    onKeyDown={e=>{
      if(e.key==='ArrowLeft'){e.preventDefault();resize(width+16)}
      if(e.key==='ArrowRight'){e.preventDefault();resize(width-16)}
      if(e.key==='Home'){e.preventDefault();resize(explorerWidth.max)}
      if(e.key==='End'){e.preventDefault();resize(explorerWidth.min)}
    }}/>
}

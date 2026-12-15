import { useRef } from 'react'
import { t } from '../settings/text'

export const minPaneWidth=180

function limits(divider:HTMLElement){
  const frame=divider.parentElement?.getBoundingClientRect()
  const handle=divider.getBoundingClientRect()
  if(!frame || frame.width<=handle.width)return
  const width=frame.width-handle.width
  const minimum=Math.min(minPaneWidth,width/2)/width
  return {
    width, minimum, maximum:1-minimum,
    ratio:(handle.left-frame.left)/width,
    at:(x:number)=>Math.min(1-minimum,Math.max(minimum,(x-frame.left)/width)),
  }
}

export function PaneDivider({ratio,preview,resize}:{ratio:number;preview:(value?:number)=>void;resize:(value:number)=>void}){
  const drag=useRef<{pointer:number;offset:number;next?:number}>(undefined)
  function reset(){
    drag.current=undefined
    preview(undefined)
  }
  return <hr className="pane-divider" aria-orientation="vertical" tabIndex={0}
    aria-label={t('tabPaneDivider')} title={t('resizeSidebarHint')} aria-valuenow={Math.round(ratio*100)}
    aria-valuemin={0} aria-valuemax={100}
    onPointerDown={event=>{
      if(event.button!==0 || !event.isPrimary)return
      event.preventDefault()
      const handle=event.currentTarget
      drag.current={pointer:event.pointerId,offset:event.clientX-handle.getBoundingClientRect().left}
      handle.setPointerCapture(event.pointerId)
    }}
    onPointerMove={event=>{
      const gesture=drag.current
      if(!gesture || gesture.pointer!==event.pointerId)return
      const bounds=limits(event.currentTarget)
      if(bounds){gesture.next=bounds.at(event.clientX-gesture.offset);preview(gesture.next)}
    }}
    onPointerUp={event=>{
      const gesture=drag.current
      if(gesture?.pointer!==event.pointerId)return
      const next=gesture.next===undefined ? undefined : limits(event.currentTarget)?.at(event.clientX-gesture.offset)
      reset()
      if(next!==undefined)resize(next)
    }}
    onPointerCancel={reset}
    onLostPointerCapture={reset}
    onDoubleClick={()=>resize(.5)}
    onKeyDown={event=>{
      const bounds=limits(event.currentTarget)
      if(!bounds || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey)return
      const {ratio,width,minimum,maximum}=bounds
      const next=event.key==='ArrowLeft' ? ratio-16/width : event.key==='ArrowRight' ? ratio+16/width
        : event.key==='Home' ? minimum : event.key==='End' ? maximum : undefined
      if(next===undefined)return
      event.preventDefault()
      resize(Math.min(maximum,Math.max(minimum,next)))
    }}/>
}

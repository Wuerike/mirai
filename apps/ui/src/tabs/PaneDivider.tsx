import type { TabAxis } from '@mirai/contracts'
import { useRef } from 'react'
import { t } from '../settings/text'

function limits(divider:HTMLElement,rows:boolean){
  const frame=divider.parentElement?.getBoundingClientRect()
  const handle=divider.getBoundingClientRect()
  if(!frame)return
  const length=rows ? frame.height-handle.height : frame.width-handle.width
  if(length<=0)return
  const minimum=Math.min(rows ? 200 : 180,length/2)/length
  const start=rows ? frame.top : frame.left
  return {
    length, minimum, maximum:1-minimum,
    ratio:((rows ? handle.top : handle.left)-start)/length,
    at:(coordinate:number)=>Math.min(1-minimum,Math.max(minimum,(coordinate-start)/length)),
  }
}

export function PaneDivider({axis,area,ratio,preview,resize}:{
  axis:TabAxis;area:string;ratio:number;preview:(value?:number)=>void;resize:(value:number)=>void
}){
  const rows=axis==='rows'
  const drag=useRef<{pointer:number;offset:number;moved:boolean}>(undefined)
  function reset(){
    drag.current=undefined
    preview(undefined)
  }
  return <hr className="pane-divider" style={{gridArea:area}} aria-orientation={rows ? 'horizontal' : 'vertical'} tabIndex={0}
    aria-label={t(rows ? 'tabRowDivider' : 'tabPaneDivider')} title={t('resizeSidebarHint')} aria-valuenow={Math.round(ratio*100)}
    aria-valuemin={0} aria-valuemax={100}
    onPointerDown={event=>{
      if(event.button!==0 || !event.isPrimary)return
      event.preventDefault()
      const handle=event.currentTarget, bounds=handle.getBoundingClientRect()
      const offset=rows ? event.clientY-bounds.top : event.clientX-bounds.left
      drag.current={pointer:event.pointerId,offset,moved:false}
      handle.setPointerCapture(event.pointerId)
    }}
    onPointerMove={event=>{
      const gesture=drag.current
      if(!gesture || gesture.pointer!==event.pointerId)return
      const bounds=limits(event.currentTarget,rows)
      if(bounds){gesture.moved=true;preview(bounds.at((rows ? event.clientY : event.clientX)-gesture.offset))}
    }}
    onPointerUp={event=>{
      const gesture=drag.current
      if(gesture?.pointer!==event.pointerId)return
      const next=gesture.moved ? limits(event.currentTarget,rows)?.at((rows ? event.clientY : event.clientX)-gesture.offset) : undefined
      reset()
      if(next!==undefined)resize(next)
    }}
    onPointerCancel={reset}
    onLostPointerCapture={reset}
    onDoubleClick={()=>resize(.5)}
    onKeyDown={event=>{
      const bounds=limits(event.currentTarget,rows)
      if(!bounds || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey)return
      const {ratio,length,minimum,maximum}=bounds
      const next=event.key===(rows?'ArrowUp':'ArrowLeft') ? ratio-16/length : event.key===(rows?'ArrowDown':'ArrowRight') ? ratio+16/length
        : event.key==='Home' ? minimum : event.key==='End' ? maximum : undefined
      if(next===undefined)return
      event.preventDefault()
      resize(Math.min(maximum,Math.max(minimum,next)))
    }}/>
}

import type { TabAxis } from '@mirai/contracts'
import { useRef } from 'react'
import { t } from '../settings/text'

function limits(divider:HTMLElement,rows:boolean,columnLimit:number){
  const frame=divider.parentElement?.getBoundingClientRect()
  const handle=divider.getBoundingClientRect()
  if(!frame)return
  const length=rows ? frame.height-handle.height : frame.width-handle.width
  if(length<=0)return
  const minimum=rows ? Math.min(200,length/2)/length : columnLimit
  const start=rows ? frame.top : frame.left
  return {
    length, minimum, maximum:1-minimum,
    ratio:((rows ? handle.top : handle.left)-start)/length,
    at:(coordinate:number)=>Math.min(1-minimum,Math.max(minimum,(coordinate-start)/length)),
  }
}

export function PaneDivider({axis,columnLimit,area,ratio,preview,resize}:{
  axis:TabAxis;columnLimit:number;area:string;ratio:number;preview:(value?:number)=>void;resize:(value:number)=>void
}){
  const rows=axis==='rows'
  const drag=useRef<{pointer:number;offset:number;moved:boolean;initial:number}>(undefined)
  function reset(){
    drag.current=undefined
    preview(undefined)
  }
  return <hr className="pane-divider" style={{gridArea:area}} aria-orientation={rows ? 'horizontal' : 'vertical'} tabIndex={0}
    aria-label={t(rows ? 'tabRowDivider' : 'tabPaneDivider')} title={t('resizeSidebarHint')} aria-valuenow={Math.round(ratio*100)}
    aria-valuemin={rows?0:Math.round(columnLimit*100)} aria-valuemax={rows?100:Math.round((1-columnLimit)*100)}
    onPointerDown={event=>{
      if(event.button!==0 || !event.isPrimary)return
      event.preventDefault()
      const handle=event.currentTarget, bounds=handle.getBoundingClientRect()
      const offset=rows ? event.clientY-bounds.top : event.clientX-bounds.left
      drag.current={pointer:event.pointerId,offset,moved:false,initial:ratio}
      handle.setPointerCapture(event.pointerId)
    }}
    onPointerMove={event=>{
      const gesture=drag.current
      if(!gesture || gesture.pointer!==event.pointerId)return
      const bounds=limits(event.currentTarget,rows,columnLimit)
      if(bounds){gesture.moved=true;preview(bounds.at((rows ? event.clientY : event.clientX)-gesture.offset))}
    }}
    onPointerUp={event=>{
      const gesture=drag.current
      if(gesture?.pointer!==event.pointerId)return
      const bounds=limits(event.currentTarget,rows,columnLimit)
      const next=gesture.moved && bounds ? bounds.at((rows ? event.clientY : event.clientX)-gesture.offset) : undefined
      reset()
      if(bounds && next!==undefined && Math.abs(next-gesture.initial)*bounds.length>=0.5)resize(next)
    }}
    onPointerCancel={reset}
    onLostPointerCapture={reset}
    onDoubleClick={()=>resize(.5)}
    onKeyDown={event=>{
      const bounds=limits(event.currentTarget,rows,columnLimit)
      if(!bounds || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey)return
      const {ratio,length,minimum,maximum}=bounds
      const next=event.key===(rows?'ArrowUp':'ArrowLeft') ? ratio-16/length : event.key===(rows?'ArrowDown':'ArrowRight') ? ratio+16/length
        : event.key==='Home' ? minimum : event.key==='End' ? maximum : undefined
      if(next===undefined)return
      event.preventDefault()
      const target=Math.min(maximum,Math.max(minimum,next))
      if(Math.abs(target-ratio)*length>=0.5)resize(target)
    }}/>
}

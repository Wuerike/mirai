import type { TabAnchor, TabGroupId, TabLayout } from '@mirai/contracts'
import { useRef, useState, type KeyboardEvent, type MouseEvent, type PointerEvent } from 'react'
import { tabButtonId } from './WorkspaceTabs'
import type { TabEdit } from './useTabStrips'

type Drop = {group:TabGroupId;anchor:TabAnchor} | {group:TabGroupId;side:'left'|'right'}
type Gesture = {key:string;button:HTMLButtonElement;pointer:number;x:number;y:number;bounds:DOMRect;moved:boolean}
export type TabPreview = {key:string;x:number;y:number;width:number;height:number}

function destination(frame:HTMLElement,layout:TabLayout,key:string,x:number,y:number,autoScroll=false):Drop|undefined {
  // Pointer capture continues delivering events over other panels. Inspect the element under the cursor.
  const area=document.elementFromPoint(x,y)?.closest<HTMLElement>('.workspace-tabs,.workspace-pane-content')
  if(!area || !frame.contains(area))return
  const group=layout.groups.find(group=>group.id===area.dataset.pane)
  if(!group)return
  if(area.classList.contains('workspace-tabs')){
    const list=area.querySelector<HTMLElement>('[role=tablist]')
    if(!list)return
    if(autoScroll){
      const bounds=list.getBoundingClientRect()
      if(x<bounds.left+18)list.scrollLeft-=12
      else if(x>bounds.right-18 && x<=bounds.right)list.scrollLeft+=12
    }
    const tabs=[...list.querySelectorAll<HTMLElement>('[data-tab-key]')].filter(tab=>tab.dataset.tabKey!==key)
    const after=tabs.find(tab=>{
      const bounds=tab.getBoundingClientRect()
      return x<bounds.left+bounds.width/2
    })
    const neighbor=after ?? tabs.at(-1)
    if(neighbor?.dataset.tabKey)return {group:group.id,anchor:{key:neighbor.dataset.tabKey,edge:after ? 'before' : 'after'}}
    return
  }
  if(layout.groups.length===1 && group.keys.length>1){
    const bounds=area.getBoundingClientRect()
    const lane=Math.min(96,bounds.width*.2)
    if(x<=bounds.left+lane)return {group:group.id,side:'left'}
    if(x>=bounds.right-lane)return {group:group.id,side:'right'}
  }
  if(!group.keys.includes(key)){
    const last=group.keys.at(-1)
    if(last)return {group:group.id,anchor:{key:last,edge:'after'}}
  }
}

export function useTabDrag(layout:TabLayout,edit:(edit:TabEdit)=>void) {
  const gesture=useRef<Gesture>(undefined)
  const suppressClick=useRef(false)
  const [feedback,setFeedback]=useState<{preview:TabPreview;drop?:Drop}>()
  function begin(event:PointerEvent<HTMLButtonElement>,key:string){
    if(event.button!==0 || !event.isPrimary)return
    const button=event.currentTarget
    const bounds=button.closest('.workspace-tab')!.getBoundingClientRect()
    button.setPointerCapture(event.pointerId)
    gesture.current={key,button,bounds,pointer:event.pointerId,x:event.clientX,y:event.clientY,moved:false}
  }
  function reset(){
    suppressClick.current=gesture.current?.moved ?? false
    gesture.current=undefined
    setFeedback(undefined)
  }
  function move(event:PointerEvent<HTMLDivElement>){
    const active=gesture.current
    if(active?.pointer!==event.pointerId)return
    if(!active.moved && Math.hypot(event.clientX-active.x,event.clientY-active.y)<5)return
    active.moved=true
    const drop=destination(event.currentTarget,layout,active.key,event.clientX,event.clientY,true)
    const {left,top,width,height}=active.bounds
    setFeedback({drop,preview:{key:active.key,width,height,x:left+event.clientX-active.x,y:top+event.clientY-active.y}})
  }
  function end(event:PointerEvent<HTMLDivElement>){
    const active=gesture.current
    if(active?.pointer!==event.pointerId)return
    reset()
    if(!active.moved)return
    const drop=destination(event.currentTarget,layout,active.key,event.clientX,event.clientY)
    if(!drop)return
    if('side' in drop)edit({split:active.key,side:drop.side})
    else edit({move:active.key,group:drop.group,anchor:drop.anchor})
    const destinationGroup='side' in drop ? (drop.group==='primary' ? 'secondary' : 'primary') : drop.group
    if(!layout.groups.find(group=>group.id===destinationGroup)?.keys.includes(active.key)){
      requestAnimationFrame(()=>{
        const button=document.getElementById(tabButtonId(active.key))
        if(button?.closest<HTMLElement>('.workspace-tabs')?.dataset.pane===destinationGroup)button.focus({preventScroll:true})
      })
    }
  }
  function cancel(event:PointerEvent<HTMLDivElement>){
    if(gesture.current?.pointer===event.pointerId)reset()
  }
  function cancelOnEscape(event:KeyboardEvent<HTMLDivElement>){
    const active=gesture.current
    if(event.key!=='Escape' || !active?.moved)return
    event.preventDefault()
    event.stopPropagation()
    reset()
    if(active.button.hasPointerCapture(active.pointer))active.button.releasePointerCapture(active.pointer)
  }
  return {begin,feedback,handlers:{
    onPointerDownCapture:()=>{suppressClick.current=false},
    onPointerMove:move,onPointerUp:end,onPointerCancel:cancel,onLostPointerCapture:cancel,onKeyDownCapture:cancelOnEscape,
    onClickCapture:(event:MouseEvent<HTMLDivElement>)=>{
      if(!event.detail || !suppressClick.current)return
      suppressClick.current=false
      event.preventDefault()
      event.stopPropagation()
    },
  }}
}

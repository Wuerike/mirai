import { canSplitTab, type TabAnchor, type TabGroupId, type TabLayout, type TabSide } from '@mirai/contracts'
import { useRef, useState, type KeyboardEvent, type MouseEvent, type PointerEvent } from 'react'
import { tabButtonId } from './WorkspaceTabs'
import type { TabEdit } from './useTabStrips'

type Drop = {group:TabGroupId;anchor:TabAnchor} | {group:TabGroupId;side:TabSide}
type Gesture = {key:string;button:HTMLButtonElement;pointer:number;x:number;y:number;bounds:DOMRect;moved:boolean}
export type TabPreview = {key:string;x:number;y:number;width:number;height:number}

function destination(frame:HTMLElement,layout:TabLayout,key:string,x:number,y:number,autoScroll=false):Drop|undefined {
  // Pointer capture continues delivering events over other panels. Inspect the element under the cursor.
  const area=document.elementFromPoint(x,y)?.closest<HTMLElement>('.workspace-tabs,.workspace-pane-content')
  if(!area || !frame.contains(area))return
  const group=layout.groups.find(group=>group.id===area.dataset.pane)
  if(!group)return
  if(area.classList.contains('workspace-tabs')){
    const list=area.querySelector<HTMLElement>('.tab-strip')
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
  const bounds=area.getBoundingClientRect()
  const edges:[TabSide,number,number][]=[
    ['left',x-bounds.left,bounds.width],['right',bounds.right-x,bounds.width],
    ['top',y-bounds.top,bounds.height],['bottom',bounds.bottom-y,bounds.height],
  ]
  const side=edges.sort((a,b)=>a[1]-b[1]).find(([side,distance,size])=>
    distance<=Math.min(96,size*.2) && canSplitTab(layout,key,side,group.id))?.[0]
  if(side)return {group:group.id,side}
  if(!group.keys.includes(key)){
    const last=group.keys.at(-1)
    if(last)return {group:group.id,anchor:{key:last,edge:'after'}}
  }
}

export function useTabDrag(layout:TabLayout,edit:(edit:TabEdit)=>void,allowSplit:boolean,saved?:TabLayout) {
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
  function target(event:PointerEvent<HTMLDivElement>,key:string,scroll=false){
    const drop=destination(event.currentTarget,layout,key,event.clientX,event.clientY,scroll)
    if(allowSplit || !drop)return drop
    if('side' in drop)return
    // Reordering in the combined strip still targets the anchor's original group.
    const group=saved?.groups.find(item=>item.keys.includes(drop.anchor.key))
    return group ? {...drop,group:group.id} : drop
  }
  function move(event:PointerEvent<HTMLDivElement>){
    const active=gesture.current
    if(active?.pointer!==event.pointerId)return
    if(!active.moved && Math.hypot(event.clientX-active.x,event.clientY-active.y)<5)return
    active.moved=true
    const drop=target(event,active.key,true)
    const {left,top,width,height}=active.bounds
    setFeedback({drop,preview:{key:active.key,width,height,x:left+event.clientX-active.x,y:top+event.clientY-active.y}})
  }
  function end(event:PointerEvent<HTMLDivElement>){
    const active=gesture.current
    if(active?.pointer!==event.pointerId)return
    reset()
    if(!active.moved)return
    const drop=target(event,active.key)
    if(!drop)return
    if('side' in drop)edit({split:active.key,side:drop.side,group:drop.group})
    else edit({move:active.key,group:drop.group,anchor:drop.anchor})
    if('side' in drop || !layout.groups.find(group=>group.id===drop.group)?.keys.includes(active.key)){
      const previous = document.activeElement
      requestAnimationFrame(() => {
        // A divider or editor may already have taken focus after the drop.
        if (document.activeElement === previous || document.activeElement === document.body) {
          document.getElementById(tabButtonId(active.key))?.focus({preventScroll:true})
        }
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

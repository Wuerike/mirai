import { useLayoutEffect, useRef, useState } from 'react'
import type { WorkspaceTab } from '@mirai/contracts'

const empty={left:0,right:0}

// Reveal the entire tab, including the curved edges, without scrolling the pane.
export function revealTab(strip:HTMLElement,tab:HTMLElement){
  const view=strip.getBoundingClientRect()
  const bounds=tab.getBoundingClientRect()
  const inset=parseFloat(getComputedStyle(strip).paddingInlineStart)
  if(bounds.left<view.left+inset)strip.scrollLeft+=bounds.left-view.left-inset
  else if(bounds.right>view.right-inset)strip.scrollLeft+=bounds.right-view.right+inset
}

export function useTabOverflow(tabs:WorkspaceTab[],selected:string|null,editing?:string){
  const list=useRef<HTMLDivElement>(null)
  const [hidden,setHidden]=useState(empty)
  // biome-ignore lint/correctness/useExhaustiveDependencies: selection and membership change the DOM nodes to observe.
  useLayoutEffect(()=>{
    const strip=list.current
    const viewport=strip?.parentElement
    if(!strip||!viewport)return
    const items=Array.from(strip.children)
    const measure=()=>{
      let left=0,right=0
      // Include the space taken by the menu trigger when deciding whether it is needed.
      if(strip.scrollWidth>viewport.clientWidth){
        const view=strip.getBoundingClientRect()
        for(const item of items){
          const bounds=item.getBoundingClientRect()
          if(bounds.left<view.left-1)left++
          else if(bounds.right>view.right+1)right++
        }
      }
      setHidden(previous=>previous.left===left&&previous.right===right?previous:{left,right})
    }
    const reveal=()=>{
      const active=strip.querySelector<HTMLElement>('[data-selected=true]')
      if(active)revealTab(strip,active)
      measure()
    }
    const wheel=(event:WheelEvent)=>{
      if(event.ctrlKey||event.deltaX||!event.deltaY||strip.scrollWidth<=strip.clientWidth)return
      const previous=strip.scrollLeft
      strip.scrollLeft+=event.deltaY*(event.deltaMode===1?32:event.deltaMode===2?strip.clientWidth:1)
      if(previous!==strip.scrollLeft)event.preventDefault()
    }
    const observer=new ResizeObserver(reveal)
    observer.observe(strip)
    for(const item of items)observer.observe(item)
    strip.addEventListener('scroll',measure)
    strip.addEventListener('wheel',wheel,{passive:false})
    reveal()
    return ()=>{
      observer.disconnect()
      strip.removeEventListener('scroll',measure)
      strip.removeEventListener('wheel',wheel)
    }
  },[tabs,selected,editing])
  return {list,hidden}
}

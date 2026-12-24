import { moveMenuFocus } from './moveMenuFocus'
import { useEffect, useRef, type KeyboardEvent, type ReactNode } from 'react'

/** A menu at a point (right click, Shift+F10), in the top layer; Esc or a click outside closes it and the focus returns. */
export function ContextMenu({x,y,backward,top,label,onClose,children}:{x:number;y:number;backward?:boolean;top?:number;label:string;onClose:()=>void;children:ReactNode}) {
  const menu=useRef<HTMLDivElement>(null)
  useEffect(()=>{
    const element=menu.current
    if(!element)return
    const opener=document.activeElement as HTMLElement|null
    element.showPopover()
    // Keep the menu inside the window when the click was near an edge.
    const place=()=>{
      const box=element.getBoundingClientRect()
      const left=backward ? x-box.width : x
      const above=top!==undefined && y+box.height>window.innerHeight-8 && top-box.height>=8
      element.style.left=Math.max(8,Math.min(left,window.innerWidth-box.width-8))+'px'
      element.style.top=Math.max(8,Math.min(above ? top-box.height : y,window.innerHeight-box.height-8))+'px'
    }
    place()
    window.addEventListener('resize',place)
    const initial=element.querySelector<HTMLButtonElement>('button:not(:disabled)')??element
    initial.focus()
    return ()=>{
      window.removeEventListener('resize',place)
      if(element.matches(':popover-open')) element.hidePopover()
      // An action that put the focus somewhere (a name field) keeps it; otherwise it returns to where the menu opened.
      const now=document.activeElement
      if(!now || now===document.body || element.contains(now)) opener?.focus()
    }
  },[x,y,backward,top])
  function keyDown(event:KeyboardEvent) {
    if(event.key==='Escape'||event.key==='Tab'){
      event.stopPropagation()
      menu.current?.hidePopover()
      return
    }
    moveMenuFocus(event,[...menu.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? []])
  }
  return <div ref={menu} popover="auto" role="menu" tabIndex={-1} aria-label={label} className="menu context-menu" style={{left:x,top:y}}
    onToggle={event=>{if(event.newState==='closed')onClose()}} onKeyDown={keyDown} onClick={event=>{
      if((event.target as HTMLElement).closest('button'))menu.current?.hidePopover()
    }}>{children}</div>
}

import { useEffect, useRef, type KeyboardEvent, type ReactNode } from 'react'

/** A menu at a point (right click, Shift+F10), in the top layer; Esc or a click outside closes it and the focus returns. */
export function ContextMenu({x,y,backward,top,label,onClose,children}:{x:number;y:number;backward?:boolean;top?:number;label:string;onClose:()=>void;children:ReactNode}) {
  const menu=useRef<HTMLDivElement>(null)
  useEffect(()=>{
    const element=menu.current!
    const opener=document.activeElement as HTMLElement|null
    element.showPopover()
    // Keep the menu inside the window when the click was near an edge.
    function place(){
      const box=element.getBoundingClientRect()
      const left=backward ? x-box.width : x
      const above=top!==undefined && y+box.height>window.innerHeight-8 && top-box.height>=8
      element.style.left=Math.max(8,Math.min(left,window.innerWidth-box.width-8))+'px'
      element.style.top=Math.max(8,Math.min(above ? top-box.height : y,window.innerHeight-box.height-8))+'px'
    }
    place()
    window.addEventListener('resize',place)
    element.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus()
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
    const items=[...menu.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? []]
    const at=items.indexOf(document.activeElement as HTMLButtonElement)
    const next=event.key==='ArrowDown' ? (at+1)%items.length : event.key==='ArrowUp' ? (at-1+items.length)%items.length
      : event.key==='Home' ? 0 : event.key==='End' ? items.length-1 : -1
    if(next<0 || !items.length) return
    event.preventDefault();items[next].focus()
  }
  return <div ref={menu} popover="auto" role="menu" aria-label={label} className="menu context-menu" style={{left:x,top:y}}
    onToggle={event=>{if(event.newState==='closed')onClose()}} onKeyDown={keyDown} onClick={event=>{
      if((event.target as HTMLElement).closest('button'))menu.current?.hidePopover()
    }}>{children}</div>
}

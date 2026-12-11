import { useEffect, useRef, type KeyboardEvent, type ReactNode } from 'react'

/** A menu at a point (right click, Shift+F10), in the top layer; Esc or a click outside closes it and the focus returns. */
export function ContextMenu({x,y,label,onClose,children}:{x:number;y:number;label:string;onClose:()=>void;children:ReactNode}) {
  const menu=useRef<HTMLDivElement>(null)
  useEffect(()=>{
    const element=menu.current!
    const opener=document.activeElement as HTMLElement|null
    element.showPopover()
    // Keep the menu inside the window when the click was near an edge.
    const box=element.getBoundingClientRect()
    element.style.left=`${Math.max(4,Math.min(x,window.innerWidth-box.width-4))}px`
    element.style.top=`${Math.max(4,Math.min(y,window.innerHeight-box.height-4))}px`
    element.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus()
    return ()=>{
      if(element.matches(':popover-open')) element.hidePopover()
      // An action that put the focus somewhere (a name field) keeps it; otherwise it returns to where the menu opened.
      const now=document.activeElement
      if(!now || now===document.body || element.contains(now)) opener?.focus()
    }
  },[x,y])
  function keyDown(event:KeyboardEvent) {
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

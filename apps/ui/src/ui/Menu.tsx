import { useId, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from 'react'

/**
 * A button that opens a list in the top layer, anchored to it: Esc or a click outside closes it,
 * arrows and Home/End move between the enabled items, and the chosen (or first) item takes the focus.
 */
export function MenuButton({label,button,buttonLabel,title,disabled,placement='below',className='',menuClassName='',role='listbox',onOpen,children}:{
  label:string;button:ReactNode;buttonLabel?:string;title?:string;disabled?:boolean;placement?:'above'|'below';className?:string;menuClassName?:string
  role?:'listbox'|'menu';onOpen?:()=>void;children:(close:()=>void)=>ReactNode
}) {
  const id=useId()
  const anchor={'--menu-anchor':`--menu${id.replace(/[^a-zA-Z0-9_-]/g,'')}`} as CSSProperties
  const menu=useRef<HTMLDivElement>(null)
  const [open,setOpen]=useState(false)
  const close=()=>menu.current?.hidePopover()
  const items=()=>[...menu.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? []]
  function keyDown(event:KeyboardEvent) {
    const list=items(), at=list.indexOf(document.activeElement as HTMLButtonElement)
    const next=event.key==='ArrowDown' ? (at+1)%list.length : event.key==='ArrowUp' ? (at-1+list.length)%list.length
      : event.key==='Home' ? 0 : event.key==='End' ? list.length-1 : -1
    if(next<0 || !list.length) return
    event.preventDefault();list[next].focus()
  }
  return <>
    <button type="button" className={`menu-trigger ${className}`} style={anchor} popoverTarget={id} disabled={disabled}
      aria-haspopup={role} aria-expanded={open} aria-label={buttonLabel} title={title}>{button}</button>
    {/* biome-ignore lint/a11y/noStaticElementInteractions lint/a11y/useAriaPropsSupportedByRole: the role is a prop, listbox or menu, both interactive and labelled. */}
    <div ref={menu} id={id} popover="auto" role={role} aria-label={label} className={`menu ${placement} ${menuClassName}`} style={anchor}
      onKeyDown={keyDown} onToggle={event=>{
        const opened=event.newState==='open'
        setOpen(opened)
        if(!opened) return
        onOpen?.()
        requestAnimationFrame(()=>(menu.current?.querySelector<HTMLButtonElement>('[aria-selected=true]:not(:disabled)') ?? items()[0])?.focus())
      }}>
      {open && children(close)}
    </div>
  </>
}

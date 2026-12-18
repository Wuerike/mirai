import { useId, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from 'react'

/**
 * A button that opens a list in the top layer, anchored to it: Esc or a click outside closes it,
 * arrows and Home/End move between the enabled items, and the chosen (or first) item takes the focus.
 */
export function MenuButton({label,button,buttonLabel,title,descriptionId,disabled,placement='below',className='',menuClassName='',role='listbox',onOpen,onClose,onEscape,children,popupRef}:{
  label:string;button:ReactNode;buttonLabel?:string;title?:string;descriptionId?:string;disabled?:boolean;placement?:'above'|'below';className?:string;menuClassName?:string
  role?:'listbox'|'menu'|'dialog';onOpen?:()=>void;onClose?:()=>void;onEscape?:()=>boolean
  popupRef?:(element:HTMLDivElement|null)=>void;children:(close:()=>void)=>ReactNode
}) {
  const id=useId()
  const anchor={'--menu-anchor':`--menu${id.replace(/[^a-zA-Z0-9_-]/g,'')}`} as CSSProperties
  const menu=useRef<HTMLDivElement>(null)
  const trigger=useRef<HTMLButtonElement>(null)
  const [open,setOpen]=useState(false)
  const close=()=>{
    const restore=menu.current?.contains(document.activeElement)
    menu.current?.hidePopover()
    if(restore)trigger.current?.focus({preventScroll:true})
  }
  const items=()=>[...menu.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? []]
  function keyDown(event:KeyboardEvent) {
    if(event.defaultPrevented)return
    if(event.key==='Escape'){
      event.preventDefault()
      event.stopPropagation()
      if(!onEscape?.()){close();trigger.current?.focus()}
      return
    }
    if(role==='dialog')return
    if(event.key==='Tab'){close();return}
    const list=items(), at=list.indexOf(document.activeElement as HTMLButtonElement)
    const next=event.key==='ArrowDown' ? (at+1)%list.length : event.key==='ArrowUp' ? (at-1+list.length)%list.length
      : event.key==='Home' ? 0 : event.key==='End' ? list.length-1 : -1
    if(next<0 || !list.length) return
    event.preventDefault();list[next].focus()
  }
  return <>
    <button ref={trigger} type="button" className={`menu-trigger ${className}`} style={anchor} popoverTarget={id} disabled={disabled}
      onKeyDown={event=>{
        if(event.key==='ArrowDown'||event.key==='ArrowUp'){
          event.preventDefault()
          menu.current?.showPopover()
        }
      }}
      aria-controls={id} aria-haspopup={role} aria-expanded={open} aria-label={buttonLabel} aria-describedby={descriptionId} title={title}>{button}</button>
    {/* biome-ignore lint/a11y/noStaticElementInteractions lint/a11y/useAriaPropsSupportedByRole: the role is a prop, listbox or menu, both interactive and labelled. */}
    <div ref={element=>{menu.current=element;popupRef?.(element)}} id={id} popover="auto" role={role} aria-label={label} className={`menu ${placement} ${menuClassName}`} style={anchor}
      onKeyDown={keyDown} onBeforeToggle={event=>{
        // Rapid reopenings can coalesce toggle events. Discard pending choices on close.
        if(event.target===event.currentTarget&&event.newState==='closed')onClose?.()
      }} onToggle={event=>{
        if(event.target!==event.currentTarget)return
        const opened=event.newState==='open'
        setOpen(opened)
        if(!opened)return
        onOpen?.()
        requestAnimationFrame(()=>{
          if(!menu.current?.matches(':popover-open'))return
          const selector=role==='dialog'?'[data-menu-focus]:not([inert] *)':'[aria-selected=true]:not(:disabled)'
          const initial=menu.current?.querySelector<HTMLElement>(selector) ?? items()[0]
          initial?.focus()
        })
      }}>
      {open && children(close)}
    </div>
  </>
}

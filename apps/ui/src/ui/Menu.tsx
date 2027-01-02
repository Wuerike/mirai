import { controlAttributes, type Availability, type ControlAttributes } from './controlAttributes'
import { moveMenuFocus } from './moveMenuFocus'
import { Fragment, useId, useLayoutEffect, useRef, useState, type ComponentProps, type CSSProperties, type KeyboardEvent, type ReactNode } from 'react'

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
  // A rapid close and reopen can produce only one native toggle event.
  const [opening,setOpening]=useState(0)
  const open=opening!==0
  // The next animation frame can run before React mounts the menu contents.
  useLayoutEffect(()=>{
    const popup=menu.current
    if(!opening||!popup?.matches(':popover-open'))return
    const selector=role==='dialog'?'[data-menu-focus]:not([inert] *)':'[aria-selected=true]:not(:disabled)'
    const initial=popup.querySelector<HTMLElement>(selector) ?? popup.querySelector<HTMLButtonElement>('button:not(:disabled)')
    initial?.focus()
  },[opening,role])
  const close=()=>{
    const restore=menu.current?.contains(document.activeElement)
    menu.current?.hidePopover()
    if(restore)trigger.current?.focus({preventScroll:true})
  }
  const items=()=>[...menu.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? []]
  function keyDown(event:KeyboardEvent) {
    if(event.defaultPrevented)return
    // A nested modal owns Escape until it closes.
    const dialog=event.target instanceof Element&&event.target.closest('dialog[open]')
    if(dialog&&event.currentTarget.contains(dialog))return
    if(event.key==='Escape'){
      event.preventDefault()
      event.stopPropagation()
      if(!onEscape?.()){close();trigger.current?.focus()}
      return
    }
    if(role==='dialog')return
    if(event.key==='Tab'){close();return}
    moveMenuFocus(event,items())
  }
  return <>
    <button ref={trigger} type="button" className={`menu-trigger ${className}`} style={anchor} popoverTarget={id} disabled={disabled}
      onKeyDown={event=>{
        if(event.key==='Tab'&&role!=='dialog'&&menu.current?.matches(':popover-open'))close()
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
        setOpening(previous=>opened?previous+1:0)
        if(!opened)return
        onOpen?.()
      }}>
      {open && <Fragment key={opening}>{children(close)}</Fragment>}
    </div>
  </>
}

/** Ação em MenuButton ou ContextMenu. O contêiner controla o foco e o fechamento. */
export function MenuItem({danger, ...props}: ControlAttributes & Pick<ComponentProps<'button'>,
  'children'|'disabled'|'onClick'|'title'|'aria-label'|'ref'> & {danger?:boolean}) {
  return <button {...controlAttributes(props)} type="button" role="menuitem" className={danger?'menu-danger':undefined}/>
}

/** Valor de uma lista simples. MenuButton controla as setas e o foco. */
export function MenuOption({selected,availability,...props}:ControlAttributes & Pick<ComponentProps<'button'>,
  'children'|'disabled'|'title'|'aria-label'|'onClick'> & {selected:boolean;availability?:Availability}) {
  return <button {...controlAttributes(props)} type="button" role="option" data-availability={availability} aria-selected={selected}/>
}

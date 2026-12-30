import { RecoveryLayer, Recovery } from './Recovery'
import { Notice } from './Page'
import { DialogFooter, Button } from './Button'
import { t } from '../settings/text'
import { useLayoutEffect, useRef, type ReactNode } from 'react'

/** A modal dialog open while mounted; Esc or a click on the backdrop calls `onClose`. */
export function Dialog({label,onClose,className,children}:{label:string;onClose:()=>void;className?:string;children:ReactNode}) {
  const ref=useRef<HTMLDialogElement>(null)
  useLayoutEffect(()=>{
    const dialog=ref.current
    if(!dialog)return
    dialog.showModal()
    return ()=>dialog.close()
  },[])
  // Esc reaches onCancel; the backdrop click is the pointer's equivalent of it.
  // biome-ignore lint/a11y/useKeyWithClickEvents: the keyboard closes the dialog through onCancel.
  return <dialog ref={ref} className={className ? `dialog ${className}` : 'dialog'} aria-label={label}
    onKeyDown={event=>{
      // A diagnostic can be portalled from an editor with its own Escape shortcut.
      if(event.key==='Escape')event.stopPropagation()
    }}
    onCancel={event=>{if(event.target===ref.current){event.preventDefault();onClose()}}} onClick={event=>{if(event.target===ref.current)onClose()}}>
    <RecoveryLayer><div className="dialog-body">{children}</div></RecoveryLayer>
  </dialog>
}

/** A question with "Cancelar" and one confirming action; Cancelar takes the focus first. */
export function ConfirmDialog({title,children,confirm,tone='primary',busy,error,onConfirm,onClose}:{
  title:string;children?:ReactNode;confirm:string;tone?:'primary'|'danger';busy?:boolean;error?:string;onConfirm:()=>void;onClose:()=>void
}) {
  const heading=useRef<HTMLHeadingElement>(null)
  const cancel=useRef<HTMLButtonElement>(null)
  useLayoutEffect(()=>{
    if(busy)heading.current?.focus()
    else cancel.current?.focus()
  },[busy])
  return <Dialog label={title} onClose={()=>{if(!busy)onClose()}}>
    <h2 ref={heading} tabIndex={-1}>{title}</h2>
    {busy && <span className="sr-only" role="status">{t('loading')}</span>}
    {children}
    {error && <Recovery><Notice tone="error" role="alert">{error}</Notice></Recovery>}
    <DialogFooter>
      <Button ref={cancel} disabled={busy} onClick={onClose}>{t('cancel')}</Button>
      <Button variant={tone} loading={busy} onClick={onConfirm}>{confirm}</Button>
    </DialogFooter>
  </Dialog>
}

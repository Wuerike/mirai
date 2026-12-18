import { t } from '../settings/text'
import { useLayoutEffect, useRef, type ReactNode } from 'react'

/** A modal dialog open while mounted; Esc or a click on the backdrop calls `onClose`. */
export function Dialog({label,onClose,className,children}:{label:string;onClose:()=>void;className?:string;children:ReactNode}) {
  const ref=useRef<HTMLDialogElement>(null)
  useLayoutEffect(()=>{
    const dialog=ref.current!
    dialog.showModal()
    return ()=>dialog.close()
  },[])
  // Esc reaches onCancel; the backdrop click is the pointer's equivalent of it.
  // biome-ignore lint/a11y/useKeyWithClickEvents: the keyboard closes the dialog through onCancel.
  return <dialog ref={ref} className={className ? `dialog ${className}` : 'dialog'} aria-label={label}
    onCancel={event=>{if(event.target===ref.current){event.preventDefault();onClose()}}} onClick={event=>{if(event.target===ref.current)onClose()}}>
    <div className="dialog-body">{children}</div>
  </dialog>
}

/** A question with "Cancelar" and one confirming action; Cancelar takes the focus first. */
export function ConfirmDialog({title,children,confirm,tone='primary',busy,error,onConfirm,onClose}:{
  title:string;children?:ReactNode;confirm:string;tone?:'primary'|'danger';busy?:boolean;error?:string;onConfirm:()=>void;onClose:()=>void
}) {
  return <Dialog label={title} onClose={onClose}>
    <h2>{title}</h2>
    {children}
    {error && <p role="alert">{error}</p>}
    <div className="dialog-actions">
      <button type="button" onClick={onClose}>{t('cancel')}</button>
      <button type="button" className={tone} disabled={busy} onClick={onConfirm}>{confirm}</button>
    </div>
  </Dialog>
}

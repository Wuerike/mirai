import { useLayoutEffect, useRef, type KeyboardEventHandler, type ReactNode, type RefObject } from 'react'

type Props = {
  id?: string
  label: string
  className: string
  trigger?: RefObject<HTMLButtonElement | null>
  onDismiss: (reason: 'outside' | 'escape') => void
  onKeyDown?: KeyboardEventHandler<HTMLDialogElement>
  children: ReactNode
}

/** Non-modal panel. Mount while open and mark one control with data-panel-focus. */
export function AnchoredPanel({id,label,className,trigger,onDismiss,onKeyDown,children}: Props) {
  const panel = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    panel.current?.querySelector<HTMLElement>('[data-panel-focus]')?.focus()
  }, [])
  useLayoutEffect(() => {
    // A live update can remove the focused action.
    if (document.activeElement === document.body) panel.current?.querySelector<HTMLElement>('[data-panel-focus]')?.focus()
  })
  useLayoutEffect(() => {
    const element = panel.current
    if (!element) return
    const outside = (event: PointerEvent) => {
      if (event.target instanceof Node && !element.contains(event.target) && !trigger?.current?.contains(event.target)) onDismiss('outside')
    }
    const dismissOnEscape = (event: KeyboardEvent) => {
      if (event.target instanceof Element && event.target.closest('.recovery-layer:has([aria-expanded=true])')) return
      if (event.key !== 'Escape' || event.isComposing || document.querySelector(':popover-open, dialog:modal')) return
      if (trigger && !element.contains(document.activeElement) && document.activeElement !== trigger.current) return
      event.preventDefault()
      event.stopPropagation()
      onDismiss('escape')
    }
    document.addEventListener('pointerdown', outside, true)
    document.addEventListener('keydown', dismissOnEscape, true)
    return () => {
      document.removeEventListener('pointerdown', outside, true)
      document.removeEventListener('keydown', dismissOnEscape, true)
    }
  }, [trigger,onDismiss])
  return <dialog open ref={panel} id={id} className={className} aria-label={label} onKeyDown={onKeyDown}>{children}</dialog>
}

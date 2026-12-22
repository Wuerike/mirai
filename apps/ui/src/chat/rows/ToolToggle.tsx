import type { ReactNode } from 'react'
import { Icon } from '../../Icon'

export function ToolToggle({open,toggle,children}:{open:boolean;toggle:()=>void;children:ReactNode}) {
  return <button type="button" className="tool-toggle" aria-expanded={open} onClick={toggle}>
    {children}
    <span className="tool-chevron" aria-hidden="true"><Icon name="chevronRight"/></span>
  </button>
}

import type { ComponentProps, ReactNode } from 'react'
import { Icon } from '../Icon'

type Native = ComponentProps<'button'>
type Action = Pick<Native, 'type' | 'disabled' | 'form' | 'title' | 'onClick' | 'ref' |
  'onMouseDown' | 'onPointerDown' | Extract<keyof Native, `aria-${string}`>> & {
  size?: 'xs' | 'sm' | 'md' | 'lg'
  loading?: boolean
}

type ButtonRole =
  | {role?: never}
  | {role: 'radio'; 'aria-checked': boolean; tabIndex: 0 | -1}

const variants = { secondary: '', primary: 'primary', danger: 'danger', ghost: 'ghost-button', link: 'link-button', option: 'request-option' }

/** Ação com texto. O envio exige type="submit". Loading conserva o rótulo e bloqueia ativação. */
export function Button({variant='secondary', size, loading, disabled, type='button', children, ...props}:
  Action & ButtonRole & {variant?: keyof typeof variants; children: ReactNode}) {
  return <button {...props} type={type} className={variants[variant] || undefined} data-action="text" data-size={size}
    aria-busy={loading || props['aria-busy']} disabled={disabled || loading}>
    {loading && <span className="action-spinner" aria-hidden="true"/>}{children}
  </button>
}

/** Ferramenta discreta. label é o nome acessível e o título padrão. Use title para incluir o atalho. */
export function IconButton({icon, label, title, size, loading, disabled, type='button', ...props}:
  Omit<Action,'aria-label'> & {icon: ComponentProps<typeof Icon>['name']; label: string}) {
  return <button {...props} type={type} className="icon-button" data-action="icon" data-size={size}
    title={title ?? label} aria-label={label} aria-busy={loading || props['aria-busy']} disabled={disabled || loading}>
    {loading ? <span className="action-spinner" aria-hidden="true"/> : <Icon name={icon}/>}
  </button>
}

/** The current destination toggles the panel without navigating away from its content. */
export function RailAction({icon,label,current,panel,disabled,badge,onClick}:{
  icon: ComponentProps<typeof Icon>['name']; label: string; current: boolean
  panel: {id:string;expanded:boolean;toggle:()=>void}
  disabled?: boolean; badge?: boolean; onClick: () => void
}) {
  return <button type="button" className={icon==='settings'?'rail-settings':undefined} aria-label={label}
    title={label} aria-current={current?'page':undefined} aria-controls={current?panel.id:undefined}
    aria-expanded={current?panel.expanded:undefined} disabled={disabled} onClick={current?panel.toggle:onClick}>
    <Icon name={icon}/>{badge && <span className="rail-badge" aria-hidden="true"/>}
  </button>
}

export function DialogFooter({children}:{children:ReactNode}) {
  return <div className="dialog-actions" data-density="comfortable">{children}</div>
}

/** Grupo de ações com tabulação nativa, sem navegação composta por setas. */
export function Toolbar({label,children}:{label:string;children:ReactNode}) {
  return <fieldset aria-label={label} className="action-toolbar" data-density="compact">{children}</fieldset>
}

/** Resumo expansível do histórico. O turno separa blocos de trabalho. */
export function Disclosure({expanded,onToggle,turn,children}:{
  expanded:boolean;onToggle:()=>void;turn?:boolean;children:ReactNode
}) {
  return <button type="button" className={turn?'fold-toggle turn-fold':'fold-toggle'} aria-expanded={expanded} onClick={onToggle}>
    {children}<Icon name="chevronRight"/>
  </button>
}

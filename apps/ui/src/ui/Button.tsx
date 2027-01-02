import { controlAttributes, type Availability, type ControlAttributes } from './controlAttributes'
import type { ComponentProps, ReactNode } from 'react'
import { Icon } from '../Icon'

type Native = ComponentProps<'button'>
type Action = ControlAttributes & Pick<Native, 'id' | 'type' | 'disabled' | 'form' | 'title' | 'onClick' | 'ref' |
  'onMouseDown' | 'onPointerDown' | Extract<keyof Native, `aria-${string}`>> & {
  size?: 'xs' | 'sm' | 'md' | 'lg'
  loading?: boolean
}

type ButtonRole =
  | {role?: never}
  | {role: 'radio'; 'aria-checked': boolean; tabIndex: 0 | -1}

const variants = { secondary: '', primary: 'primary', danger: 'danger', ghost: 'ghost-button', filter: 'ghost-button', overlay: '', external: 'link-button', link: 'link-button', option: 'request-option' }

type ButtonVariant =
  | {variant?: Exclude<keyof typeof variants, 'filter'>; availability?: never}
  | {variant: 'filter'; 'aria-pressed': boolean; availability?: Availability}

/** Ação com texto. O envio exige type="submit". Loading conserva o rótulo e bloqueia ativação. */
export function Button({deferDisabledFeedback,variant='secondary', availability, size, loading, disabled, type='button', children, ...props}:
  Action & ButtonRole & ButtonVariant & {deferDisabledFeedback?: boolean; children: ReactNode}) {
  return <button {...controlAttributes(props)} type={type} className={variants[variant] || undefined} data-action="text" data-variant={variant} data-availability={availability} data-size={size} data-defer-disabled={deferDisabledFeedback||undefined}
    aria-busy={loading || props['aria-busy']} disabled={disabled || loading}>
    {loading && <span className="action-spinner" aria-hidden="true"/>}{children}{variant==='external'&&<Icon name="external"/>}
  </button>
}

/** Ferramenta discreta. label é o nome acessível e o título padrão. Use title para incluir o atalho. */
export function IconButton({icon, label, title, variant, size, loading, disabled, type='button', ...props}:
  Omit<Action,'aria-label'> & {label: string} & (
    | {variant?: 'accent' | 'overlay' | 'danger'; icon: ComponentProps<typeof Icon>['name']}
    | {variant: 'favorite'; icon?: never; 'aria-pressed': boolean}
    | {variant: 'alert'; icon?: never; 'aria-expanded': boolean}
  )) {
  return <button {...controlAttributes(props)} type={type} className="icon-button" data-action="icon" data-variant={variant} data-size={size}
    title={title ?? label} aria-label={label} aria-busy={loading || props['aria-busy']} disabled={disabled || loading}>
    {loading ? <span className="action-spinner" aria-hidden="true"/> : <Icon name={variant==='alert'?'errorOctagon':variant==='favorite'?'star':icon}/>}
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
export function Toolbar({label,wrap,children}:{label:string;wrap?:boolean;children:ReactNode}) {
  return <fieldset aria-label={label} className="action-toolbar" data-wrap={wrap||undefined} data-density="compact">{children}</fieldset>
}

/** Um valor ativo entre opções visíveis, com tabulação nativa. */
export function SegmentedControl<T extends string>({label,value,options,onChange,fit,wrap}:{
  label:string;value:T;fit?:boolean;wrap?:boolean;options:readonly {value:T;label:string;disabled?:boolean;title?:string;icon?:ComponentProps<typeof Icon>['name']}[];onChange:(value:T)=>void
}) {
  return <fieldset className="segmented" data-fit={fit||undefined} data-wrap={wrap||undefined} data-density="compact">
    <legend className="sr-only">{label}</legend>
    {options.map(option=><Button key={option.value} title={option.title??(option.icon?option.label:undefined)} aria-label={option.icon?option.label:undefined} aria-pressed={value===option.value}
      disabled={option.disabled} onClick={()=>onChange(option.value)}>
      {option.icon?<><Icon name={option.icon}/><span>{option.label}</span></>:option.label}
    </Button>)}
  </fieldset>
}

/** Resumo expansível do histórico. O turno separa blocos de trabalho. */
export function Disclosure({expanded,onToggle,turn,tool,children}:{
  expanded:boolean;onToggle:()=>void;children:ReactNode
} & ({turn?:boolean;tool?:never} | {tool:boolean;turn?:never})) {
  return <button type="button" className={tool?'tool-toggle':turn?'fold-toggle turn-fold':'fold-toggle'} aria-expanded={expanded} onClick={onToggle}>
    {children}{tool?<span className="tool-chevron" aria-hidden="true"><Icon name="chevronRight"/></span>:<Icon name="chevronRight"/>}
  </button>
}

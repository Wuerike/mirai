import { Icon } from '../Icon'
import { NoticeSource } from './Recovery'
import { useContext, type ReactNode, type Ref } from 'react'

/** A management page: its title (the page's h1), an optional lede and actions, then the content. */
export function Page({ref,title,titleExtra,lede,actions,label,className,children}:{
  ref?:Ref<HTMLElement>;title:ReactNode;titleExtra?:ReactNode;lede?:ReactNode;actions?:ReactNode;label?:string;className?:string;children?:ReactNode
}) {
  return <section ref={ref} className={className ? `page ${className}` : 'page'} aria-label={label ?? (typeof title==='string' ? title : undefined)}>
    <header className="page-header">
      <div className="page-title"><h1 data-recovery-protect="">{title}</h1>{titleExtra}</div>
      {lede && <p className="page-lede">{lede}</p>}
      {actions && <div className="actions">{actions}</div>}
    </header>
    {children}
  </section>
}

/** What a view shows with nothing in it: a title, what to do next and, when useful, the actions. */
export function EmptyState({title,level=1,children,actions}:{title:string;level?:1|2;children?:ReactNode;actions?:ReactNode}) {
  const Heading=level===1 ? 'h1' : 'h2'
  return <section className="empty-state" aria-label={title}>
    <Heading>{title}</Heading>
    {children}
    {actions && <div className="actions">{actions}</div>}
  </section>
}

/** A block message in the flow of a page: information, a warning that asks for a decision, or a failure. */
export function Notice({tone='info',title,role,label,className,children,actions}:{
  tone?:'info'|'warn'|'error';title?:string;role?:'status'|'alert';label?:string;className?:string;children?:ReactNode;actions?:ReactNode
}) {
  const source=useContext(NoticeSource)
  const heading=title??source
  return <section className={`notice ${tone}${className ? ` ${className}` : ''}`} role={role} aria-label={label ?? heading}>
    {tone!=='info'&&<span className="notice-symbol"><Icon name={tone==='error'?'errorOctagon':'alert'}/></span>}
    {heading && <h2 className="notice-title" data-inherited={!title||undefined}>{heading}</h2>}
    {heading&&!title&&<span aria-hidden="true" className="notice-separator"> · </span>}
    {children}
    {actions && <div className="actions">{actions}</div>}
  </section>
}

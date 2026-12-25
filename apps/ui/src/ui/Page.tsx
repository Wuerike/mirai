import type { ReactNode, Ref } from 'react'

/** A management page: its title (the page's h1), an optional lede and actions, then the content. */
export function Page({ref,title,titleExtra,lede,actions,label,className,children}:{
  ref?:Ref<HTMLElement>;title:ReactNode;titleExtra?:ReactNode;lede?:ReactNode;actions?:ReactNode;label?:string;className?:string;children?:ReactNode
}) {
  return <section ref={ref} className={className ? `page ${className}` : 'page'} aria-label={label ?? (typeof title==='string' ? title : undefined)}>
    <header className="page-header">
      <div className="page-title"><h1>{title}</h1>{titleExtra}</div>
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
  return <section className={`notice ${tone}${className ? ` ${className}` : ''}`} role={role} aria-label={label ?? title}>
    {title && <h2 className="notice-title">{title}</h2>}
    {children}
    {actions && <div className="actions">{actions}</div>}
  </section>
}

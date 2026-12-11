import { useRef, type ReactNode } from 'react'
import { tabKey,type TabStrip,type WorkspaceTab } from '@mirai/contracts'
import { Icon } from '../Icon'
import { sessionKey,type Session } from '../navigation'

export function tabTitle(tab:WorkspaceTab,sessions:Session[]) {
  if(tab.kind==='file') return tab.path.split('/').at(-1)!
  if(tab.kind==='session') return sessions.find(s=>s.key===sessionKey(tab.target))?.title ?? 'Sessão'
  if(tab.kind==='subagent') return tab.name || 'Subagente'
  if(tab.kind==='diff' && tab.file) return 'Diff · '+tab.file.split('/').at(-1)
  return (tab.kind==='terminal' ? 'Terminal' : 'Diff')+' · '+tab.name
}

export function WorkspaceTabs({strip,sessions,open,close,children}:{strip:TabStrip;sessions:Session[];open:(tab:WorkspaceTab)=>void;close:(key:string)=>void;children:ReactNode}) {
  const list=useRef<HTMLDivElement>(null)
  return <div className="workspace-tabs"><div role="tablist" ref={list} aria-label="Abas da atividade">
    {strip.tabs.map((tab,i)=>{
      const id=tabKey(tab),title=tabTitle(tab,sessions)
      return <div key={id} className="workspace-tab" data-selected={id===strip.selected}>
        <button role="tab" type="button" aria-selected={id===strip.selected} tabIndex={id===strip.selected?0:-1}
          onClick={()=>open(tab)} onKeyDown={event=>{
            const n=strip.tabs.length
            const index=event.key==='ArrowLeft'?(i+n-1)%n:event.key==='ArrowRight'?(i+1)%n:event.key==='Home'?0:event.key==='End'?n-1:-1
            if(index>=0){event.preventDefault();open(strip.tabs[index]);list.current?.querySelectorAll<HTMLElement>('[role=tab]')[index]?.focus()}
            if(event.key==='Delete'){event.preventDefault();close(id)}
          }} title={tab.kind==='file'?tab.path:tab.kind==='subagent'?'Subagente · '+title:title}>{tab.kind==='subagent' && <Icon name="tasks"/>}<span>{title}</span></button>
        <button type="button" className="icon-button tab-close" aria-label={'Fechar aba '+title} title="Fechar aba" onClick={()=>close(id)}><Icon name="close"/></button>
      </div>})}
    </div>{children}
  </div>
}

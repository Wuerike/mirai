import { useEffect,useRef,useState } from 'react'
import { command,tabKey,type Target,type TabStrip,type WorkspaceTab } from '@mirai/contracts'
import { Icon } from '../Icon'
import { FileBrowser } from '../files/FileView'
import { sessionKey,type Session } from '../navigation'
import {createTerminal} from '../worktrees/Terminals'
import type { WorkspaceProject } from '../worktrees/ProjectRow'

export function tabTitle(tab:WorkspaceTab,sessions:Session[]) {
  if(tab.kind==='file') return tab.path.split('/').at(-1)!
  if(tab.kind==='session') return sessions.find(s=>s.key===sessionKey(tab.target))?.title ?? 'Sessão'
  if(tab.kind==='subagent') return tab.name || 'Subagente'
  return (tab.kind==='terminal' ? 'Terminal' : 'Diff')+' · '+tab.name
}

function Picker({target,sessions,open,dismiss}:{target:Target;sessions:Session[];open:(tab:WorkspaceTab)=>void;dismiss:()=>void}) {
  const dialog=useRef<HTMLDialogElement>(null)
  const [type,choose]=useState<'Sessão'|'Arquivo'|'Terminal'>('Sessão')
  const [projects,setProjects]=useState<WorkspaceProject[]>([])
  const [error,setError]=useState('')
  const {workspaceId,environmentId}=target
  useEffect(()=>{const el=dialog.current!;el.showModal();return ()=>el.close()},[])
  useEffect(()=>{
    let active=true
    if(workspaceId) void window.mirai!.command(command('workspace.projects',{workspaceId,environmentId})).then(r=>{
      if(active)setProjects((r.projects as WorkspaceProject[]).filter(p=>p.state==='Pronta'))
    }).catch(e=>{if(active)setError(String(e))})
    return ()=>{active=false}
  },[workspaceId,environmentId])
  function pick(tab:WorkspaceTab){open(tab);dismiss()}
  const roots:{target:Target;name:string;path:string}[]=[{target:{environmentId,...(workspaceId ? {workspaceId} : {})},name:'Atividade',path:''},...projects.map(p=>({
    target:{environmentId,workspaceId,projectId:p.projectId,worktreeId:p.worktreeId},name:p.name,path:p.path!}))]
  return <dialog ref={dialog} className="tab-picker" aria-label="Nova aba" onCancel={dismiss}>
    <div className="picker-heading"><h2>Nova aba</h2><button type="button" className="icon-button" aria-label="Fechar seletor" onClick={dismiss}><Icon name="close"/></button></div>
    <div className="picker-types">{(['Sessão','Arquivo','Terminal'] as const).filter(option=>workspaceId || option==='Sessão').map(option=>
      <button key={option} type="button" aria-pressed={type===option} onClick={()=>choose(option)}>{option}</button>)}</div>
    <div className="picker-items">{type==='Sessão' ? sessions.map(s=><button key={s.key} type="button" onClick={()=>pick({kind:'session',target:s.target})}><Icon name="chat"/>{s.title}</button>)
      : type==='Arquivo' ? roots.map(root=><FileBrowser key={root.name+root.target.worktreeId} target={root.target} label={root.name} onFile={pick} initialExpanded/>)
      : roots.map(root=><button key={root.name+root.target.worktreeId} type="button" onClick={()=>void createTerminal(root.target).then(pick).catch(err=>setError(String(err)))}><Icon name="terminal"/>{root.name}</button>)}</div>
    {error && <p role="alert">{error}</p>}
  </dialog>
}

export function WorkspaceTabs({strip,target,sessions,open,close}:{strip:TabStrip;target:Target;sessions:Session[];open:(tab:WorkspaceTab)=>void;close:(key:string)=>void}) {
  const [picker,setPicker]=useState(false)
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
          }} title={tab.kind==='file'?tab.path:tab.kind==='subagent'?'Subagente · '+title:title}>{tab.kind==='subagent' && <Icon name="tasks"/>}{title}</button>
        <button type="button" className="icon-button" aria-label={'Fechar aba '+title} onClick={()=>close(id)}><Icon name="close"/></button>
      </div>})}
    </div><button type="button" aria-label="Nova aba" title="Nova aba" className="icon-button" aria-haspopup="dialog" onClick={()=>setPicker(true)}><Icon name="add"/></button>
    {picker && <Picker target={target} sessions={sessions} open={open} dismiss={()=>setPicker(false)}/>}
  </div>
}

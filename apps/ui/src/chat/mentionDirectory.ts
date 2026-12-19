import { createContext, useEffect, useState } from 'react'
import { command, type MentionResource, type Target, type WorkspaceTab } from '@mirai/contracts'
import { t } from '../settings/text'
import { terminalTab, type TerminalRecord } from '../worktrees/Terminals'
import type { Session } from '../navigation'
import { useWorkspaceProjects } from '../worktrees/ProjectRow'

export interface MentionDestination { name:string; open?:()=>void }
export type MentionDirectory = (kind:MentionResource,id:string)=>MentionDestination|undefined
export const MentionDirectoryContext=createContext<MentionDirectory>(()=>undefined)

export function useMentionDirectory(target:Target,sessions:Session[],revision:number,connected:boolean,open:(tab:WorkspaceTab)=>void,revealProject:(id:string)=>void):MentionDirectory {
  const {projects}=useWorkspaceProjects(target,revision)
  const [terminals,setTerminals]=useState<TerminalRecord[]>([])
  const {workspaceId,environmentId}=target
  useEffect(()=>{
    let active=true,timer:ReturnType<typeof setTimeout>
    async function refresh(){
      try{
        const result=await window.mirai!.command(command('terminal.list',{workspaceId,environmentId}))
        if(active)setTerminals(result.terminals as TerminalRecord[])
      }catch{/* Keep the last known directory while disconnected. */}
      if(active)timer=setTimeout(()=>void refresh(),750)
    }
    if(connected)void refresh()
    return ()=>{active=false;clearTimeout(timer)}
  },[workspaceId,environmentId,connected])
  return (kind,id)=>{
    if(kind==='session'){
      const item=sessions.find(s=>s.target.sessionId===id&&s.target.workspaceId===workspaceId&&s.target.environmentId===environmentId)
      return item && {name:item.title,open:!item.ended?()=>open({kind:'session',target:item.target}):undefined}
    }
    if(kind==='terminal'){
      const item=terminals.find(s=>s.id===id&&s.target.workspaceId===workspaceId&&s.target.environmentId===environmentId)
      return item && {name:/^\d+$/.test(item.name)?t('terminalNumber',item.name):item.name,open:()=>open(terminalTab(item))}
    }
    const item=projects?.find(p=>p.projectId===id)
    return item && {name:item.name,open:item.state==='Pronta'?()=>revealProject(id):undefined}
  }
}

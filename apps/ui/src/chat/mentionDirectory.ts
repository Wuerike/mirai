import { createContext,useEffect,useMemo,useState,useSyncExternalStore } from 'react'
import { command, type MentionResource, type Target, type WorkspaceTab } from '@mirai/contracts'
import { t } from '../settings/text'
import { terminalTab } from '../worktrees/Terminals'
import {terminalDirectory} from '../worktrees/terminalRecovery'
import type { Session } from '../navigation'
import {checkedProjects} from '../workspaces/managedProjects'
import {detailCall} from '../projects/projectDetails'
import {classify} from '../tabs/tabRecovery'

type FailedLookup={operation:'terminal.list'|'workspace.projects';cause:string;retry:()=>void}
export interface MentionDestination { name:string; open?:()=>void; failure?:FailedLookup }
export type MentionDirectory = (kind:MentionResource,id:string,label?:string)=>MentionDestination|undefined
export const MentionDirectoryContext=createContext<MentionDirectory>(()=>undefined)
const disconnected=()=>()=>{}

export function useMentionDirectory(target:Target,sessions:Session[],revision:number,connected:boolean,open:(tab:WorkspaceTab)=>void,revealProject:(id:string)=>void):MentionDirectory {
  const {workspaceId,environmentId}=target
  const directory=useMemo(()=>terminalDirectory({workspaceId,environmentId},request=>window.mirai!.command(request)),[workspaceId,environmentId])
  const terminals=useSyncExternalStore(connected?directory.subscribe:disconnected,directory.snapshot)
  const [attempt,retry]=useState(0)
  const scope=JSON.stringify([workspaceId,environmentId,revision,connected])
  const [projects,setProjects]=useState<{scope:string;items?:ReturnType<typeof checkedProjects>;cause?:string}>()
  useEffect(()=>{
    if(!connected||!workspaceId)return
    let active=true
    void detailCall(request=>window.mirai!.command(request),command('workspace.projects',{workspaceId,environmentId},{revision,attempt}))
      .then(reply=>checkedProjects(reply.projects))
      .then(items=>{if(active)setProjects({scope,items})},error=>{if(active)setProjects({scope,cause:classify(error)})})
    return ()=>{active=false}
  },[workspaceId,environmentId,revision,connected,scope,attempt])
  return (kind,id,label)=>{
    if(kind==='session'){
      const item=sessions.find(s=>s.target.sessionId===id&&s.target.workspaceId===workspaceId&&s.target.environmentId===environmentId)
      return item && {name:item.title,open:!item.ended?()=>open({kind:'session',target:item.target}):undefined}
    }
    if(!connected)return
    if(kind==='terminal'){
      if(terminals.cause)return label?{name:label,failure:{operation:'terminal.list',cause:terminals.cause,retry:directory.refresh}}:undefined
      const item=terminals.items.find(s=>s.id===id)
      return item && {name:/^\d+$/.test(item.name)?t('terminalNumber',item.name):item.name,open:()=>open(terminalTab(item))}
    }
    if(projects?.scope!==scope)return
    if(projects.cause)return label?{name:label,failure:{operation:'workspace.projects',cause:projects.cause,retry:()=>retry(n=>n+1)}}:undefined
    const item=projects.items?.find(p=>p.projectId===id)
    return item && {name:item.name,open:item.state==='Pronta'?()=>revealProject(id):undefined}
  }
}

import { useEffect, useState } from 'react'
import { command, type Target } from '@mirai/contracts'
import type { Selection } from '../projects/Catalog'
import { errorText } from '../ui/useAction'

export interface WorkspaceProject extends Selection {
  worktreeId:string
  name:string
  state:string
  path:string|null
  localCommit:string|null
  error:string|null
}

export function useWorkspaceProjects({environmentId,workspaceId}:Target,revision:number) {
  const [projects,setProjects] = useState<WorkspaceProject[]>()
  const [error,setError] = useState('')
  useEffect(()=>{
    let active=true
    // The latest event sequence invalidates the snapshot after an asynchronous preparation changes state.
    void window.mirai!.command(command('workspace.projects',{workspaceId,environmentId},{revision})).then(r=>{
      if (active) {setProjects(r.projects as WorkspaceProject[]);setError('')}
    }).catch(err=>{if(active) setError(errorText(err))})
    return ()=>{active=false}
  },[workspaceId,environmentId,revision])
  return {projects,error}
}

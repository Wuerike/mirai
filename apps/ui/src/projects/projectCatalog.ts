import {readGuideProjects} from '../settings/guideCatalog'
import {classify,type ActionReport} from '../tabs/tabRecovery'
import type {Project} from './Catalog'

type Read=(environmentId:string,paths:readonly string[])=>Promise<Project[]>
type Registration={paths:readonly string[];complete?:(projects:Project[])=>void}
type Snapshot={projects?:Project[];issue?:ActionReport;registered:boolean;busy:boolean}

// An explicit refresh supersedes a preload. Ignore its late reply even if
// both reads target the same environment. Writes never enter the retry path.
export function createProjectCatalog(environmentId?:string,read:Read=readGuideProjects){
  let value:Snapshot={busy:false,registered:false}
  let pending:Registration|undefined
  let generation=0
  const listeners=new Set<()=>void>()
  function publish(next:Snapshot){
    value=next
    for(const listener of listeners)listener()
  }
  async function refresh(registration?:Registration,opening:boolean|'reviewRemoval'=false){
    if(!environmentId)return
    const current=++generation
    if(registration)pending=registration
    const previous=value.issue
    // Keep a rejected preload silent until the explicit read also fails.
    publish({...value,busy:true,issue:opening===true&&!value.projects&&!pending?undefined:previous})
    let projects:Project[]
    try{
      projects=await read(environmentId,pending?.paths??[])
    }catch(error){
      if(current!==generation)return
      if(opening==='reviewRemoval'){
        publish({...value,busy:false})
        throw error
      }
      const operation='catalog.list'
      const issue:ActionReport={intent:'projectCatalog',operation,cause:classify(error),outcome:'unavailable',
        attempts:[...previous?.attempts.slice(-8)??[],{operation,result:'failed'}]}
      publish({...value,issue,registered:!!pending,busy:false})
      return
    }
    if(current!==generation)return
    const complete=pending?.complete
    pending=undefined
    publish({projects,registered:false,busy:false})
    complete?.(projects)
    return projects
  }
  return {
    get:()=>value,
    subscribe:(listener:()=>void)=>{
      listeners.add(listener)
      return ()=>{listeners.delete(listener)}
    },
    refresh,
    reviewRemoval:()=>refresh(undefined,'reviewRemoval'),
    retry:()=>{if(!value.busy)void refresh()},
    detach:()=>{if(pending)pending={paths:pending.paths}},
    dispose:()=>{generation++;pending=undefined},
  }
}

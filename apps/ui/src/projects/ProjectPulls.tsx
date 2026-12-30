import {command} from '@mirai/contracts'
import {useEffect,useState} from 'react'
import {t} from '../settings/text'
import {Details} from '../tabs/TabRecoveryNotice'
import type {ActionReport} from '../tabs/tabRecovery'
import {Button,Recovery,Notice} from '../ui'
import {ago,iso} from '../ui/format'
import type {Project} from './Catalog'
import {detailCall} from './projectDetails'
import {checkedPulls,originChanged,pullsFailure,retainedPulls,type Pull} from './pullRequests'

function guidance(cause:string){
  if(originChanged(cause))return cause==='unknownProject'?'pullListRemoved':'pullListOrigin'
  switch(cause){
    case 'installTheGithubCliGhToSeePull':return 'pullListCli'
    case 'githubSignIn':return 'pullListAuth'
    case 'projectPullsDenied':case 'EACCES':return 'pullListDenied'
    case 'invalidResponse':return 'pullListInvalid'
    default:return 'pullListFailure'
  }
}

export function ProjectPullsIssue({issue,retry,busy=false,stale=false}:{
  issue:ActionReport;retry:()=>void;busy?:boolean;stale?:boolean
}){
  const [details,show]=useState(false)
  return <Recovery><div className="project-pulls-issue" data-cause={issue.cause} data-stale={stale}>
    <Notice tone="warn" actions={<>
      <Button size="sm" aria-busy={busy} aria-disabled={busy} onClick={()=>{if(!busy)retry()}}>{t(busy?'loading':'tryAgain')}</Button>
      <Button variant="ghost" size="sm" onClick={()=>show(true)}>{t('tabDetails')}</Button>
    </>}>
      <p role="status" aria-atomic="true">{t(guidance(issue.cause))}{stale&&' '+t('pullListStale')}</p>
    </Notice>
    {details&&<Details issue={issue} close={()=>show(false)}/>}
  </div></Recovery>
}

export function ProjectPulls({project,origin,invalidate,reload}:{
  project:Project;origin:string;invalidate:(origin?:string)=>void;reload:()=>void
}){
  const {environmentId,id:projectId,path}=project
  const [revision,update]=useState(0)
  const [state,setState]=useState<{list?:Pull[];issue?:ActionReport;busy:boolean}>({busy:true})
  const {list,issue,busy}=state
  useEffect(()=>{
    let active=true
    const request=command('project.pulls',{environmentId},{projectId,path,expectedOrigin:origin})
    if(revision)setState(previous=>({...previous,busy:true}))
    void detailCall(job=>window.mirai!.command(job),request).then(data=>checkedPulls(data.pulls,origin)).then(rows=>{
      if(!active)return
      invalidate(undefined)
      setState({list:rows,busy:false})
    },error=>{
      if(!active)return
      const failure=pullsFailure(error)
      if(originChanged(failure.cause))invalidate(origin)
      setState(previous=>({issue:pullsFailure(error,previous.issue),list:retainedPulls(previous.list,failure.cause),busy:false}))
    })
    return ()=>{active=false}
  },[environmentId,projectId,path,origin,revision,invalidate])
  const invalid=!!issue&&originChanged(issue.cause)
  function retry(){
    if(busy)return
    if(invalid)reload()
    else update(value=>value+1)
  }
  return <section className="project-pulls-section">
    <div className="section-heading"><h2>{t('recentPullRequests')}</h2>
      {!invalid&&<a href={origin+'/pulls'} target="_blank" rel="noreferrer">{t('viewOnGithub')}</a>}
    </div>
    {issue?<ProjectPullsIssue issue={issue} retry={retry} busy={busy} stale={!!list?.length}/>:
      <div className="project-pulls-refresh"><Button size="sm" loading={busy} onClick={retry}>{t('refresh')}</Button></div>}
    {!list&&!issue&&busy&&<p role="status">{t('loading')}</p>}
    {list&&!list.length&&!busy&&<p role="status" className="project-pulls-empty">{t('noOpenPullRequests')}</p>}
    {!!list?.length&&<ol className="project-pulls">
      {list.map(p=><li key={p.number}><a href={p.url} target="_blank" rel="noreferrer">
        <code>#{p.number}</code>
        <span>{p.title}{p.draft&&<> <small className="draft">{t('draft')}</small></>}</span>
        <small>{p.branch}{p.author&&<>{t('pullRequestAuthorPrefix')} {p.author}</>}{t('pullRequestUpdatedPrefix')} <time dateTime={iso(p.updatedAt)}>{ago(p.updatedAt)}</time></small>
      </a></li>)}
    </ol>}
  </section>
}

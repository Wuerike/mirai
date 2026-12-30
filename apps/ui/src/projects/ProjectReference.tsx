import {useEffect,useEffectEvent,useRef,useState} from 'react'
import {t} from '../settings/text'
import {Details} from '../tabs/TabRecoveryNotice'
import type {ActionReport} from '../tabs/tabRecovery'
import {Notice,Recovery,Button} from '../ui'
import {BranchPicker} from './BranchPicker'
import type {Project} from './Catalog'
import {readProjectBranches} from './projectBranches'

function guidance(cause:string){
  switch(cause){
    case 'projectBranchUnavailable':case 'selectAnAvailableBranchInTheClone':return 'selectedBranchGone'
    case 'noBranchesAvailable':return 'guideFolderEmpty'
    case 'unknownProject':case 'invalidProject':return 'selectedProjectGone'
    case 'enterTheAbsoluteClonePath':case 'enterTheGitCloneRoot':case 'notAGitRepository':return 'selectedProjectRoot'
    case 'EACCES':return 'selectedProjectDenied'
    case 'ENOENT':case 'ENOTDIR':return 'guideFolderMissing'
    default:return 'selectedBranchRead'
  }
}

export function ProjectBranchIssue({issue,retry,busy=false}:{issue:ActionReport;retry:()=>void;busy?:boolean}){
  const [details,show]=useState(false)
  return <div className="project-branch-issue" data-cause={issue.cause}>
    <Notice tone="warn" actions={<>
      <Button size="sm" aria-disabled={busy} aria-busy={busy} onClick={()=>{if(!busy)retry()}}>{t(busy?'loading':'tryAgain')}</Button>
      <Button variant="ghost" size="sm" onClick={()=>show(true)}>{t('tabDetails')}</Button>
    </>}>
      <p role="alert">{t(guidance(issue.cause))}</p>
    </Notice>
    {details&&<Details issue={issue} close={()=>show(false)}/>}
  </div>
}

export function ProjectReference({project,reference,change,rejection}:{
  project:Project; reference:string; change:(projectId:string,value:string)=>void;rejection?:ActionReport
}){
  const {id,name,reference:preferred}=project
  const wanted=useRef(reference||preferred)
  const [branches,setBranches]=useState<string[]>([])
  const [issue,setIssue]=useState<ActionReport>()
  const [busy,setBusy]=useState(true)
  const [revision,retry]=useState(0)
  const start=useEffectEvent((source:Project,attempt:number,refused?:ActionReport)=>{
    if(reference)wanted.current=reference
    return readProjectBranches(request=>window.mirai!.command(request),source,wanted.current,attempt&&issue?issue:refused)
  })
  useEffect(()=>{
    let active=true
    setBusy(true)
    const request=start(project,revision,rejection)
    change(id,'')
    void request.then(result=>{
      if(!active)return
      setBusy(false)
      setIssue(result.issue)
      setBranches(result.branches)
      change(id,result.reference)
    })
    return ()=>{active=false}
  },[project,id,change,rejection,revision])
  return <>
    {busy&&!issue&&<p className="field-hint" role="status">{t('loading')}</p>}
    {!!branches.length&&<BranchPicker name={name} branches={branches} reference={reference} disabled={busy}
      change={value=>{wanted.current=value;change(id,value);setIssue(undefined)}}/>}
    {issue&&<Recovery source={name}><ProjectBranchIssue busy={busy} issue={issue} retry={()=>retry(value=>value+1)}/></Recovery>}
  </>
}

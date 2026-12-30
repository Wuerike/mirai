import {Button,Notice,Recovery} from '../ui'
import {t} from '../settings/text'
import {useEffect,useLayoutEffect,useRef,useState,type Ref} from 'react'
import type {Target} from '@mirai/contracts'
import {Details} from '../tabs/TabRecoveryNotice'
import type {ActionReport} from '../tabs/tabRecovery'
import {accessChecks,probeFailure,type ProbeResult} from './accessProbe'

type Scope='root'|'workspace'|'worktree'
const check=accessChecks(request=>window.mirai!.command(request))
function guidance(cause:string){
  switch(cause){
    case 'createProbeFailed':return 'probeCreate'
    case 'writeProbeFailed':case 'ENOSPC':return 'probeWrite'
    case 'rereadProbeFailed':return 'probeRead'
    case 'contentsDifferFromTheWrittenData':return 'probeMismatch'
    case 'removeProbeFailed':return 'probeRemove'
    case 'folderIdentityUnavailable':case 'folderOriginUnavailable':case 'theOriginalFolderWasReplaced':
    case 'theActivityFolderIdentityChanged':case 'theActivityPathChanged':case 'independentRepository':
    case 'independentVolume':case 'dedicatedActivityFolder':case 'enterAnAbsolutePathInTheActivityEnvironment':return 'probeIdentity'
    case 'activityFolderUnavailable':case 'activityUnavailable':case 'checkoutUnavailable':case 'checkoutUnavailableInThisActivity':
    case 'unknownActivity':case 'unknownProject':case 'ENOENT':case 'ENOTDIR':case 'EACCES':case 'failedForFixFolderAccessOrChooseAnother':return 'probeFolder'
    default:return 'probeUnknown'
  }
}

export function DirectoryAccessIssue({scope,cause,retry,button,busy=false,issue=probeFailure(cause)}:{
  scope:Scope;cause:string;retry:()=>void;button?:Ref<HTMLButtonElement>;busy?:boolean;issue?:ActionReport
}){
  const [details,show]=useState(false)
  const message=guidance(cause)
  return <div className="directory-access-issue" data-scope={scope} data-cause={cause}>
    <Notice tone="warn" title={t(scope==='root'?'probeRoot':scope==='workspace'?'probeWorkspace':'probeWorktree')} actions={<>
      <Button ref={button} size="sm" aria-disabled={busy} aria-busy={busy} onClick={()=>{if(!busy)retry()}}>
        {t(busy?'checkingFolderAccess':'recheckAccess')}
      </Button>
      <Button variant="ghost" size="sm" onClick={()=>show(true)}>{t('tabDetails')}</Button>
    </>}>
      <p role="status" aria-atomic="true">{t(message)}{scope==='root'&&['probeCreate','probeIdentity','probeFolder'].includes(message)&&t('changeWorkspaceRootHint')}</p>
    </Notice>
    {details&&<Details issue={issue} close={()=>show(false)}/>}
  </div>
}

export function DirectoryAccess({environmentId,workspaceId,projectId,worktreeId}:Target){
  const target={environmentId,...workspaceId&&{workspaceId},...projectId&&{projectId},...worktreeId&&{worktreeId}}
  return <FolderCheck key={JSON.stringify(target)} target={target}/>
}

function FolderCheck({target}:{target:Target}){
  const [result,setResult]=useState<ProbeResult>()
  const [busy,setBusy]=useState(true)
  const [attempt,setAttempt]=useState<{target:Target;previous?:ActionReport}>({target})
  const retryButton=useRef<HTMLButtonElement>(null)
  const anchor=useRef<HTMLDivElement>(null)
  const restore=useRef(false)
  const [cleanup,setCleanup]=useState(false)
  const scope=target.worktreeId?'worktree':target.workspaceId?'workspace':'root'
  const issue=result&&'issue' in result?result.issue:undefined
  const path=result&&'path' in result?result.path:undefined
  useEffect(()=>{
    let active=true
    void check(attempt.target,attempt.previous).then(next=>{
      if(!active)return
      if('issue' in next&&next.issue.cause==='removeProbeFailed')setCleanup(true)
      restore.current=!!attempt.previous&&document.activeElement===retryButton.current
      setResult(next)
      setBusy(false)
    })
    return ()=>{active=false}
  },[attempt])
  useLayoutEffect(()=>{
    if(path&&restore.current)anchor.current?.querySelector<HTMLParagraphElement>('p')?.focus()
  },[path])
  return <div ref={anchor} className="directory-access" data-scope={scope} data-state={busy?'checking':issue?'error':'verified'}>
    <p className="field-hint" role="status" tabIndex={-1}>
      {issue&&!busy?t('folderAccessPending'):!path?t('checkingFolderAccess'):target.worktreeId?t('writeChecked'):t('folderWriteAccessVerified',path)}
      {path&&cleanup&&<> {t('probePrevious')}</>}
    </p>
    {issue&&<Recovery><DirectoryAccessIssue button={retryButton} scope={scope} cause={issue.cause} issue={issue} busy={busy}
      retry={()=>{setBusy(true);setAttempt({target,previous:issue})}}/></Recovery>}
  </div>
}

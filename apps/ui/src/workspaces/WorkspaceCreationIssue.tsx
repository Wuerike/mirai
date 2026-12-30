import {useState} from 'react'
import {t} from '../settings/text'
import {Details} from '../tabs/TabRecoveryNotice'
import type {ActionReport} from '../tabs/tabRecovery'
import {Button,Notice,Recovery} from '../ui'
import type {CreationFailure} from './creationRecovery'

type State=CreationFailure['state']|'preview'
function guidance(state:State,cause:string){
  switch(state){
    case 'pending':return 'creationPending'
    case 'running':return 'creationRunning'
    case 'closed':return 'creationClosed'
    case 'unknown':return 'creationUnknown'
  }
  switch(cause){
    case 'invalidName':case 'invalidTitle':return 'creationTitle'
    case 'ENOSPC':return 'creationSpace'
    case 'anotherFileOccupiesTheWorktreePath':case 'worktreeDirectoryPointsOutsideTheActivity':
    case 'theActivityFolderIdentityChanged':case 'theActivityPathChanged':case 'couldNotVerifyTheActivityMounts':
    case 'dedicatedActivityFolder':case 'independentRepository':case 'independentVolume':
    case 'enterAnAbsolutePathInTheActivityEnvironment':return 'creationRoot'
    case 'activityFolderUnavailable':case 'failedForFixFolderAccessOrChooseAnother':
    case 'ENOENT':case 'ENOTDIR':case 'EACCES':return 'creationAccess'
    case 'invalidWorktreeSelection':case 'invalidWorktreeIdentity':case 'invalidWorktrees':
    case 'commitDiffersFromTheAvailableChoice':case 'theReservedBranchPointsToADifferentCommit':
    case 'theActivityProjectsChangedRefreshTheList':return 'creationSelection'
    default:return state==='preview'?'creationPreview':'creationMissing'
  }
}

export function WorkspaceCreationIssue({actionRef,state,cause,recover,busy=false}:{actionRef?:React.Ref<HTMLButtonElement>;
  state:State;cause:string;recover:()=>void;busy?:boolean
}){
  const [details,show]=useState(false)
  const operation=state==='preview'?'workspace.preview':'workspace.create'
  const issue:ActionReport={intent:'workspaceCreation',operation,cause,
    outcome:state==='unknown'||state==='running'?'unknown':state==='missing'?'unchanged':state==='preview'?'unavailable':'changed',
    attempts:[{operation,result:'failed'}]}
  if(state!=='preview')issue.attempts.push({operation:'workspace.created',result:state==='unknown'?'failed':'ok'})
  return <Recovery><div className="workspace-creation-issue" data-operation={operation} data-outcome={state}>
    <Notice tone="warn" label={t(state==='preview'?'creationPath':'createActivity')} actions={<>
      <Button ref={actionRef} size="sm" aria-disabled={busy} aria-busy={busy} onClick={()=>{if(!busy)recover()}}>
        {t(busy?'loading':state==='preview'?'tryAgain':state==='pending'?'creationResume':state==='unknown'||state==='running'?'creationCheck':'creationReview')}
      </Button>
      <Button variant="ghost" size="sm" onClick={()=>show(true)}>{t('tabDetails')}</Button>
    </>}>
      <p role="status" aria-atomic="true">{t(guidance(state,cause))}</p>
    </Notice>
    {details&&<Details issue={issue} close={()=>show(false)}/>}
  </div></Recovery>
}

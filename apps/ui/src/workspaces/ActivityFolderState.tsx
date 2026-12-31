import {appError} from '@mirai/contracts'
import {useEffect,useLayoutEffect,useRef,useState,useSyncExternalStore} from 'react'
import {ArchiveRisks} from '../lifecycle/ArchivePanel'
import {ArchiveRecovery} from '../lifecycle/ArchiveRecovery'
import {folderArchiveFor} from '../lifecycle/archiveRecoveryState'
import type {Activity} from './WorkspaceForm'
import {stripKey} from '../tabs/useTabStrips'
import {serviceHint} from '../serviceRecovery'
import {t} from '../settings/text'
import type {ActionReport} from '../tabs/tabRecovery'
import {Details} from '../tabs/TabRecoveryNotice'
import {Button,ConfirmDialog,EmptyState,LoadingStatus} from '../ui'

function guidance(issue:ActionReport){
  if(issue.intent==='service'){
    const hint=serviceHint(issue.cause)
    return ['activityEnvironmentOffline',hint==='serviceCheckHint'?'reconnectToCheckFolder':hint] as const
  }
  switch(issue.cause){
    case 'ENOENT':return ['activityFolderMissing','restoreActivityFolder'] as const
    case 'EACCES':return ['activityFolderDenied','reviewActivityPermissions'] as const
    case 'theActivityFolderIdentityChanged':return ['activityFolderChanged','reviewOriginalFolder'] as const
    default:return ['activityFolderUnknown','reviewFolderLocation'] as const
  }
}

function FolderArchive({activity}:{activity:Activity}){
  const [manager]=useState(()=>folderArchiveFor(activity.target,request=>{
    if(!window.mirai)throw appError('serviceDisconnected')
    return window.mirai.command(request)
  }))
  const {busy,issue,pending,generation,deleting}=useSyncExternalStore(manager.subscribe,manager.get,manager.get)
  const archived=!!activity.archived
  useEffect(()=>manager.enter(archived),[manager,archived])
  // Focusing the window rechecks the folder. The profile-only preview can run in parallel.
  const locked=busy||!!issue||deleting||archived!==!!generation
  return <>
    <div className="folder-archive">
      {busy&&!pending&&<LoadingStatus label={t('loading')}/>}
      <Button variant="ghost" aria-busy={busy} aria-disabled={!!locked}
        onClick={()=>{if(!locked)void (archived?manager.restore():manager.startPreserved())}}>
        {t(archived?'unarchive':'archiveActivity')}
      </Button>
    </div>
    {pending&&(!archived||busy)&&<ConfirmDialog scrollable busy={busy} title={t('archiveUnavailableActivity',[activity.title,activity.identifier].filter(Boolean).join(' · '))}
      confirm={t('archiveActivity')} onClose={manager.cancel} onConfirm={()=>void manager.confirm()}>
      <p>{t('preservedArchiveHint')}</p>
      <p>{t('archiveStopsSessions')}</p>
      {!!pending.issues.length&&<>
        <ArchiveRisks issues={pending.issues} names={pending.names}/>
        <p><Button disabled={busy} variant="link" onClick={()=>void manager.recover()}>{t('archivePreviewAgain')}</Button></p>
      </>}
    </ConfirmDialog>}
    {issue&&<ArchiveRecovery {...issue} issue={issue} recover={manager.recover} cancel={manager.cancel} busy={busy}/>}
  </>
}

// Switching from Archive to Activities can remount the entire folder check.
export function useFolderRetryFocus(activity:Activity|undefined){
  const retry=useRef<HTMLButtonElement>(null)
  const archived=useRef<string>(undefined)
  useLayoutEffect(()=>{
    const key=activity&&stripKey(activity.target)
    if(archived.current!==key)archived.current=undefined
    if(!retry.current)return
    if(activity?.archived){archived.current=key;return}
    if(archived.current&&(document.activeElement===document.body||document.activeElement?.closest('.folder-archive')))
      retry.current.focus()
    archived.current=undefined
  })
  return retry
}

export function ActivityFolderState({activity,issue,retry,busy,retryFocus}:{
  activity:Activity;issue?:ActionReport;retry:()=>void;busy?:boolean;retryFocus:ReturnType<typeof useFolderRetryFocus>
}){
  const [details,show]=useState(false)
  if(!issue)return <div className="activity-folder-check">
    <LoadingStatus label={t('checkingActivityFolder')}/>
    <span aria-hidden="true">{t('checkingActivityFolder')}</span>
  </div>
  const [title,hint]=guidance(issue)
  return <div className="activity-folder-state">
    <EmptyState title={t(title)} actions={<>
      <Button ref={retryFocus} variant="primary" aria-busy={!!busy} aria-disabled={!!busy} onClick={()=>{if(!busy)retry()}}>
        {t(issue.intent==='service'?'reconnectActivityEnvironment':'retryActivityFolder')}
      </Button>
      <Button variant="ghost" onClick={()=>show(true)}>{t('tabDetails')}</Button>
      {issue.intent!=='service'&&(activity.archived||issue.outcome==='unavailable')&&<FolderArchive activity={activity}/>}
    </>}>
      {issue.cause==='ENOENT'&&<p>{t('activityFolderMoved')}</p>}
      <div className="folder-location">
        <code dir="ltr">{activity.path}</code>
        {busy&&<LoadingStatus label={t(issue.intent==='service'?'reconnecting':'checkingActivityFolder')}/>}
      </div>
      <p role="status" aria-atomic="true">{t(hint)}</p>
    </EmptyState>
    {details&&<Details issue={issue} close={()=>show(false)}/>}
  </div>
}

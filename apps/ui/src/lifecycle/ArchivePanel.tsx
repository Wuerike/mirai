import { Textarea, Input, Button, ConfirmDialog, Recovery, Notice } from '../ui'
import { t } from '../settings/text'
import {memoryController,memoryGuard} from './memoryRecovery'
import {MemoryIssue} from './MemoryIssue'
import { SessionDefaultsContext } from '../sessions/defaults'
import { useContext,useEffect,useLayoutEffect,useRef,useState,useSyncExternalStore } from 'react'
import { maxArchiveDays,type Target } from '@mirai/contracts'
import type { Activity } from '../workspaces/WorkspaceForm'
import { moment } from '../ui/format'
import {DeletionIssue} from './DeletionIssue'
import {deletions,deletionKey} from './deletionRecovery'
import {ArchiveRecovery} from './ArchiveRecovery'
import {archiveController,type ArchiveIssue} from './archiveRecoveryState'

import {Cleanup,CleanupPolicy} from './WorktreeCleanup'
export {Cleanup} from './WorktreeCleanup'

const archives=new Map<string,{archive:ReturnType<typeof archiveController>;memory:ReturnType<typeof memoryController>}>()
function managerFor(target:Target,days:string){
  const key=JSON.stringify([target.environmentId,target.workspaceId])
  let manager=archives.get(key)
  if(!manager){
    const memory=memoryController(target,request=>window.mirai!.command(request))
    const archive=archiveController(target,days,request=>request.action.startsWith('memory.')?memory.archive(request):window.mirai!.command(request))
    manager={archive,memory}
    archives.set(key,manager)
  }
  return manager
}
function ArchiveRisks({issues,names,labels}:{issues:ArchiveIssue[];names:Record<string,string>;labels:Record<string,string>}){
  const priority=['branch','change','draft','unchecked','inspection','terminal','file']
  const totals=priority.map(kind=>({kind,count:issues.filter(issue=>issue.kind===kind).length})).filter(item=>item.count)
  const groups=new Map<string,ArchiveIssue[]>()
  for(const issue of [...issues].sort((a,b)=>priority.indexOf(a.kind)-priority.indexOf(b.kind))){
    const id=issue.kind==='terminal'?'terminals':issue.project??''
    const group=groups.get(id)??[]
    group.push(issue)
    groups.set(id,group)
  }
  return <>
    <p>{totals.map(({kind,count})=>labels[kind]+' ('+count+')').join(' · ')}</p>
    <div className="archive-risks">
      {[...groups].map(([id,items],index)=><details key={id} open={index===0}>
        <summary>{id==='terminals'?t('openTerminals'):names[id]||id||t('drafts')} ({items.length})</summary>
        <ul className="item-list">{items.map(issue=><li key={JSON.stringify(issue)}><span className="item-head">
          <strong>{issue.name}</strong><span className="tag warn">{labels[issue.kind]??issue.kind}</span>
        </span></li>)}</ul>
      </details>)}
    </div>
  </>
}
export function ActivityArchive({activity,revision}:{activity:Activity;revision:number}) {
  const {target}=activity
  const {workspaceId,environmentId}=target
  const defaults=useContext(SessionDefaultsContext)
  const [{archive:manager,memory:review}]=useState(()=>managerFor(target,String(defaults.archiveDays)))
  const {retention,pending,issue,busy:checking,generation,invalid,deleting:started,deletionFailed}=useSyncExternalStore(manager.subscribe,manager.get,manager.get)
  const key=deletionKey(target)
  const removal=useSyncExternalStore(deletions.subscribe,deletions.get,deletions.get).get(key)
  const panel=useRef<HTMLDivElement>(null)
  const retentionField=useRef<HTMLInputElement>(null)
  useEffect(()=>manager.enter(!!activity.archived),[manager,activity.archived])
  useLayoutEffect(()=>{
    if(issue||pending||removal?.issue||deletionFailed){
      const section=panel.current?.closest('details')
      if(section)section.open=true
    }
    if(invalid)retentionField.current?.focus()
  },[issue,pending,invalid,removal?.issue,deletionFailed])
  useEffect(()=>{
    if(activity.archived&&started&&generation)deletions.track(target,activity.title,generation)
  },[activity.archived,activity.title,started,generation,target])
  const {memory,text,busy:reading,issue:memoryIssue,dirty,sending}=useSyncExternalStore(review.subscribe,review.get,review.get)
  const editor=useRef<HTMLTextAreaElement>(null)
  useEffect(()=>{void review.refresh(revision)},[revision,review])
  const busy=!!removal||started||checking||!!issue||!!activity.archived&&!generation
  const [deleting,setDeleting]=useState<string>()
  const focusDeletion=useRef(false)
  useLayoutEffect(()=>{
    if(focusDeletion.current&&removal?.issue&&!removal.busy){
      panel.current?.querySelector<HTMLButtonElement>('.deletion-issue button')?.focus()
      focusDeletion.current=false
    }
    if(focusDeletion.current&&!removal&&!busy){
      panel.current?.querySelector<HTMLButtonElement>('[data-restore]')?.focus()
      focusDeletion.current=false
    }
  },[removal,busy])
  function recoverDeletion(){
    if(removal?.busy)return
    if(removal?.issue?.outcome!=='unknown'){
      focusDeletion.current=true
      manager.enter(true)
    }
    void deletions.recover(key)
  }
  function confirmDelete(){
    if(busy||!activity.archived||!deleting||deleting!==generation)return
    focusDeletion.current=true
    setDeleting(undefined)
    void deletions.remove(target,activity.title,deleting)
  }
  async function decide(action:'memory.generate'|'memory.approve'|'memory.dismiss'|'workspace.archive') {
    if(busy||reading||memoryIssue||!memory)return
    if(!activity.archived){
      await manager.start(action,action==='memory.approve'?text:undefined,action==='workspace.archive'?undefined:memoryGuard(memory))
    }else if(generation&&action!=='workspace.archive')await review.submit(action,generation)
  }
  const state=sending==='memory.generate'?'generating':memory?.state
  const locked=busy||reading||!!memoryIssue||!activity.archived&&!!generation
  const focusReview=useRef(false)
  useLayoutEffect(()=>{
    if(!memoryIssue&&focusReview.current){
      focusReview.current=false
      editor.current?.focus()
    }
  },[memoryIssue])
  function recoverMemory(){
    focusReview.current=memoryIssue?.outcome==='unchanged'
    void review.recover()
  }
  const issueLabels:Record<string,string>={unchecked:t('fileOutsideGitVerification'),file:t('openFile'),draft:t('draft'),change:t('localChange'),
    branch:t('branchWithUnmergedCommits'),terminal:t('willBeClosed'),inspection:t('verificationUnavailable')}
  return <div className="stack archive-panel" ref={panel}>
    {!activity.archived && <label className="narrow-field">{t('deletionDelayDaysLabel')}<Input ref={retentionField} wrapped type="number" inputMode="numeric" min={1} max={maxArchiveDays()} step={1}
      required disabled={!!pending||checking||!!issue} aria-invalid={invalid} aria-describedby={invalid?'archive-retention-error':undefined}
      value={retention} onChange={event=>manager.retention(event.target.value)}/></label>}
    {invalid&&<Recovery><Notice tone="error"><p id="archive-retention-error" className="archive-retention-issue" role="alert">{t('archiveValidDays',maxArchiveDays())}</p></Notice></Recovery>}
    {issue&&<ArchiveRecovery {...issue} issue={issue} recover={manager.recover} cancel={manager.cancel} busy={checking}/>}
    {pending&&!activity.archived&&<section className="notice warn archive-confirm" aria-label={t('pendingArchiveItems')}><h3 className="notice-title">{t('confirmArchive')}</h3>
      {pending.issues.length?<ArchiveRisks issues={pending.issues} names={pending.names} labels={issueLabels}/>:<p>{t('archiveNoRisks')}</p>}
      {pending.issues.some(item=>item.kind==='inspection')&&<p role="status">{t('archiveInspectionWarning')}</p>}
      <div className="actions"><Button variant="primary" disabled={busy} onClick={()=>void manager.confirm()}>{t('confirmArchive')}</Button>
        <Button data-refresh-preview disabled={busy} onClick={()=>void manager.recover()}>{t('archivePreviewAgain')}</Button>
        <Button variant="ghost" disabled={busy} onClick={manager.cancel}>{t('cancel')}</Button></div></section>}
    {activity.identifier&&<p>{activity.title} · {activity.identifier}</p>}
    {activity.archived && <section className="stack" aria-label={t('archivedActivityActions')}>
      {activity.expiresAt && <p>{t('scheduledForDeletionOn')} <time dateTime={new Date(activity.expiresAt).toISOString()}>{moment(activity.expiresAt)}</time>.</p>}
      <div className="actions">
        <Button data-restore variant="primary" disabled={busy || !generation} onClick={()=>void manager.restore()}>{t('unarchive')}</Button>
        <Button data-delete variant="danger" disabled={busy || !generation} onClick={()=>setDeleting(generation)}>{t('deleteNow')}</Button>
      </div>
      {removal?.issue&&<DeletionIssue {...removal.issue} issue={removal.issue} recover={recoverDeletion} busy={removal.busy}/>}
      {!removal&&!started&&deletionFailed&&generation&&<DeletionIssue cause="deletionScheduleFailed" outcome="unchanged" recover={()=>manager.enter(true)} busy={checking}/>}
      {removal?.busy&&!removal.issue&&<p role="status">{t('deletionWaiting')}</p>}
      {removal?.deleted&&<p role="status">{t('deletionComplete')}</p>}
    </section>}
    {deleting && deleting===generation && activity.archived && !started && <ConfirmDialog title={t('confirmDeleteNamedActivity', [activity.title,activity.identifier].filter(Boolean).join(' · '))} confirm={t('deleteActivity')} tone="danger" busy={busy}
      onClose={()=>setDeleting(undefined)} onConfirm={confirmDelete}>
      <code>{activity.path}</code>
      <p>{t('immediateDeletionWarning')}</p>
    </ConfirmDialog>}
    {!pending&&<section className="stack activity-memory" data-state={state} aria-label={t('activityMemory')}>
      {!state&&reading&&<p role="status">{t('loading')}</p>}
      {state==='none'&&!activity.archived&&<p>{t('archivedContentAvailability')}</p>}
      {memoryIssue&&<MemoryIssue {...memoryIssue} issue={memoryIssue} busy={reading} recover={recoverMemory} dirty={dirty}/>}
      {state==='failed'&&!memoryIssue&&<MemoryIssue operation="memory.generate" outcome="unavailable"
        cause={memory?.cause??'unknown'} busy={reading} recover={recoverMemory}/>}
      {memoryIssue?.outcome==='changed'&&dirty&&<label>{t('memoryLocalEdit')}
        <Textarea wrapped rows={5} value={text} readOnly/>
      </label>}
      {(state==='none'||state==='failed')&&<>
        <p className="field-hint">{t('activityMemoryScope')}</p>
        <div className="actions">
          <Button data-generate variant="primary" disabled={locked} onClick={()=>void decide('memory.generate')}>{t('authorizeAndGenerateMemory')}</Button>
          <Button data-dismiss disabled={locked} onClick={()=>void decide('memory.dismiss')}>{t(activity.archived?'keepNoMemory':'archiveWithoutMemory')}</Button>
        </div>
      </>}
      {(state==='failed'||state==='generating')&&memory?.draft&&<details><summary>{t('memoryPriorDraft')}</summary><p className="pre-line">{memory.draft}</p></details>}
      {state==='generating'&&<p role="status">{t('generatingDraft')}</p>}
      {state==='review'&&<>
        {memoryIssue?.outcome==='changed'?<p className="pre-line">{memory?.draft}</p>:
          <label>{t('memoryDraft')}<Textarea wrapped ref={editor} rows={8} value={text} readOnly={!!memoryIssue||!!sending||busy||!activity.archived&&!!generation} onChange={e=>review.edit(e.target.value)}/></label>}
        <div className="actions">
          <Button data-approve variant="primary" disabled={locked||!text.trim()} onClick={()=>void decide('memory.approve')}>{t('approveMemory')}</Button>
          <Button data-dismiss variant="ghost" disabled={locked} onClick={()=>void decide('memory.dismiss')}>{t('discardDraft')}</Button>
        </div>
      </>}
      {state==='approved'&&<><h3>{t('approvedMemory')}</h3><p className="pre-line" data-approved>{memory?.approved}</p></>}
      {state==='dismissed'&&activity.archived&&<p data-dismissed>{t('archivedWithoutMemory')}</p>}
      {!activity.archived&&(state==='approved'||state==='dismissed')&&<div className="actions">
        <Button data-archive variant="primary" disabled={locked} onClick={()=>void decide('workspace.archive')}>{t('archiveActivity')}</Button></div>}
    </section>}
    {activity.archived && generation && !busy && <Cleanup target={{workspaceId,environmentId}}/>}
    <CleanupPolicy environmentId={environmentId}/>
  </div>
}

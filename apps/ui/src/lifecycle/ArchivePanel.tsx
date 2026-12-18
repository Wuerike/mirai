import { t } from '../settings/text'
import { locale } from '../settings/locale'
import { appError,formatMessage,type Message } from "@mirai/contracts"
import { SessionDefaultsContext } from '../sessions/defaults'
import { useContext,useCallback,useEffect,useRef,useState } from 'react'
import { command,type Target } from '@mirai/contracts'
import type { Activity } from '../workspaces/WorkspaceForm'
import { ConfirmDialog } from '../ui/Dialog'
import { moment } from '../ui/format'
import { errorText } from '../ui/useAction'

type Item={id:string;projectId:string;name:string;path:string|null;reason:string|null;lastAutomaticReason:string|null}
// These fields are generated exclusively by the service's cleanup inspection.
const cleanupReasons = [
  ['Memória aguardando revisão ou dispensa', 'memoryAwaitingReviewOrDismissal'],
  ['Preparação em andamento', 'preparationInProgress'],
  ['Tarefa em uso: ', 'taskInUsePrefix'],
  ['Sessão em uso: ', 'sessionInUsePrefix'],
  ['Terminal em uso', 'terminalInUse'],
  ['Arquivo em uso: ', 'fileInUsePrefix'],
  ['Não foi possível identificar o checkout', 'couldNotIdentifyTheCheckout'],
  ['O caminho não pertence à atividade', 'thePathDoesNotBelongToTheActivity'],
  ['A identidade ou a branch da worktree mudou', 'theWorktreeIdentityOrBranchChanged'],
  ['Worktree bloqueada pelo Git', 'worktreeLockedByGit'],
  ['Arquivo fora da verificação do Git: ', 'fileOutsideGitVerificationPrefix'],
  ['Trabalho local: ', 'localChangesPrefix'],
  ['Não foi possível inspecionar o checkout', 'couldNotInspectTheCheckout'],
  ['Falha ao remover pelo Git: ', 'gitRemovalFailedPrefix'],
] as const
function cleanupReason(value:string) {
  const match = cleanupReasons.find(([prefix]) => prefix.endsWith(': ') ? value.startsWith(prefix) : value === prefix)
  return match ? t(match[1]) + value.slice(match[0].length) : value
}
export function Cleanup({target}:{target:Target}) {
  const [items,setItems]=useState<Item[]>()
  const [busy,setBusy]=useState(false),[error,setError]=useState(''),[feedback,setFeedback]=useState('')
  const individual=!!target.worktreeId
  async function preview() {
    const result=await window.mirai!.command(command('cleanup.preview',target))
    setItems(result.items as Item[])
  }
  async function act(confirm:boolean) {
    setBusy(true);setError('');setFeedback('')
    try {
      if(confirm && items) {
        const ids=items.filter(row=>!row.reason).map(row=>row.id)
        const result=await window.mirai!.command(command(individual?'worktree.remove':'cleanup.confirm',target,{confirmed:true,worktreeIds:ids}))
        const outcomes=result.items as {id:string;state:string;reason:string|null}[]
        const kept=outcomes.filter(r=>r.reason).map(r=>items.find(i=>i.id===r.id)?.name+' · '+cleanupReason(r.reason!))
        setFeedback([t('removedWorktreesPrefix')+outcomes.filter(r=>r.state==='done').length,...kept].join('\n'))
        setItems(undefined)
      } else await preview()
    } catch(err) {setError(errorText(err))} finally {setBusy(false)}
  }
  return <section className="stack" aria-label={t('worktreeCleanup')}>
    <div className="actions"><button type="button" disabled={busy} onClick={()=>void act(false)}>{individual?t('checkRemoval'):t('previewCleanup')}</button></div>
    {items && <>
      <h3>{t('removalPreview')}</h3>
      {items.length ? <ul className="item-list">{items.map(row=><li key={row.id}>
        <span className="item-head"><strong>{row.name}</strong><span className={row.reason ? 'tag warn' : 'tag'}>{row.reason ? t('kept') : t('willBeRemoved')}</span></span>
        {!individual&&<details><summary>{t('filePath')}</summary><code className="path">{row.path ?? t('noCheckoutOnDisk')}</code></details>}
        {row.reason?.startsWith('Trabalho local: ')?<>
          <strong>{t('keptLocalWork')}</strong><details><summary>{t('technicalInfo')}</summary>{cleanupReason(row.reason)}</details>
        </>:row.reason&&<span className="field-hint">{cleanupReason(row.reason)}</span>}
        {row.lastAutomaticReason && row.lastAutomaticReason!==row.reason && <span className="field-hint">{t('lastAutomaticCleanup')} {cleanupReason(row.lastAutomaticReason)}</span>}
      </li>)}</ul> : <p>{t('noWorktreesToCleanUp')}</p>}
      {items.some(row=>!row.reason) && <div className="actions"><button type="button" className="danger" disabled={busy} onClick={()=>void act(true)}>
        {individual?t('confirmRemoval'):t('confirmCleanup')}</button></div>}
    </>}
    {feedback && <p className="pre-line" role="status">{feedback}</p>}
    {error && <p role="alert">{error}</p>}
  </section>
}

type Memory={state:string;draft:string|null;approved:string|null;error:string|null;issue?:Message}
type ArchiveIssue={kind:string;name:string;project?:string}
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
  const [retention,setRetention]=useState(String(defaults.archiveDays))
  const [pending,setPending]=useState<{action:string;token:string;issues:ArchiveIssue[];names:Record<string,string>}>()
  const [generation,setGeneration]=useState('')
  useEffect(()=>{
    if(!activity.archived){setGeneration('');return}
    let mounted=true
    void window.mirai!.command(command('archive.state',{environmentId,workspaceId})).then(result=>{if(mounted)setGeneration(String(result.generation ?? ''))})
      .catch(err=>{if(mounted)setError(errorText(err))})
    return ()=>{mounted=false}
  },[environmentId,workspaceId,activity.archived])
  const [memory,setMemory]=useState<Memory>()
  const [text,setText]=useState(''),[days,setDays]=useState(''),[enabled,setEnabled]=useState(false)
  const [busy,setBusy]=useState(false),[error,setError]=useState(''),[policySaved,setPolicySaved]=useState(false)
  const [deleting,setDeleting]=useState(false)
  const lastDraft=useRef<string|null>(null)
  const showMemory=useCallback((value:Memory)=>{
    setMemory(value)
    if(value.draft!==lastDraft.current) {
      lastDraft.current=value.draft
      setText(value.draft ?? '')
    }
  },[])
  useEffect(()=>{
    let active=true
    void window.mirai!.command(command('memory.read',{environmentId,workspaceId},{revision})).then(data=>{
      if(active) showMemory(data as Memory)
    }).catch(err=>{if(active)setError(errorText(err))})
    return ()=>{active=false}
  },[environmentId,workspaceId,revision,showMemory])
  useEffect(()=>{
    let active=true
    void window.mirai!.command(command('cleanup.policy',{environmentId})).then(data=>{
      if(active){setEnabled(data.days!==null);setDays(String(data.days ?? ''))}
    }).catch(err=>{if(active)setError(errorText(err))})
    return ()=>{active=false}
  },[environmentId])
  async function decide(action:string,token?:string) {
    setBusy(true);setError('')
    setDeleting(false)
    try {
      let payload:Record<string,unknown>={}
      if(!activity.archived){
        if(!Number.isSafeInteger(Number(retention)) || Number(retention)<1)throw appError('enterAPositiveWholeNumberOfDays')
        if(!token){
          const preview=await window.mirai!.command(command('archive.preview',target))
          const issues=preview.issues as ArchiveIssue[]
          token=String(preview.token)
          if(issues.length){setPending({action,token,issues,names:(preview.projectNames??{}) as Record<string,string>});return}
        }
        payload={token,days:Number(retention)}
      }
      setPending(undefined)
      if(action==='memory.generate')payload.authorized=true
      if(action==='memory.approve')payload.text=text
      if(action==='workspace.restore' || action==='workspace.delete')payload.generation=generation
      await window.mirai!.command(command(action,target,payload))
      if(action==='workspace.delete')return
      const result=await window.mirai!.command(command('memory.read',target))
      showMemory(result as Memory)
    } catch(err) {setError(errorText(err))} finally {setBusy(false)}
  }
  async function policy(event:React.FormEvent) {
    event.preventDefault();setBusy(true);setError('');setPolicySaved(false)
    try {await window.mirai!.command(command('cleanup.setPolicy',{environmentId},{days:enabled?Number(days):null}));setPolicySaved(true)}
    catch(err){setError(errorText(err))}finally{setBusy(false)}
  }
  const state=memory?.state
  const memoryError=memory?.issue?formatMessage(memory.issue,locale()):memory?.error
  const loginRequired=!!memoryError&&/login|sign in|not logged|autentica|entre no|unauthorized|401/i.test(memoryError)
  const issueLabels:Record<string,string>={unchecked:t('fileOutsideGitVerification'),file:t('openFile'),draft:t('draft'),change:t('localChange'),
    branch:t('branchWithUnmergedCommits'),terminal:t('willBeClosed'),inspection:t('verificationUnavailable')}
  return <div className="stack archive-panel">
    {!activity.archived && <label className="narrow-field">{t('deletionDelayDaysLabel')}<input type="number" inputMode="numeric" min={1} step={1} required disabled={!!pending}
      value={retention} onChange={event=>setRetention(event.target.value)}/></label>}
    {pending && <section className="notice warn" aria-label={t('pendingArchiveItems')}><h3 className="notice-title">{t('confirmArchive')}</h3>
      <ArchiveRisks issues={pending.issues} names={pending.names} labels={issueLabels}/>
      <div className="actions"><button type="button" className="primary" disabled={busy} onClick={()=>void decide(pending.action,pending.token)}>{t('confirmArchive')}</button>
        <button type="button" className="ghost-button" onClick={()=>setPending(undefined)}>{t('cancel')}</button></div></section>}
    {activity.identifier&&<p>{activity.title} · {activity.identifier}</p>}
    {activity.archived && <section className="stack" aria-label={t('archivedActivityActions')}>
      {activity.expiresAt && <p>{t('scheduledForDeletionOn')} <time dateTime={new Date(activity.expiresAt).toISOString()}>{moment(activity.expiresAt)}</time>.</p>}
      <div className="actions">
        <button type="button" className="primary" disabled={busy || !generation} onClick={()=>void decide('workspace.restore')}>{t('unarchive')}</button>
        <button type="button" className="danger" disabled={busy || !generation} onClick={()=>setDeleting(true)}>{t('deleteNow')}</button>
      </div></section>}
    {deleting && <ConfirmDialog title={t('confirmDeleteNamedActivity', [activity.title,activity.identifier].filter(Boolean).join(' · '))} confirm={t('deleteActivity')} tone="danger" busy={busy}
      onClose={()=>setDeleting(false)} onConfirm={()=>void decide('workspace.delete')}>
      <code>{activity.path}</code>
      <p>{t('immediateDeletionWarning')}</p>
    </ConfirmDialog>}
    {!pending && <section className="stack" aria-label={t('activityMemory')}>
      {state==='none' && !activity.archived && <p>{t('archivedContentAvailability')}</p>}
      {(state==='none' || state==='failed') && <>
        <p className="field-hint">{t('activityMemoryScope')}</p>
        {memoryError&&<div>
          <p role="alert">{activity.archived?t(loginRequired?'archivedMemoryLogin':'archivedMemoryFailed'):memoryError}</p>
          {activity.archived&&<details><summary>{t('technicalInfo')}</summary>{memoryError}</details>}
        </div>}
        <div className="actions">
          <button type="button" className="primary" disabled={busy} onClick={()=>void decide('memory.generate')}>{t(state==='failed'?'retryQuery':'authorizeAndGenerateMemory')}</button>
          <button type="button" disabled={busy} onClick={()=>void decide('memory.dismiss')}>{t(activity.archived?'keepNoMemory':'archiveWithoutMemory')}</button>
        </div>
      </>}
      {state==='generating' && <p role="status">{t('generatingDraft')}</p>}
      {state==='review' && <>
        <label>{t('memoryDraft')}<textarea rows={8} value={text} onChange={e=>setText(e.target.value)}/></label>
        <div className="actions">
          <button type="button" className="primary" disabled={busy || !text.trim()} onClick={()=>void decide('memory.approve')}>{t('approveMemory')}</button>
          <button type="button" className="ghost-button" disabled={busy} onClick={()=>void decide('memory.dismiss')}>{t('discardDraft')}</button>
        </div>
      </>}
      {state==='approved' && <><h3>{t('approvedMemory')}</h3><p className="pre-line">{memory?.approved}</p></>}
      {state==='dismissed' && activity.archived && <p>{t('archivedWithoutMemory')}</p>}
      {!activity.archived && (state==='approved' || state==='dismissed') && <div className="actions">
        <button type="button" className="primary" disabled={busy} onClick={()=>void decide('workspace.archive')}>{t('archiveActivity')}</button></div>}
    </section>}
    {activity.archived && <Cleanup target={{workspaceId,environmentId}}/>}
    <form onSubmit={policy}><fieldset className="stack"><legend>{t('automaticCleanupInThisEnvironment')}</legend>
      <label><input type="checkbox" checked={enabled} onChange={e=>{setEnabled(e.target.checked);setPolicySaved(false)}}/>{t('enableScheduledCleanup')}</label>
      {enabled && <label className="narrow-field">{t('daysAfterArchiving')}<input type="number" inputMode="numeric" min={1} step={1} required value={days}
        onChange={e=>{setDays(e.target.value);setPolicySaved(false)}}/></label>}
      <div className="actions"><button type="submit" disabled={busy}>{t('saveRetentionPeriod')}</button>
        {policySaved && <span className="field-hint" role="status">{t('preferenceSaved')}</span>}</div>
    </fieldset></form>
    {error && <p role="alert">{error}</p>}
  </div>
}

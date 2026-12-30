import {useEffect,useLayoutEffect,useRef,useState,useSyncExternalStore} from 'react'
import type {Target} from '@mirai/contracts'
import {Button,Check,Input,Recovery,Notice} from '../ui'
import {t} from '../settings/text'
import {CleanupIssue} from './CleanupIssue'
import {cleanupController,cleanupPreferences,maxCleanupDays} from './cleanupRecovery'

const reasons=[
  ['Memória aguardando revisão ou dispensa','memoryAwaitingReviewOrDismissal'],
  ['Preparação em andamento','preparationInProgress'],
  ['Tarefa em uso: ','cleanupTask'],
  ['Sessão em uso: ','cleanupSession'],
  ['Terminal em uso','terminalInUse'],
  ['Arquivo em uso: ','cleanupFile'],
  ['Não foi possível identificar o checkout','couldNotIdentifyTheCheckout'],
  ['O caminho não pertence à atividade','thePathDoesNotBelongToTheActivity'],
  ['A identidade ou a branch da worktree mudou','theWorktreeIdentityOrBranchChanged'],
  ['Worktree bloqueada pelo Git','worktreeLockedByGit'],
  ['Arquivo fora da verificação do Git: ','cleanupUnchecked'],
  ['Trabalho local: ','keptLocalWork'],
  ['Não foi possível inspecionar o checkout','couldNotInspectTheCheckout'],
  ['Falha ao remover pelo Git','cleanupGitFailed'],
  ['A prévia de limpeza mudou','cleanupSelectionChanged']
] as const
function reason(value:string){
  const match=reasons.find(([prefix])=>value.startsWith(prefix))
  return t(match?.[1]??'cleanupKeptUnknown')
}

type Manager=ReturnType<typeof cleanupController>
const managers=new Map<string,Manager>()
const listeners=new Set<()=>void>()
let version=0
function subscribe(fn:()=>void){
  listeners.add(fn)
  return ()=>{listeners.delete(fn)}
}
function managerFor(target:Target){
  const key=JSON.stringify([target.environmentId,target.workspaceId,target.projectId,target.worktreeId])
  let manager=managers.get(key)
  if(!manager){
    manager=cleanupController(target,request=>window.mirai!.command(request))
    if(target.worktreeId)manager.subscribe(()=>{
      version++
      for(const fn of listeners)fn()
    })
    managers.set(key,manager)
  }
  return manager
}

// A removal event can unmount its project row before the command reply.
export function PendingRemoval({target,worktreeIds}:{target:Target;worktreeIds:string[]}){
  useSyncExternalStore(subscribe,()=>version,()=>0)
  return <>{[...managers.values()].map(manager=>{
    const {environmentId,workspaceId,worktreeId}=manager.target
    const {issue,busy}=manager.get()
    if(!worktreeId||worktreeIds.includes(worktreeId)||target.environmentId!==environmentId||
      target.workspaceId!==workspaceId||issue?.outcome!=='unknown')return null
    return <CleanupIssue key={worktreeId} {...issue} issue={issue} busy={busy} recover={manager.recover}/>
  })}</>
}

export function Cleanup({target}:{target:Target}){
  const [manager]=useState(()=>managerFor(target))
  const {preview,busy,issue,result}=useSyncExternalStore(manager.subscribe,manager.get,manager.get)
  const individual=!!target.worktreeId
  useEffect(()=>()=>manager.reset(),[manager])
  return <section className="stack worktree-cleanup" aria-label={t('worktreeCleanup')}>
    {!issue&&<div className="actions"><Button data-preview disabled={busy} onClick={()=>void manager.preview()}>{individual?t('checkRemoval'):t('previewCleanup')}</Button></div>}
    {preview&&<>
      <h3>{t('removalPreview')}</h3>
      {preview.items.length?<ul className="item-list">{preview.items.map(row=><li key={row.id}>
        <span className="item-head"><strong>{row.name}</strong><span className={row.reason?'tag warn':'tag'}>{row.reason?t('kept'):t('willBeRemoved')}</span></span>
        {!individual&&<details><summary>{t('filePath')}</summary><code className="path">{row.path??t('noCheckoutOnDisk')}</code></details>}
        {row.reason&&<span className="field-hint">{reason(row.reason)}</span>}
        {row.lastAutomaticReason&&row.lastAutomaticReason!==row.reason&&<span className="field-hint">{t('lastAutomaticCleanup')} {reason(row.lastAutomaticReason)}</span>}
      </li>)}</ul>:<p>{t('noWorktreesToCleanUp')}</p>}
      {preview.items.some(row=>!row.reason)&&<div className="actions"><Button data-confirm variant="danger" disabled={busy} onClick={()=>void manager.confirm()}>
        {individual?t('confirmRemoval'):t('confirmCleanup')}</Button></div>}
    </>}
    {result&&<div className="cleanup-result" role="status">
      <p>{t('removedWorktreesPrefix')}{result.removed}</p>
      {result.kept.map(row=><p key={row.id}>{row.name} · {reason(row.reason!)}</p>)}
    </div>}
    {issue&&<CleanupIssue {...issue} issue={issue} recover={manager.recover} busy={busy}/>}
  </section>
}

const policies=new Map<string,ReturnType<typeof cleanupPreferences>>()
function policyFor(environmentId:string){
  let manager=policies.get(environmentId)
  if(!manager){
    manager=cleanupPreferences(environmentId,request=>window.mirai!.command(request))
    policies.set(environmentId,manager)
  }
  return manager
}
export function CleanupPolicy({environmentId}:{environmentId:string}){
  const [manager]=useState(()=>policyFor(environmentId))
  const {days,enabled,busy,issue,current,saved,invalid,inspectionFailed}=useSyncExternalStore(manager.subscribe,manager.get,manager.get)
  const input=useRef<HTMLInputElement>(null)
  const form=useRef<HTMLFormElement>(null)
  const restore=useRef(false)
  const locked=busy||!!issue||current===undefined
  useEffect(()=>{void manager.refresh()},[manager])
  useLayoutEffect(()=>{
    if(invalid)input.current?.focus()
    if(!locked&&restore.current){
      restore.current=false
      const control=input.current??form.current?.querySelector<HTMLInputElement>('input')
      control?.focus()
    }
  },[invalid,locked])
  return <form ref={form} className="cleanup-policy" noValidate onSubmit={event=>{event.preventDefault();void manager.save()}}>
    <fieldset className="stack"><legend>{t('automaticCleanupInThisEnvironment')}</legend>
      {current!==undefined&&<>
        <label><Check disabled={locked} checked={enabled} onChange={e=>manager.edit({enabled:e.target.checked})}/>{t('enableScheduledCleanup')}</label>
        {enabled&&<label className="narrow-field">{t('daysAfterArchiving')}<Input wrapped type="number" inputMode="numeric" min={1} max={maxCleanupDays} step={1}
          required disabled={locked} ref={input} aria-invalid={invalid} aria-describedby={invalid?'cleanup-period-error':undefined} value={days} onChange={e=>manager.edit({days:e.target.value})}/></label>}
        {invalid&&<Recovery><Notice tone="error"><p id="cleanup-period-error" className="cleanup-policy-invalid" role="alert">{t('cleanupValidDays',maxCleanupDays)}</p></Notice></Recovery>}
        <div className="actions"><Button type="submit" disabled={locked}>{t('saveRetentionPeriod')}</Button>
          {saved&&<span className="field-hint" role="status" data-policy-saved>{t('preferenceSaved')}</span>}
        </div>
      </>}
      {issue&&<CleanupIssue {...issue} issue={issue} current={current} busy={busy} recover={()=>{restore.current=true;void manager.recover()}}/>}
      {inspectionFailed&&!issue&&<Recovery><div className="cleanup-scheduler"><CleanupIssue operation="cleanup.policy" outcome="unavailable"
        cause="cleanupInspectionFailed" busy={busy} recover={manager.refresh}/></div></Recovery>}
    </fieldset>
  </form>
}

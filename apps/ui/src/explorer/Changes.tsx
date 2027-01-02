import {notifyBase,useOperation} from '../files/useOperation'
import {ConflictIssue} from '../files/ConflictIssue'
import {BasePreview} from './BasePreview'
import {BaseIssue} from './BaseIssue'
import {baseFor,releaseBases} from './baseRecovery'
import type {BaseMonitor} from './baseMonitor'
import { Textarea, IconButton, Button, ConfirmDialog, Recovery, Notice } from '../ui'
import {FileIcon} from './FileIcon'
import {useAppearance} from '../settings/appearance'
import {changeLabel} from '../diff/Mode'
import { shortcut } from '../settings/keyboard'
import { t } from '../settings/text'
import { useState, useRef, useSyncExternalStore, useEffect, useEffectEvent } from 'react'
import { type Change, type Target, type WorkspaceTab } from '@mirai/contracts'
import { Icon } from '../Icon'
import type { WorkspaceProject } from '../worktrees/ProjectRow'
import { gitClass, gitLetterNames } from './rules'
import { baseName, fileKind, parentPath } from './tree'
import {pendingInFolder} from '../files/editorDrafts'
import {ChangesIssue} from './ChangesIssue'
import type {IndexController} from './changesRecovery'

const changePaths = (change: Change) => change.from ? [change.path,change.from] : [change.path]

/** One project's changes: branch and sync, the commit box, and the staged, changed and conflicting files. */
export function Changes({ base, target, project, controller, archived, open, active }: {
  base?: BaseMonitor
  active?: { file?: string; staged?: boolean }
  target: Target; project: WorkspaceProject; controller: IndexController; archived: boolean; open: (tab: WorkspaceTab) => void
}) {
  useAppearance()
  const message=useSyncExternalStore(controller.watchMessage,controller.message)
  const [invalid,setInvalid]=useState(false)
  const field=useRef<HTMLTextAreaElement>(null)
  const warningId='commit-required-'+project.worktreeId
  const [confirm, setConfirm] = useState<{ kind: 'stageAll'; version:string; revision:number } | { kind: 'discard'; change: Change; version:string }>()
  const pending=useOperation(target,!archived)
  const op=pending.op
  const pendingIssue=pending.issue&&<ConflictIssue issue={pending.issue} recover={()=>notifyBase(target)}/>
  const openResolver=()=>open({kind:'diff',target,name:project.name,path:project.path??''})
  const entry=controller.get()
  const status=entry.status
  const [integration]=useState(()=>baseFor(target))
  const update=useSyncExternalStore(integration.subscribe,integration.get)
  const integrating=!!update.busy||update.issue?.outcome==='unknown'
  const busy=!!entry.busy||!!entry.issue||integrating
  const reconcile=()=>{
    notifyBase(target)
    void controller.refresh()
  }
  const complete=useEffectEvent(()=>{
    const {result}=integration.get()
    if(!result)return
    integration.close()
    reconcile()
    if(result==='pending')openResolver()
  })
  useEffect(()=>{if(update.result)complete()},[update.result])
  useEffect(()=>releaseBases,[])
  const recover=async(review=false)=>{
    const root=document.getElementById('group-changes:'+project.projectId)?.closest('.tree-root')
    if(review)controller.review()
    else await controller.recover()
    requestAnimationFrame(()=>{
      if(document.activeElement!==document.body)return
      const operation=entry.issue?.operation
      const remote=operation==='git.pull'?'Pull':operation==='git.push'?'Push':undefined
      const button=remote&&root?.querySelector<HTMLButtonElement>('.changes-sync-actions button[aria-label="'+remote+'"]:enabled')
      if(button)button.focus()
      else if(operation==='git.commit'&&field.current)field.current.focus()
      else root?.querySelector<HTMLElement>('.tree-head-toggle')?.focus()
    })
  }
  const feedback=entry.issue&&<ChangesIssue issue={entry.issue} recover={()=>void recover()} busy={entry.busy}
    processing={status?.result==='pending'||status?.busy} stale={entry.stale} partial={status?.partial} review={entry.review?()=>void recover(true):undefined}/>
  const resume=op&&<Button data-base-resume="" variant="primary" onClick={openResolver}>{t('baseResume')}</Button>
  if(!status)return <>
    {resume}
    {pendingIssue}
    {feedback??<p className="explorer-note" role="status">{t('readingStatus')}</p>}
    {update.issue&&<BasePreview target={target} controller={integration} available={false} blocked review={reconcile}/>}
  </>
  const showDiff = (change: Change, staged: boolean) => open({ kind: 'diff', target, name: project.name, path: project.path ?? '', file: change.path, staged })
  // A staged file may have been renamed, removed or recreated in the working tree.
  const workingTree = new Map(status.changes.map(change => [change.from ?? change.path, change]))
  const fileAction = (change: Change) => {
    const file = workingTree.get(change.path) ?? change
    return file.letter === 'D' ? undefined : () => open({ kind: 'file', target, path: file.path })
  }
  const empty = !status.staged.length && !status.changes.length && !status.conflicts.length
  const writable = !archived && !op && !pending.issue && !pending.busy
  const remote = !status.branch?t('detachedHead'):status.upstream||t('noRemoteBranch')
  const remoteBlocked=!status.branch||!!status.conflicts.length
  const blockedHint=!status.branch?t('syncDetached'):status.conflicts.length?t('syncConflicts'):undefined
  const uncertain=!!entry.remote||!!entry.stale||!!status.partial||!!status.busy||
    entry.issue?.operation==='git.pull'||entry.issue?.operation==='git.push'
  return <div className="changes" data-density="compact">
    <div className="changes-sync">
      <Icon name="branch"/>
      <span className="changes-upstream" title={remote}>{remote}</span>
      {status.upstream && !uncertain && <span className="changes-counts" title={t('branchCommitCounts', status.ahead, status.behind)}>
        ↓{status.behind} ↑{status.ahead}
      </span>}
      <div className="changes-sync-actions">
        {writable && <>
          <IconButton icon="pull" label="Pull" disabled={busy||remoteBlocked||!status.upstream}
            loading={entry.remote==='git.pull'}
            title={blockedHint??(status.upstream?t('pullFromBranchWithoutMerge',status.upstream):t('theBranchHasNoRemoteBranch'))}
            onClick={()=>void controller.sync('git.pull',status.version,pendingInFolder(target,''))}/>
          <IconButton icon="send" label="Push" disabled={busy||remoteBlocked} loading={entry.remote==='git.push'}
            title={blockedHint??(status.upstream?t('pushToBranch',status.upstream):t('publishTheBranchToOrigin'))}
            onClick={()=>void controller.sync('git.push',status.version)}/>
        </>}
        <IconButton icon="compare" label={t('openNamedProjectDiff', project.name)} title={t('projectDiff')} aria-current={active && !active.file ? 'page' : undefined} onClick={()=>open({kind:'diff',target,name:project.name,path:project.path??''})}/>
      </div>
    </div>
    {entry.remote&&<p className="explorer-note" role="status">{t(entry.remote==='git.pull'?'syncPulling':'syncPushing')}</p>}
    {writable&&blockedHint&&!entry.issue&&<p className="explorer-note" role="status">{blockedHint}</p>}
    {entry.issue?.operation!=='git.commit'&&feedback}
    {pendingIssue}
    {resume}
    <div className="tool-actions" style={{flexWrap:'wrap',overflowWrap:'anywhere'}}>
      {base?.value && !integrating && <span>{base.value.label} · {base.value.local?'Local':base.value.choices?t('baseChoose'):base.value.count===1?t('baseOne'):base.value.count?t('baseIncoming',base.value.count):t('baseCurrent')}</span>}
      {base?.issue&&!update.issue&&<BaseIssue issue={base.issue} recover={()=>base.read()}/>}
      {base?.value?.choices?.map(r=><Button key={r} disabled={busy} onClick={()=>void base.read(r)}>{r}</Button>)}
      <BasePreview target={target} controller={integration} available={!!base?.value?.count&&writable}
        blocked={!writable||!!entry.busy||!!entry.issue} review={reconcile}/>
      {base&&!base.issue&&!base.value?.local&&!base.value?.choices&&<Button size="sm" disabled={base.busy||integrating} onClick={()=>void base.read()}>{base.busy?t('baseChecking'):t('baseCheck')}</Button>}
    </div>
    {entry.issue?.operation==='git.commit'&&feedback}
    {((writable&&!empty)||!!message) && <form className="changes-commit" onSubmit={event => {
      event.preventDefault()
      if (busy || !writable || empty || status.conflicts.length) return
      if (!message.trim()) {setInvalid(true);field.current?.focus();return}
      if (!status.staged.length) setConfirm({ kind: 'stageAll',version:status.version,revision:controller.revision() })
      else void controller.commit(false,status.version)
    }}>
      <label className="sr-only" htmlFor={`commit-${project.worktreeId}`}>{t('commitMessage')}</label>
      <Textarea id={`commit-${project.worktreeId}`} rows={1} placeholder={t('commitMessagePlaceholder')} ref={field} value={message} readOnly={!writable}
        aria-invalid={invalid} aria-describedby={invalid?warningId:undefined}
        onChange={e=>{setInvalid(false);controller.edit(e.target.value)}}
        onKeyDown={e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); e.currentTarget.form?.requestSubmit() } }}/>
      {invalid&&<Recovery><Notice tone="error"><p role="alert" id={warningId}>{t('commitRequired')}</p></Notice></Recovery>}
      {!!status.conflicts.length&&<p className="explorer-note" role="status">{t('commitBlocked')}</p>}
      <Button variant="primary" type="submit" disabled={busy || !writable || empty || !!status.conflicts.length || !message.trim()} title={"Commit ("+shortcut("commit.submit","Mod+Enter")+")"}>Commit</Button>
    </form>}
    {empty && !entry.issue && !uncertain && <div className="explorer-empty" data-density="header"><p><strong>{t('noChanges')}</strong></p>
      {status.branch&&<p>{status.upstream ? (status.ahead ? t('commitsToPush', status.ahead, status.ahead > 1 ? 's' : '', status.upstream) : t('nothingAheadOfBranch', status.upstream)) : t('nothingToPush')}</p>}</div>}
    <ChangeGroup title={t('conflicts')} changes={status.conflicts} activePath={active?.staged ? undefined : active?.file} fileAction={fileAction} onDiff={c => showDiff(c, false)}
      each={writable ? [{label:t('addToIndex'),icon:'add',run:c=>void controller.mutate('git.stage',changePaths(c),status.version)}] : []} busy={busy}/>
    <ChangeGroup title={changeLabel(true)} changes={status.staged} activePath={active?.staged ? active.file : undefined} fileAction={fileAction} onDiff={c => showDiff(c, true)}
      all={writable ? { label: t('unstageAll'), icon: 'minus', run: () => void controller.mutate('git.unstage',status.staged.flatMap(changePaths),status.version) } : undefined}
      each={writable ? [{ label: t('removeFromIndex'), icon: 'minus', run: c => void controller.mutate('git.unstage',changePaths(c),status.version) }] : []} busy={busy}/>
    <ChangeGroup title={changeLabel(false)} changes={status.changes} activePath={active?.staged ? undefined : active?.file} fileAction={fileAction} onDiff={c => showDiff(c, false)}
      all={writable ? { label: t('stageAll'), icon: 'add', run: () => void controller.mutate('git.stage',status.changes.flatMap(changePaths),status.version) } : undefined}
      each={writable ? [{ label: t('discard'), icon: 'rewind', run: c => setConfirm({ kind: 'discard', change: c, version:status.version }) },
        { label: t('addToIndex'), icon: 'add', run: c => void controller.mutate('git.stage',changePaths(c),status.version) }] : []} busy={busy}/>
    {confirm?.kind === 'stageAll' && <ConfirmDialog title={t('stageAllBeforeCommitPrompt')} confirm={t('stageAndCommit')}
      busy={entry.busy} onClose={() => setConfirm(undefined)} onConfirm={() => { setConfirm(undefined); if(writable&&!busy)void controller.commit(true,confirm.version,confirm.revision) }}/>}
    {confirm?.kind === 'discard' && <ConfirmDialog title={t(confirm.change.letter==='D'?'restoreDeletedPrompt':confirm.change.letter==='U'?'trashNewPrompt':'confirmDiscardFileChanges',confirm.change.path)}
      confirm={t(confirm.change.letter==='D'?'restoreDeleted':confirm.change.letter==='U'?'trashNew':'discard')} tone={confirm.change.letter==='D'?'primary':'danger'}
      busy={entry.busy} onClose={() => setConfirm(undefined)} onConfirm={() => { const paths = changePaths(confirm.change); setConfirm(undefined); void controller.mutate('git.discard',paths,confirm.version,paths.some(path=>pendingInFolder(target,path))) }}>
      {confirm.change.letter==='U'&&<p>{t('untrackedFileTrashWarning')}</p>}
    </ConfirmDialog>}
  </div>
}

type Action = { label: string; icon: 'add' | 'minus' | 'rewind'; run: (change: Change) => void }
function ChangeGroup({ title, activePath, changes, fileAction, onDiff, all, each = [], busy }: {
  title: string; activePath?: string; changes: Change[]; fileAction: (change: Change) => (() => void) | undefined
  onDiff: (change: Change) => void; all?: { label: string; icon: 'add' | 'minus'; run: () => void }; each?: Action[]; busy?: boolean
}) {
  const [open, setOpen] = useState(true)
  if (!changes.length) return null
  return <section className="change-group" aria-label={title}>
    <header className="change-group-head" data-action-surface="highlight">
      <button type="button" className="change-group-toggle" aria-expanded={open} onClick={() => setOpen(!open)}><Icon name="chevronRight"/>{title}<span className="explorer-count">{changes.length}</span></button>
      {all && <IconButton icon={all.icon} label={all.label} title={all.label} disabled={busy} onClick={all.run}/>}
    </header>
    {open && <ul>{changes.map(change => {
      const openFile = fileAction(change)
      const name=baseName(change.path), kind=fileKind(name)
      const rename=change.from ? change.from+' → '+change.path : undefined
      return <li key={change.path} className={'change-row'+gitClass(change.letter)}>
        <button type="button" className={'change-file kind-'+kind} aria-current={activePath===change.path ? 'page' : undefined}
          title={rename ?? change.path} onClick={() => onDiff(change)}>
          <FileIcon name={name}/><span className="tree-name">{name}</span>
          <span className="tree-dir">{rename ?? parentPath(change.path)}</span>
        </button>
        <span className="change-actions" data-action-surface="highlight">
          <IconButton icon="openFile" label={t('openFileAction')+' '+change.path} title={openFile ? t('openFileAction') : t('deletedFile')} disabled={!openFile} onClick={openFile}/>
          {each.map(a => <IconButton icon={a.icon} key={a.label} label={a.label+' '+change.path} title={a.label+' · '+change.path} data-search-alias={a.icon==='add'?'Stage':a.icon==='minus'?'Unstage':undefined} disabled={busy} onClick={() => a.run(change)}/>)}
        </span>
        <span className="change-letter" title={gitLetterNames[change.letter]}>{change.letter}</span>
      </li>
    })}</ul>}
  </section>
}

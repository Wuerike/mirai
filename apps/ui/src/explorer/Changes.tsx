import {notifyBase,useOperation} from '../files/BaseConflictEditor'
import {BasePreview} from './BasePreview'
import type {BaseMonitor} from './baseMonitor'
import { Textarea, IconButton, Button, ConfirmDialog } from '../ui'
import {FileIcon} from './FileIcon'
import {useAppearance} from '../settings/appearance'
import {changeLabel} from '../diff/Mode'
import { shortcut } from '../settings/keyboard'
import { t } from '../settings/text'
import { useState } from 'react'
import { command, type Change, type Status, type Target, type WorkspaceTab } from '@mirai/contracts'
import { Icon } from '../Icon'
import { useAction } from '../ui/useAction'
import type { WorkspaceProject } from '../worktrees/ProjectRow'
import { gitClass, gitLetterNames } from './rules'
import { baseName, fileKind, parentPath } from './tree'
import type { StatusEntry } from './RightSidebar'

const changePaths = (change: Change) => change.from ? [change.path,change.from] : [change.path]

/** One project's changes: branch and sync, the commit box, and the staged, changed and conflicting files. */
export function Changes({ base, target, project, entry, archived, open, active, onStatus }: {
  base?: BaseMonitor
  active?: { file?: string; staged?: boolean }
  target: Target; project: WorkspaceProject; entry?: StatusEntry; archived: boolean; open: (tab: WorkspaceTab) => void; onStatus: (status: Status) => void
}) {
  useAppearance()
  const { busy, error, run } = useAction()
  const [message, setMessage] = useState('')
  const [confirm, setConfirm] = useState<{ kind: 'stageAll' } | { kind: 'discard'; change: Change }>()
  const op=useOperation(target,!archived)
  const openResolver=()=>open({kind:'diff',target,name:project.name,path:project.path??''})
  const status = entry?.status
  if (!status) return entry?.error ? <p className="explorer-error" role="alert">{entry.error}</p> : <p className="explorer-note" role="status">{t('readingStatus')}</p>
  const git = async (action: string, payload = {}) => {
    const next = await run(() => window.mirai!.command(command(action, target, payload)))
    if (next) onStatus(next as unknown as Status)
    else {
      const current = await window.mirai!.command(command('git.status',target)).catch(()=>undefined)
      if (current) onStatus(current as unknown as Status)
    }
    return next
  }
  const showDiff = (change: Change, staged: boolean) => open({ kind: 'diff', target, name: project.name, path: project.path ?? '', file: change.path, staged })
  // A staged file may have been renamed, removed or recreated in the working tree.
  const workingTree = new Map(status.changes.map(change => [change.from ?? change.path, change]))
  const fileAction = (change: Change) => {
    const file = workingTree.get(change.path) ?? change
    return file.letter === 'D' ? undefined : () => open({ kind: 'file', target, path: file.path })
  }
  async function commit(all = false) {
    if (await git('git.commit', { message, all })) setMessage('')
  }
  const empty = !status.staged.length && !status.changes.length && !status.conflicts.length
  const writable = !archived && !op
  const remote = status.upstream || (status.branch ? t('noRemoteBranch') : t('detachedHead'))
  return <div className="changes" data-density="compact">
    <div className="changes-sync">
      <Icon name="branch"/>
      <span className="changes-upstream" title={remote}>{remote}</span>
      {status.upstream && <span className="changes-counts" title={t('branchCommitCounts', status.ahead, status.behind)}>
        ↓{status.behind} ↑{status.ahead}
      </span>}
      <div className="changes-sync-actions">
        {writable && <>
          <IconButton icon="pull" label="Pull" disabled={busy || !status.upstream} title={status.upstream ? t('pullFromBranchWithoutMerge', status.upstream) : t('theBranchHasNoRemoteBranch')} onClick={() => void git('git.pull')}/>
          <IconButton icon="send" label="Push" disabled={busy || !status.branch} title={status.upstream ? t('pushToBranch', status.upstream) : t('publishTheBranchToOrigin')} onClick={() => void git('git.push')}/>
        </>}
        <IconButton icon="compare" label={t('openNamedProjectDiff', project.name)} title={t('projectDiff')} aria-current={active && !active.file ? 'page' : undefined} onClick={()=>open({kind:'diff',target,name:project.name,path:project.path??''})}/>
      </div>
    </div>
    {op&&<Button variant="primary" onClick={openResolver}>{t('baseResume')}</Button>}
    {base && <div className="tool-actions" style={{flexWrap:'wrap',overflowWrap:'anywhere'}}>
      {base.value && <span>{base.value.label} · {base.value.local?'Local':base.value.choices?t('baseChoose'):base.value.count===1?t('baseOne'):base.value.count?t('baseIncoming',base.value.count):t('baseCurrent')}</span>}
      {!!base.value?.count && writable && <BasePreview target={target} integrate={async preview=>{
        try{
          const result=await window.mirai!.command(command('base.start',target,{preview}))
          if(result.op)openResolver()
        }finally{notifyBase(target)}
      }}/>}
      {base.error && <span role="alert">{t('baseFailed')}</span>}
      {base.value?.choices?.map(r=><Button key={r} onClick={()=>void base.read(r)}>{r}</Button>)}
      {!base.value?.local && !base.value?.choices && <Button size="sm" disabled={base.busy} onClick={()=>void base.read()}>{base.busy?t('baseChecking'):t('baseCheck')}</Button>}
    </div>}
    {writable && !empty && <form className="changes-commit" onSubmit={event => {
      event.preventDefault()
      if (!message.trim()) return
      if (!status.staged.length) setConfirm({ kind: 'stageAll' }); else void commit()
    }}>
      <label className="sr-only" htmlFor={`commit-${project.worktreeId}`}>{t('commitMessage')}</label>
      <Textarea id={`commit-${project.worktreeId}`} rows={1} placeholder={t('commitMessagePlaceholder')} value={message} onChange={e => setMessage(e.target.value)}
        onKeyDown={e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); e.currentTarget.form?.requestSubmit() } }}/>
      <Button variant="primary" type="submit" disabled={busy || !message.trim()} title={"Commit ("+shortcut("commit.submit","Mod+Enter")+")"}><Icon name="check"/>Commit</Button>
    </form>}
    {error && <p className="explorer-error" role="alert">{error}</p>}
    {empty && <div className="explorer-empty" data-density="header"><p><strong>{t('noChanges')}</strong></p>
      <p>{status.upstream ? (status.ahead ? t('commitsToPush', status.ahead, status.ahead > 1 ? 's' : '', status.upstream) : t('nothingAheadOfBranch', status.upstream)) : t('nothingToPush')}</p></div>}
    <ChangeGroup title={t('conflicts')} changes={status.conflicts} activePath={active?.staged ? undefined : active?.file} fileAction={fileAction} onDiff={c => showDiff(c, false)}
      each={writable ? [{label:t('addToIndex'),icon:'add',run:c=>void git('git.stage',{paths:changePaths(c)})}] : []} busy={busy}/>
    <ChangeGroup title={changeLabel(true)} changes={status.staged} activePath={active?.staged ? active.file : undefined} fileAction={fileAction} onDiff={c => showDiff(c, true)}
      all={writable ? { label: t('unstageAll'), icon: 'minus', run: () => void git('git.unstage',{paths:status.staged.flatMap(changePaths)}) } : undefined}
      each={writable ? [{ label: t('removeFromIndex'), icon: 'minus', run: c => void git('git.unstage', { paths: changePaths(c) }) }] : []} busy={busy}/>
    <ChangeGroup title={changeLabel(false)} changes={status.changes} activePath={active?.staged ? undefined : active?.file} fileAction={fileAction} onDiff={c => showDiff(c, false)}
      all={writable ? { label: t('stageAll'), icon: 'add', run: () => void git('git.stage',{paths:status.changes.flatMap(changePaths)}) } : undefined}
      each={writable ? [{ label: t('discard'), icon: 'rewind', run: c => setConfirm({ kind: 'discard', change: c }) },
        { label: t('addToIndex'), icon: 'add', run: c => void git('git.stage', { paths: changePaths(c) }) }] : []} busy={busy}/>
    {confirm?.kind === 'stageAll' && <ConfirmDialog title={t('stageAllBeforeCommitPrompt')} confirm={t('stageAndCommit')}
      busy={busy} onClose={() => setConfirm(undefined)} onConfirm={() => { setConfirm(undefined); void commit(true) }}/>}
    {confirm?.kind === 'discard' && <ConfirmDialog title={t(confirm.change.letter==='D'?'restoreDeletedPrompt':confirm.change.letter==='U'?'trashNewPrompt':'confirmDiscardFileChanges',confirm.change.path)}
      confirm={t(confirm.change.letter==='D'?'restoreDeleted':confirm.change.letter==='U'?'trashNew':'discard')} tone={confirm.change.letter==='D'?'primary':'danger'}
      busy={busy} onClose={() => setConfirm(undefined)} onConfirm={() => { const paths = changePaths(confirm.change); setConfirm(undefined); void git('git.discard', { paths }) }}>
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
    <header className="change-group-head">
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
        <span className="change-actions">
          <IconButton icon="openFile" label={t('openFileAction')+' '+change.path} title={openFile ? t('openFileAction') : t('deletedFile')} disabled={!openFile} onClick={openFile}/>
          {each.map(a => <IconButton icon={a.icon} key={a.label} label={a.label+' '+change.path} title={a.label+' · '+change.path} data-search-alias={a.icon==='add'?'Stage':a.icon==='minus'?'Unstage':undefined} disabled={busy} onClick={() => a.run(change)}/>)}
        </span>
        <span className="change-letter" title={gitLetterNames[change.letter]}>{change.letter}</span>
      </li>
    })}</ul>}
  </section>
}

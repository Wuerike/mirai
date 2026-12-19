import { t } from '../../settings/text'
import { useState } from 'react'
import type { Target } from '@mirai/contracts'
import { Icon } from '../../Icon'
import { isMiraiFile, relativePath, resourceToolInput, toolLabel, toolPath, type ToolItem } from '../labels'
import type { OrphanItem } from '../timeline'
import { hasToolDiff } from '../diff'
import { CommandOutput, DiffCard } from './Detail'

const badges: Partial<Record<ToolItem['state'], string>> = { get interrupted(){return t('interrupted')}, get unfinished(){return t('noCompletion')} }

function input(item: ToolItem, cwd: string) {
  const value = item.input as Record<string, unknown> | undefined
  if (item.name === 'Bash' && typeof value?.command === 'string') return value.command
  const path = toolPath(item)
  return path ? relativePath(path, cwd) : JSON.stringify(resourceToolInput(item), null, 2)
}

/** One tool call: icon, verb and target; expands to its input and output. */
export function ToolRow({ item, cwd, target, onFile, open, toggle }: { open:boolean;toggle:()=>void;item: ToolItem; cwd: string; target: Target; onFile: (href: string, worktreeId?:string) => Promise<void> }) {
  const [failure, setFailure] = useState('')
  const label = toolLabel(item, cwd), path = toolPath(item), badge = badges[item.state]
  const checkout=isMiraiFile(item.name) && item.input && typeof item.input==='object' && 'worktreeId' in item.input
    && typeof item.input.worktreeId==='string' ? item.input.worktreeId : undefined
  const diff = open && item.state==='completed' && hasToolDiff(item)
  return <div className={`tool-row${item.state === 'running' ? ' running' : ''}${label.failed ? ' failed' : ''}`}>
    <div className="tool-line">
      <button type="button" className="tool-toggle" aria-expanded={open} onClick={toggle}>
        <Icon name={label.icon}/><span className={item.state === 'running' ? 'tool-verb shimmer' : 'tool-verb'}>{label.verb}</span>
        {!path && label.target && <span className="tool-target">{label.target}</span>}
      </button>
      {path && <button type="button" className="tool-target tool-path" title={path}
        onClick={() => { setFailure(''); void onFile(encodeURIComponent(path),checkout).catch(() => setFailure(t('fileUnavailableDetail', label.target))) }}>{label.target}</button>}
      {label.failed && <span className="tool-failed"><Icon name="x"/>{item.exitCode ? t('processExitCode', item.exitCode) : ''}</span>}
      {badge && <span className="tool-badge">{badge}</span>}
      <button type="button" className="tool-chevron" tabIndex={-1} aria-hidden="true" onClick={toggle}><Icon name="chevronRight"/></button>
    </div>
    {failure && <p role="alert">{failure}</p>}
    {open && <div className="tool-detail">
      {diff ? <DiffCard item={item} verb={label.verb} name={label.target}/> : <pre className="tool-pre">{input(item, cwd)}</pre>}
      {(!diff || label.failed) && <CommandOutput item={item} target={target}/>}
    </div>}
  </div>
}

/** A result whose call id matches no call. */
export function OrphanRow({ item, target }: { item: OrphanItem; target: Target }) {
  const [open, setOpen] = useState(false)
  return <div className="tool-row">
    <div className="tool-line">
      <button type="button" className="tool-toggle" aria-expanded={open} onClick={() => setOpen(!open)}>
        <Icon name="code"/><span className="tool-verb">{t('resultWithoutACall')}</span>
      </button>
      <button type="button" className="tool-chevron" tabIndex={-1} aria-hidden="true" onClick={() => setOpen(!open)}><Icon name="chevronRight"/></button>
    </div>
    {open && <div className="tool-detail"><CommandOutput item={item} target={target}/></div>}
  </div>
}

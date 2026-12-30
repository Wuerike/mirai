import {ToolIssue} from './ToolIssue'
import {toolFailure} from './toolRecovery'
import {timelineCause} from '../timelineRecovery'
import {useChatLink} from '../ChatLink'
import { Disclosure } from '../../ui'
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
  const {follow,notice}=useChatLink(onFile)
  const label = toolLabel(item, cwd), path = toolPath(item), badge = badges[item.state]
  const checkout=isMiraiFile(item.name) && item.input && typeof item.input==='object' && 'worktreeId' in item.input
    && typeof item.input.worktreeId==='string' ? item.input.worktreeId : undefined
  const diff = open && item.state==='completed' && hasToolDiff(item)
  const issue=item.state!=='completed'&&item.state!=='running'
  const cause=timelineCause(item.issue)
  return <div data-state={item.state} className={`tool-row${item.state === 'running' ? ' running' : ''}${label.failed ? ' failed' : ''}`}>
    <div className="tool-line">
      <Disclosure tool expanded={open} onToggle={toggle}>
        <Icon name={label.icon}/><span className={item.state === 'running' ? 'tool-verb shimmer' : 'tool-verb'}>{label.verb}</span>
        {!path && label.target && <span className="tool-target">{label.target}</span>}
      </Disclosure>
      {path && <button type="button" className="tool-target tool-path" title={path}
        onClick={e=>void follow(encodeURIComponent(path),e.currentTarget,checkout)}>{label.target}</button>}
      {label.failed && <span className="tool-failed"><Icon name="x"/>{item.exitCode ? t('processExitCode', item.exitCode) : ''}</span>}
      {badge && <span className="tool-badge">{badge}</span>}
    </div>
    {notice}
    {open && <div className="tool-detail">
      {issue&&<ToolIssue state={item.state} issue={toolFailure('chat.item',cause==='unknown'&&['denied','interrupted','unfinished','failed'].includes(item.state)?item.state:cause)}/>}
      {diff ? <DiffCard item={item} verb={label.verb} name={label.target}/> : <pre className="tool-pre">{input(item, cwd)}</pre>}
      {!diff&&!(issue&&item.issue)&&<CommandOutput key={JSON.stringify([target.conversationId,item.itemId,item.at])} item={item} target={target}/>}
    </div>}
  </div>
}

/** A result whose call id matches no call. */
export function OrphanRow({ item, target }: { item: OrphanItem; target: Target }) {
  const [open, setOpen] = useState(false)
  return <div className="tool-row">
    <div className="tool-line">
      <Disclosure tool expanded={open} onToggle={() => setOpen(!open)}>
        <Icon name="code"/><span className="tool-verb">{t('resultWithoutACall')}</span>
      </Disclosure>
    </div>
    {open && <div className="tool-detail"><CommandOutput key={JSON.stringify([target.conversationId,item.itemId,item.at])} item={item} target={target}/></div>}
  </div>
}

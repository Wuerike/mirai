import { useMemo, useState } from 'react'
import { command, type Target } from '@mirai/contracts'
import { Icon } from '../../Icon'
import { relativePath, toolLabel, toolPath, type ToolItem } from '../labels'
import type { OrphanItem } from '../timeline'
import { ansiSpans } from '../ansi'

const badges: Partial<Record<ToolItem['state'], string>> = { interrupted: 'Interrompido', unfinished: 'Sem conclusão' }

function input(item: ToolItem, cwd: string) {
  const value = item.input as Record<string, unknown> | undefined
  if (item.name === 'Bash' && typeof value?.command === 'string') return value.command
  const path = toolPath(item)
  return path ? relativePath(path, cwd) : JSON.stringify(item.input, null, 2)
}

/** Output with its terminal colors, and `\r` redraws reduced to the last state. */
function Ansi({ text }: { text: string }) {
  const spans = useMemo(() => ansiSpans(text), [text])
  let at = 0
  return <pre className="tool-pre">{spans.map(s => {
    const start = at
    at += s.text.length
    return s.style ? <span key={start} style={s.style}>{s.text}</span> : s.text
  })}</pre>
}

/** Tool output, first 4.000 characters, with the whole of it on request. */
function Output({ item, target }: { item: ToolItem | OrphanItem; target: Target }) {
  const [full, setFull] = useState<{ output: string; cut: boolean }>()
  const [error, setError] = useState('')
  async function load() {
    setError('')
    try {
      const result = await window.mirai!.command(command('chat.output', target, { itemId: item.itemId }))
      setFull({ output: String(result.output), cut: result.cut === true })
    } catch (err) { setError(String(err)) }
  }
  if (!item.output && !full) return null
  return <>
    <Ansi text={full?.output ?? item.output ?? ''}/>
    {full?.cut && <p className="tool-note">Saída cortada em 1 MB</p>}
    {'truncated' in item && item.truncated && !full && <button type="button" className="ghost-button" onClick={() => void load()}>Mostrar saída completa</button>}
    {error && <p role="alert">{error}</p>}
  </>
}

/** One tool call: icon, verb and target; expands to its input and output. */
export function ToolRow({ item, cwd, target, onFile }: { item: ToolItem; cwd: string; target: Target; onFile: (href: string) => Promise<void> }) {
  const [open, setOpen] = useState(false)
  const [failure, setFailure] = useState('')
  const label = toolLabel(item, cwd), path = toolPath(item), badge = badges[item.state]
  const toggle = () => setOpen(!open)
  return <div className={`tool-row${item.state === 'running' ? ' running' : ''}${label.failed ? ' failed' : ''}`}>
    <div className="tool-line">
      <button type="button" className="tool-toggle" aria-expanded={open} onClick={toggle}>
        <Icon name={label.icon}/><span className={item.state === 'running' ? 'tool-verb shimmer' : 'tool-verb'}>{label.verb}</span>
        {!path && label.target && <span className="tool-target">{label.target}</span>}
      </button>
      {path && <button type="button" className="tool-target tool-path" title={path}
        onClick={() => { setFailure(''); void onFile(encodeURIComponent(path)).catch(() => setFailure(`Arquivo indisponível: ${label.target}`)) }}>{label.target}</button>}
      {label.failed && <span className="tool-failed"><Icon name="x"/>{item.exitCode ? `código ${item.exitCode}` : ''}</span>}
      {badge && <span className="tool-badge">{badge}</span>}
      <button type="button" className="tool-chevron" tabIndex={-1} aria-hidden="true" onClick={toggle}><Icon name="chevronRight"/></button>
    </div>
    {failure && <p role="alert">{failure}</p>}
    {open && <div className="tool-detail">
      <pre className="tool-pre">{input(item, cwd)}</pre>
      <Output item={item} target={target}/>
    </div>}
  </div>
}

/** A result whose call id matches no call. */
export function OrphanRow({ item, target }: { item: OrphanItem; target: Target }) {
  const [open, setOpen] = useState(false)
  return <div className="tool-row">
    <div className="tool-line">
      <button type="button" className="tool-toggle" aria-expanded={open} onClick={() => setOpen(!open)}>
        <Icon name="code"/><span className="tool-verb">Resultado sem chamada</span>
      </button>
      <button type="button" className="tool-chevron" tabIndex={-1} aria-hidden="true" onClick={() => setOpen(!open)}><Icon name="chevronRight"/></button>
    </div>
    {open && <div className="tool-detail"><Output item={item} target={target}/></div>}
  </div>
}

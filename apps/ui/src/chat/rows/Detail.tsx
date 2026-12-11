import { useMemo, useState } from 'react'
import { command, type Target } from '@mirai/contracts'
import { Icon } from '../../Icon'
import { ansiSpans } from '../ansi'
import type { ToolDiff } from '../diff'
import type { ToolItem } from '../labels'
import type { OrphanItem } from '../timeline'
import { errorText } from '../../ui/useAction'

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

/** A tool's output, first 4.000 characters, colored as in the terminal, with the whole of it on request. */
export function CommandOutput({ item, target }: { item: ToolItem | OrphanItem; target: Target }) {
  const [full, setFull] = useState<{ output: string; cut: boolean }>()
  const [error, setError] = useState('')
  async function load() {
    setError('')
    try {
      const result = await window.mirai!.command(command('chat.output', target, { itemId: item.itemId }))
      setFull({ output: String(result.output), cut: result.cut === true })
    } catch (err) { setError(errorText(err)) }
  }
  if (!item.output && !full) return null
  return <>
    <Ansi text={full?.output ?? item.output ?? ''}/>
    {full?.cut && <p className="tool-note">Saída cortada em 1 MB</p>}
    {'truncated' in item && item.truncated && !full && <button type="button" className="ghost-button" onClick={() => void load()}>Mostrar saída completa</button>}
    {error && <p role="alert">{error}</p>}
  </>
}

/** A paired line with the words that changed on a stronger background; each piece is keyed by where it starts. */
function words(pieces: NonNullable<ToolDiff['lines'][number]['words']>) {
  let at = 0
  return pieces.map(w => {
    const start = at
    at += w.text.length
    return w.changed ? <span key={start} className="diff-word">{w.text}</span> : w.text
  })
}

/** The lines an edit added and removed, under the file name and "+N −M". */
export function DiffCard({ diff, verb, name }: { diff: ToolDiff; verb: string; name: string }) {
  let before = 0, after = 0
  return <div className="diff-card">
    <div className="diff-head"><Icon name="edit"/><span>{verb}</span><strong title={diff.path}>{name}</strong>
      <span className="diff-count">{diff.replaced ? <>conteúdo novo <span className="diff-added">+{diff.added}</span></>
        : <><span className="diff-added">+{diff.added}</span> <span className="diff-removed">−{diff.removed}</span></>}</span></div>
    <div className="diff-body">{diff.lines.map(line => {
      // Old and new line counters key each line.
      if (line.kind !== '+') before++
      if (line.kind !== '-') after++
      return <div key={`${before}:${after}`} className={`diff-line${line.kind === '+' ? ' added' : line.kind === '-' ? ' removed' : ''}`}>
        <span className="diff-mark">{line.kind}</span><span>{line.words ? words(line.words) : line.text || ' '}</span></div>
    })}</div>
  </div>
}

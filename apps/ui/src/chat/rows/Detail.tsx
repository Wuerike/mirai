import { Button } from '../../ui'
import {useLocale} from '../../settings/locale'
import { t } from '../../settings/text'
import { useContext, useEffect, useMemo, useState } from 'react'
import { command, type Target } from '@mirai/contracts'
import { Icon } from '../../Icon'
import { ansiSpans } from '../ansi'
import type { ToolDiff } from '../diff'
import { ModePicker, useDiffMode,useWordWrap } from '../../diff/Mode'
import { TabViewContext } from '../../tabs/tabViewState'
import { PatchView } from '../../diff/PatchView'
import { resourceToolOutput, type ToolItem } from '../labels'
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
    <Ansi text={'name' in item?resourceToolOutput(item.name,full?.output??item.output??''):full?.output??item.output??''}/>
    {full?.cut && <p className="tool-note">{t('outputTruncatedAt1Mb')}</p>}
    {'truncated' in item && item.truncated && !full && <Button size="xs" variant="ghost" onClick={() => void load()}>{t('showFullOutput')}</Button>}
    {error && <p role="alert">{error}</p>}
  </>
}

/** The lines an edit added and removed, under the file name and "+N −M". */
export function DiffCard({ item, verb, name }: { item: ToolItem; verb: string; name: string }) {
  const {wrap,onKeyDownCapture}=useWordWrap(useContext(TabViewContext),"wrap:"+item.itemId)
  const mode=useDiffMode(),language=useLocale()
  const [diff,setDiff]=useState<ToolDiff>()
  const [failed,setFailed]=useState(false)
  useEffect(()=>{
    const worker=new Worker(new URL('../diff.worker.ts',import.meta.url),{type:'module'})
    setFailed(false)
    setDiff(undefined)
    worker.onmessage=({data}:{data:ToolDiff})=>{setDiff(data);worker.terminate()}
    worker.onerror=()=>{setFailed(true);worker.terminate()}
    worker.postMessage({item,language})
    return ()=>worker.terminate()
  },[item,language])
  if(failed)return <p role="alert">{t('diffCalculationFailed')}</p>
  if(!diff)return <p role="status">{t('loadingDiff')}</p>
  // biome-ignore lint/a11y/noStaticElementInteractions: the card handles keys from its focusable diff and mode buttons.
  return <div className="diff-card" data-wrap={wrap} onKeyDownCapture={onKeyDownCapture}>
    <div className="diff-head"><Icon name="edit"/><span>{verb}</span><strong title={diff.path}>{name}</strong>
      <span className="diff-count">{diff.replaced ? <>{t('newContent')} <span className="diff-added">+{diff.added}</span></>
        : <><span className="diff-added">+{diff.added}</span> <span className="diff-removed">−{diff.removed}</span></>}</span></div>
    {diff.blocks.length ? <><div className="diff-card-controls"><ModePicker mode={mode}/></div>
      <PatchView blocks={diff.blocks} mode={mode} wrap={wrap}/></> : <p className="tool-note">{t('noTextChanges')}</p>}
  </div>
}

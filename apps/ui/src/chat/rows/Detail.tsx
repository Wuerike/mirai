import { Button,Recovery } from '../../ui'
import {useLocale} from '../../settings/locale'
import { t } from '../../settings/text'
import { useContext, useEffect, useMemo, useState,useLayoutEffect,useRef } from 'react'
import { type Target } from '@mirai/contracts'
import { Icon } from '../../Icon'
import { ansiSpans } from '../ansi'
import type { ToolDiff } from '../diff'
import { ModePicker, useDiffMode,useDiffModeIssue,useWordWrap } from '../../diff/Mode'
import { TabViewContext } from '../../tabs/tabViewState'
import { PatchView } from '../../diff/PatchView'
import { resourceToolOutput, type ToolItem } from '../labels'
import type { OrphanItem } from '../timeline'
import {classify,type ActionReport} from '../../tabs/tabRecovery'
import {DiffIssue} from '../../diff/DiffIssue'
import {ToolIssue} from './ToolIssue'
import {checkedToolDiff,readToolOutput,toolFailure} from './toolRecovery'

/** Output with its terminal colors, and `\r` redraws reduced to the last state. */
function Ansi({ text }: { text: string }) {
  const spans = useMemo(() => ansiSpans(text), [text])
  let at = 0
  return <pre className="tool-pre" tabIndex={-1}>{spans.map(s => {
    const start = at
    at += s.text.length
    return s.style ? <span key={start} style={s.style}>{s.text}</span> : s.text
  })}</pre>
}

/** A tool's output, first 4.000 characters, colored as in the terminal, with the whole of it on request. */
export function CommandOutput({ item, target }: { item: ToolItem | OrphanItem; target: Target }) {
  const [full, setFull] = useState<{ output: string; cut: boolean }>()
  const [issue,setIssue]=useState<ActionReport>()
  const [busy,setBusy]=useState(false)
  const owner=useRef<HTMLDivElement>(null)
  const focus=useRef(false)
  const truncated='truncated' in item&&item.truncated
  useLayoutEffect(()=>{
    if(!focus.current||busy)return
    focus.current=false
    if(!issue&&document.activeElement===document.body)owner.current?.querySelector<HTMLElement>('pre')?.focus({preventScroll:true})
  })
  async function load(){
    if(busy)return
    setBusy(true)
    focus.current=true
    try{
      setFull(await readToolOutput(request=>window.mirai!.command(request),target,item))
      setIssue(undefined)
    }catch(error){setIssue(toolFailure('chat.output',classify(error),issue))}
    finally{setBusy(false)}
  }
  if(!item.output&&!truncated&&!full)return null
  const output=full?.output??item.output??''
  return <div className="tool-output" data-full={!!full} data-cut={!!full?.cut} ref={owner}>
    {output&&<Ansi text={'name' in item?resourceToolOutput(item.name,output):output}/>}
    {full?.cut&&<p role="status" className="tool-note">{t('outputTruncatedAt1Mb')}</p>}
    {truncated&&!full&&<Button data-full-output="" size="xs" variant="ghost" aria-disabled={busy}
      aria-busy={busy} onClick={()=>void load()}>{t(busy?'loading':'showFullOutput')}</Button>}
    {issue&&<Recovery><ToolIssue issue={issue} recover={()=>void load()} busy={busy}/></Recovery>}
  </div>
}

/** The lines an edit added and removed, under the file name and "+N −M". */
export function DiffCard({ item, verb, name }: { item: ToolItem; verb: string; name: string }) {
  const {wrap,onKeyDownCapture}=useWordWrap(useContext(TabViewContext),"wrap:"+item.itemId)
  const mode=useDiffMode(),language=useLocale()
  const preference=useDiffModeIssue()
  const [diff,setDiff]=useState<ToolDiff>()
  const [issue,setIssue]=useState<ActionReport>()
  const [attempt,retry]=useState(0)
  const owner=useRef<HTMLDivElement>(null)
  const focus=useRef(false)
  useLayoutEffect(()=>{
    if(!focus.current||!diff&&!issue)return
    focus.current=false
    if(document.activeElement===document.body)owner.current?.querySelector<HTMLElement>('.tool-issue button,.patch-layout,button')?.focus({preventScroll:true})
  })
  useEffect(()=>{
    let worker:Worker|undefined
    let live=true
    setDiff(undefined)
    setIssue(undefined)
    const timer=setTimeout(()=>fail('ETIMEDOUT'),20000)
    function stop(){
      live=false
      clearTimeout(timer)
      worker?.terminate()
    }
    function fail(cause:string){
      if(!live)return
      stop()
      const report=toolFailure('tool.diff',cause)
      report.attempts=Array(Math.min(attempt+1,9)).fill(report.attempts[0])
      setIssue(report)
    }
    try{
      worker=new Worker(new URL('../diff.worker.ts',import.meta.url),{type:'module'})
      worker.onmessage=({data})=>{
        if(!live)return
        try{
          setDiff(checkedToolDiff(data,item))
          stop()
        }catch(error){fail(classify(error))}
      }
      worker.onerror=event=>{event.preventDefault();fail('unknown')}
      worker.onmessageerror=()=>fail('invalidResponse')
      worker.postMessage({item,language})
    }catch(error){fail(classify(error))}
    return stop
  },[item,language,attempt])
  if(issue)return <div ref={owner}>
    <ToolIssue issue={issue} recover={()=>{focus.current=true;setIssue(undefined);retry(attempt+1)}}/>
    <details><summary>{t('toolEditInput')}</summary><pre className="tool-pre">{JSON.stringify(item.input,null,2)}</pre></details>
  </div>
  if(!diff)return <p role="status">{t('loadingDiff')}</p>
  // biome-ignore lint/a11y/noStaticElementInteractions: the card handles keys from its focusable diff and mode buttons.
  return <div ref={owner} className="diff-card" data-wrap={wrap} onKeyDownCapture={onKeyDownCapture}>
    <div className="diff-head"><Icon name="edit"/><span>{verb}</span><strong title={diff.path}>{name}</strong>
      <span className="diff-count">{diff.replaced ? <>{t('newContent')} <span className="diff-added">+{diff.added}</span></>
        : <><span className="diff-added">+{diff.added}</span> <span className="diff-removed">−{diff.removed}</span></>}</span></div>
    {diff.replaced&&<p role="status" className="tool-note">{t('toolPreviousMissing')}</p>}
    {preference&&<DiffIssue {...preference}/>}
    {diff.blocks.length ? <><div className="diff-card-controls"><ModePicker mode={mode}/></div>
      <PatchView blocks={diff.blocks} mode={mode} wrap={wrap}/></> : !diff.replaced&&<p className="tool-note">{t('noTextChanges')}</p>}
  </div>
}

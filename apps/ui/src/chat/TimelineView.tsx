import { Button } from '../ui'
import { flushSync } from 'react-dom'
import { useContentFind } from '../ContentFind'
import {useLocale} from '../settings/locale'
import { t } from '../settings/text'
import {providerNames} from '@mirai/contracts'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { defaultRangeExtractor, useVirtualizer, type VirtualItem } from '@tanstack/react-virtual'
import type { Event, Target } from '@mirai/contracts'
import { Icon } from '../Icon'
import { Markdown } from './Markdown'
import { projectTimeline, type Row, type ToolCalls } from './timeline'
import { OrphanRow, ToolRow } from './rows/ToolRow'
import { SubagentRow } from './rows/Subagent'
import { TurnFold, WorkGroup } from './rows/Folds'
import { Thinking, Working } from './rows/Activity'
import { Receipt } from './RequestCard'
import { HandoffSummaryReceipt } from './HandoffStatus'
import { UserMessage } from './UserMessage'
import { iso,moment } from '../ui/format'
import {Details} from '../tabs/TabRecoveryNotice'
import {timelineReport,turnGuidance} from './timelineRecovery'

export interface MarkdownActions {
  outgoing?:(event:Event)=>ReactNode
  commands?:import('./BlockActions').BlockCommands; languages?: string[]; runCommand?: (content: string, intent: 'review' | 'execute') => Promise<void>; onFile: (href: string, worktreeId?:string) => Promise<void>
}

/** Where the person left each conversation, kept while the window lives. */
const positions = new Map<string, { offset: number; end: boolean; measurements: VirtualItem[]; expanded: Set<string> }>()
const followPx = 48


export function TurnEnd({row,review}:{row:Extract<Row,{kind:'turnEnd'}>;review?:()=>void}){
  const [details,show]=useState(false)
  const stopped=row.status==='interrupted'
  const cause=stopped?'interrupted':row.resetsAt?'turnQuotaExhausted':row.cause??'unknown'
  const limit=cause==='turnQuotaExhausted'
  return <div className={stopped?'turn-end':'turn-end failed'} data-state={stopped?'interrupted':limit?'limit':'failed'} data-cause={cause} data-density="compact">
    <p role="status" aria-atomic="true">
      <strong>{!stopped&&<Icon name={limit?'alert':'errorOctagon'}/>}{t(stopped?'interrupted':limit?'timelineLimit':'turnFailed')}</strong>{' '}
      {row.resetsAt&&!stopped?<>{t('timelineReset')} <time dateTime={iso(row.resetsAt)}>{moment(row.resetsAt)}</time></>:t(turnGuidance(cause))}
    </p>
    <div className="actions">
      {review&&<Button size="sm" data-turn-review="" onClick={review}>{t('timelineReview')}</Button>}
      {!stopped&&<Button variant="ghost" size="sm" data-turn-details="" onClick={()=>show(true)}>{t('tabDetails')}</Button>}
    </div>
    {details&&<Details issue={timelineReport('turn.completed',cause)} close={()=>show(false)}/>}
  </div>
}

interface RowContext { review?:()=>void; expanded:ReadonlySet<string>; cwd: string; target: Target; markdown: MarkdownActions; toggle: (key: string) => void }

function renderRow(row: Row, context: RowContext): ReactNode {
  const { cwd, target, markdown, toggle } = context
  switch (row.kind) {
    case 'history': return <HandoffSummaryReceipt receipt={row.receipt}/>
    case 'outgoing': return markdown.outgoing?.(row.event)
    case 'user': return <UserMessage review={context.review} handoff={row.handoff} event={row.event} target={target}/>
    case 'text': {
      const provider = row.item.provider ?? 'claude'
      return <div className="assistant-bubble">
        <small className="assistant-author" data-provider={provider}>{providerNames[provider]}</small>
        <Markdown messageKey={JSON.stringify([target.conversationId,row.key])} text={row.item.text} streaming={row.item.streaming} {...markdown}/>
      </div>
    }
    case 'thinking': return <Thinking item={row.item} live={row.live}/>
    case 'tool': return row.subagent ? <SubagentRow row={{ ...row, subagent: row.subagent }} cwd={cwd} toggle={toggle} render={member => renderRow(member, context)}/>
      : <ToolRow open={context.expanded.has(row.key)} toggle={()=>toggle(row.key)} item={row.item} cwd={cwd} target={target} onFile={markdown.onFile}/>
    case 'orphan': return <OrphanRow item={row.item} target={target}/>
    case 'receipt': return <Receipt event={row.event} cwd={cwd}/>
    case 'group': return <WorkGroup row={row} toggle={toggle} render={member => renderRow(member, context)}/>
    case 'fold': return <TurnFold row={row} toggle={toggle}/>
    case 'turnEnd': return <TurnEnd row={row} review={context.review}/>
    case 'working': return <Working startedAt={row.startedAt}/>
    default: return null
  }
}

function useExpanded(initial?: Set<string>) {
  const [expanded, setExpanded] = useState<Set<string>>(() => initial ?? new Set())
  const toggle = (key: string) => setExpanded(current => {
    const next = new Set(current)
    if (!next.delete(key)) next.add(key)
    return next
  })
  return [expanded, toggle] as const
}

const project = (events: Event[], toolCalls: ToolCalls, expanded: ReadonlySet<string>) => projectTimeline(events, { toolCalls, expanded })

/** A finished conversation drawn whole, for "Conversas anteriores". */
export function PastTimeline({ events, cwd, target, toolCalls = 'collapsed', markdown }: {
  events: Event[]; cwd: string; target: Target; toolCalls?: ToolCalls; markdown: MarkdownActions
}) {
  const [expanded, toggle] = useExpanded()
  const language=useLocale()
  // biome-ignore lint/correctness/useExhaustiveDependencies: derived tool summaries use the selected language.
  const rows = useMemo(() => project(events, toolCalls, expanded), [events, toolCalls, expanded, language])
  return <div className="past-timeline">{rows.map(row => <div key={row.key} className={`timeline-row ${row.kind}`}>{renderRow(row, { cwd, target, markdown, toggle, expanded })}</div>)}</div>
}

/** The conversation as a virtualized list that follows its end while the person is within 48 px of it. */
export function Timeline({ conversation, review, events, cwd, target, toolCalls = 'collapsed', markdown, empty }: {
  conversation: string; review?:()=>void; events: Event[]; cwd: string; target: Target; toolCalls?: ToolCalls; markdown: MarkdownActions; empty?: ReactNode
}) {
  const saved = positions.get(conversation)
  const [expanded, toggle] = useExpanded(saved?.expanded)
  const language=useLocale()
  // biome-ignore lint/correctness/useExhaustiveDependencies: derived tool summaries use the selected language.
  const rows = useMemo(() => project(events, toolCalls, expanded), [events, toolCalls, expanded, language])
  const scroll = useRef<HTMLDivElement>(null)
  const frame=useRef<HTMLDivElement>(null)
  const [searchRows,setSearchRows]=useState(0)
  const find=useContentFind(scroll,frame,true,searchRows>=rows.length)
  const searching=find.open&&!!find.query
  useEffect(()=>{
    if(!searching){setSearchRows(0);return}
    if(searchRows>=rows.length)return
    const frame=requestAnimationFrame(()=>setSearchRows(current=>Math.min(rows.length,current+48)))
    return ()=>cancelAnimationFrame(frame)
  },[searching,searchRows,rows.length])
  const [selecting,setSelecting]=useState(false)
  const virtualizer = useVirtualizer({
    count: rows.length, getScrollElement: () => scroll.current, estimateSize: () => 40, getItemKey: index => rows[index]?.key ?? index,
    overscan: 6, paddingStart: 22, paddingEnd: 16, anchorTo: 'end', followOnAppend: true, scrollEndThreshold: followPx,
    initialMeasurementsCache: saved?.measurements, initialOffset: saved && !saved.end ? saved.offset : undefined,
    // The last row stays mounted so the working timer and the newest text keep their size.
    rangeExtractor: range => {
      if(selecting)return Array.from({length:range.count},(_,i)=>i)
      if(searching&&searchRows)return [...new Set([...Array.from({length:searchRows},(_,i)=>i),...defaultRangeExtractor(range),range.count-1])].sort((a,b)=>a-b).filter(index=>index>=0&&index<range.count)
      const indexes = defaultRangeExtractor(range)
      return range.count && !indexes.includes(range.count - 1) ? [...indexes, range.count - 1] : indexes
    },
  })
  const far = virtualizer.getDistanceFromEnd() > followPx
  // The virtualizer keeps the end through rows that grow or arrive; a viewport that shrinks (queue cards, composer lines) is followed here.
  const following = useRef(!saved || saved.end)
  useEffect(() => {
    const el = scroll.current
    if (!el) return
    const track = () => { following.current = el.scrollHeight - el.scrollTop - el.clientHeight <= followPx }
    const observer = new ResizeObserver(() => { if (following.current) el.scrollTop = el.scrollHeight })
    observer.observe(el)
    el.addEventListener('scroll', track, { passive: true })
    return () => { observer.disconnect(); el.removeEventListener('scroll', track) }
  }, [])
  const latest = useRef({ virtualizer, expanded })
  latest.current = { virtualizer, expanded }
  useEffect(() => {
    if (!saved || saved.end) latest.current.virtualizer.scrollToEnd()
    return () => {
      const { virtualizer, expanded } = latest.current
      positions.set(conversation, { offset: virtualizer.scrollOffset ?? 0, end: following.current,
        measurements: virtualizer.takeSnapshot(), expanded })
    }
  }, [conversation, saved])

  // Rows that arrived while the person read above get a "NOVO" divider; their next message clears it.
  const [fresh, setFresh] = useState<string>()
  const seen = useRef(rows.length)
  useEffect(() => {
    const added = rows.slice(seen.current)
    seen.current = rows.length
    if (added.some(row => row.kind === 'user')) setFresh(undefined)
    else if (added.length && far) setFresh(current => current ?? added[0].key)
  }, [rows, far])

  useEffect(()=>{
    function select(event:KeyboardEvent){
      const target=event.target
      if(!(target instanceof Element)||target.closest('input,textarea,[contenteditable=true],.monaco-editor,dialog,[popover]:popover-open'))return
      if(target.closest('.workspace-pane-content')!==frame.current?.closest('.workspace-pane-content'))return
      if(!(event.ctrlKey||event.metaKey)||event.altKey||event.shiftKey||event.key.toLowerCase()!=='a')return
      event.preventDefault();event.stopImmediatePropagation()
      flushSync(()=>setSelecting(true))
      const content=scroll.current
      if(content){
        const range=document.createRange()
        range.selectNodeContents(content)
        const selection=window.getSelection()
        selection?.removeAllRanges();selection?.addRange(range)
      }
    }
    function clear(){
      const selection=window.getSelection()
      if(!selection?.rangeCount||selection.isCollapsed||!scroll.current?.contains(selection.anchorNode))setSelecting(false)
    }
    window.addEventListener('keydown',select,true)
    document.addEventListener('selectionchange',clear)
    return ()=>{window.removeEventListener('keydown',select,true);document.removeEventListener('selectionchange',clear)}
  },[])
  const items = virtualizer.getVirtualItems()
  return <div className="timeline-frame" ref={frame} tabIndex={-1}>
    {find.bar}
    <div className="history-scroll" ref={scroll}>
      {rows.length ? <div className="timeline" style={{ height: virtualizer.getTotalSize() }} role="log" aria-label={t('messages')}>
        {items.map(item => {
          const row = rows[item.index]
          return <div key={item.key} data-index={item.index} ref={virtualizer.measureElement} className={`timeline-row ${row.kind}`}
            style={{ transform: `translateY(${item.start}px)` }}>
            {row.key === fresh && <div className="new-divider"><span>{t('newMessages')}</span></div>}
            {renderRow(row, { cwd, target, markdown, toggle, expanded, review })}
          </div>
        })}
      </div> : empty}
    </div>
    {far && !!rows.length && <Button variant="overlay" data-jump-end size="sm" onClick={() => virtualizer.scrollToEnd()}>{t('goToEnd')}<Icon name="chevron"/></Button>}
  </div>
}

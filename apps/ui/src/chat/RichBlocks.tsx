import {BlockIssue} from './BlockIssue'
import {blockFailure} from './blockRecovery'
import {MarkdownIssue} from '../files/MarkdownIssue'
import { Button } from '../ui'
import { TabViewContext, readTabView, writeTabView } from '../tabs/tabViewState'
import { useAppearance,colorOf } from '../settings/appearance'
import { t } from '../settings/text'
import { useContext, useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import type { Options } from 'react-markdown'

type PluggableList = NonNullable<Options['remarkPlugins']>

let diagrams = 0

type Palette=ReturnType<typeof useAppearance>
type DocumentBlock={tab:string;pos:number|undefined}
const drawings=new Map<string,string>()
let initialized:Palette|undefined

async function draw(code:string,palette:Palette) {
  const {default:mermaid}=await import('mermaid')
  if(initialized!==palette) {
    mermaid.initialize({ startOnLoad: false, theme: 'base', themeVariables:{darkMode:palette.preset!=='light',background:colorOf('--canvas'),primaryColor:colorOf('--raised'),primaryTextColor:colorOf('--text'),primaryBorderColor:colorOf('--accent'),lineColor:colorOf('--muted')}, securityLevel: 'strict', suppressErrorRendering: true })
    initialized=palette
  }
  return (await mermaid.render(`mirai-diagram-${++diagrams}`,code)).svg
}

// Publish blocks mounted together in one React update so the document only reflows once.
type Pending={drawing:Promise<string>;publish:(svg:string|null)=>void}
const batches=new Map<string,Pending[]>()
function enqueue(tab:string,item:Pending) {
  const batch=batches.get(tab)
  if(batch) {batch.push(item);return}
  const items=[item]
  batches.set(tab,items)
  queueMicrotask(async()=>{
    batches.delete(tab)
    const results=await Promise.allSettled(items.map(item=>item.drawing))
    results.forEach((result,i)=>{items[i].publish(result.status==='fulfilled' ? result.value : null)})
  })
}

export function Mermaid({ code, fallback, onEdit, documentBlock, chatBlock }: {
  code:string;fallback:ReactNode;onEdit?:()=>void;documentBlock?:DocumentBlock;chatBlock?:string
}) {
  const palette=useAppearance()
  // Keep SVG ids distinct for identical diagrams in different blocks.
  const tab=documentBlock?.tab
  const session=useContext(TabViewContext)
  const key=documentBlock ? JSON.stringify([tab,documentBlock.pos,palette,code])
    : session && chatBlock ? JSON.stringify(['chat',session,chatBlock,palette,code]) : undefined
  const cached=key && drawings.get(key)
  const [result,setResult]=useState<{code:string;palette:Palette;svg:string|null}>()
  const svg=cached || (result?.code===code && result.palette===palette ? result.svg : undefined)
  const [showCode,setShowCode]=useState(false)
  useEffect(()=>{
    if(svg!==undefined) return
    let live=true
    const drawing=draw(code,palette)
    function publish(value:string|null) {
      if(!live) return
      if(key && value) {
        drawings.set(key,value)
        if(drawings.size>48) drawings.delete(drawings.keys().next().value!)
      }
      setResult({code,palette,svg:value})
    }
    if(tab!==undefined) enqueue(tab,{drawing,publish})
    else void drawing.then(publish,()=>publish(null))
    return ()=>{live=false}
  },[code,palette,key,tab,svg])
  const mount=useCallback((el:HTMLElement|null)=>{
    if(!el || !svg)return
    // Mermaid sanitizes the markup in strict mode. Keep the same DOM across chat reflows.
    el.innerHTML=svg
    if(tab!==undefined || !CSS.supports('transform','scale(calc(100cqi / 1px))'))return
    const graph=el.querySelector('svg')
    const box=graph?.viewBox.baseVal
    if(!graph || !box || !box.width || !box.height || graph.getAttribute('width')!=='100%')return
    // Keep foreignObject text at its original layout size. Scale the complete drawing
    // while the frame reserves the correct height for the virtualized timeline.
    const frame=document.createElement('div')
    frame.className='mermaid-frame'
    frame.style.maxWidth=graph.style.maxWidth || box.width+'px'
    frame.style.aspectRatio=box.width+' / '+box.height
    graph.replaceWith(frame)
    frame.append(graph)
    graph.style.maxWidth='none'
    graph.style.width=box.width+'px'
    graph.style.height=box.height+'px'
    graph.style.transform='translateZ(0) scale(calc(100cqi / '+box.width+'px))'
  },[svg,tab])
  if(svg===null&&documentBlock&&onEdit)return <MarkdownIssue operation="markdown.diagram" cause="unknown"
    recover={()=>setResult(undefined)} source={onEdit}/>
  if(svg===null)return <>{!documentBlock&&fallback}<BlockIssue issue={blockFailure('markdown.diagram','unknown')}
    recover={()=>setResult(undefined)}/></>
  const Diagram=onEdit?'button':'div'
  return <div className="mermaid-block">
    <Button size="xs" variant="ghost" onMouseDown={onEdit?event=>event.preventDefault():undefined} onClick={onEdit ?? (() => setShowCode(!showCode))}>{showCode ? t('viewDiagram') : t('viewCode')}</Button>
    {/* mermaid's strict security level sanitizes the SVG it returns. */}
    {showCode || !svg ? fallback : <Diagram className="mermaid-diagram"
      {...onEdit?{type:'button' as const,onClick:onEdit,onMouseDown:(event:React.MouseEvent)=>event.preventDefault()}:{role:'img'}} aria-label={t('diagram')}
      ref={mount}/>}
  </div>
}

/**
 * HTML from Claude, rendered only inside an isolated frame: scripts run, but with no network,
 * no access to Mirai, no forms and no navigation.
 */
// SPEC_DEVIATION: design says `<iframe srcdoc>`; a srcdoc frame inherits Mirai's CSP (script-src 'self'), so its scripts never ran.
// The frame loads `sandbox.html` (its own CSP: default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:)
// and receives the HTML by postMessage. Still `sandbox="allow-scripts"` without `allow-same-origin`.
export function HtmlPreview({ code, tab }: { code: string; tab?:string }) {
  const frame=useRef<HTMLIFrameElement>(null)
  const [failed,fail]=useState(false)
  useLayoutEffect(()=>{
    if(tab||failed)return
    const timer=setTimeout(()=>fail(true),8000)
    function loaded(event:MessageEvent){
      if(event.source===frame.current?.contentWindow&&event.origin==='null'&&event.data?.previewLoaded===true)
        clearTimeout(timer)
    }
    window.addEventListener('message',loaded)
    return ()=>{clearTimeout(timer);window.removeEventListener('message',loaded)}
  },[tab,failed])
  useEffect(()=>{
    if(!tab)return
    const remember=(event:MessageEvent)=>{
      if(event.source!==frame.current?.contentWindow || event.origin!=='null')return
      const {position} = event.data ?? {}
      if(Array.isArray(position) && position.length===2 && position.every(value=>typeof value==='number' && Number.isFinite(value)))
        writeTabView(tab,'html',position)
    }
    window.addEventListener('message',remember)
    return ()=>window.removeEventListener('message',remember)
  },[tab])
  if(!tab&&failed)return <>
    <pre><code>{code}</code></pre>
    <BlockIssue issue={blockFailure('markdown.html','ETIMEDOUT')} recover={()=>fail(false)}/>
  </>
  return <iframe ref={frame} className="html-preview" title={t('htmlPreview')} sandbox="allow-scripts" src="sandbox.html"
    onLoad={event=>event.currentTarget.contentWindow?.postMessage(tab ? {code,scroll:true,position:readTabView(tab,'html')} : code, '*')}/>
}

/** remark-math and rehype-katex, once a block with a "$" asked for them. */
let math: { remark: PluggableList; rehype: PluggableList } | undefined
let loading: Promise<void> | undefined

export function useMath(needed: boolean) {
  const [, setReady] = useState(!!math)
  const [failed,fail]=useState(false)
  useEffect(() => {
    if (!needed || math || failed) return
    let live = true
    loading ??= import('./math').then(m => { math = { remark: [m.remarkMath], rehype: [m.rehypeKatex] } })
    void loading.then(() => { if (live) setReady(true) }, () => { loading = undefined; if(live)fail(true) })
    return () => { live = false }
  }, [needed,failed])
  return {math:needed?math:undefined,notice:needed&&!math&&failed?
    <BlockIssue issue={blockFailure('markdown.math','unavailable')} recover={()=>fail(false)}/>:null}
}

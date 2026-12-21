import { readTabView, writeTabView } from '../tabs/tabViewState'
import { useAppearance,colorOf } from '../settings/appearance'
import { t } from '../settings/text'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { Options } from 'react-markdown'

type PluggableList = NonNullable<Options['remarkPlugins']>

let diagrams = 0

/** A mermaid block drawn as a diagram, with its code on request; mermaid loads only when the first one appears. */
export function Mermaid({ code, fallback, onEdit }: { code: string; fallback: ReactNode; onEdit?: () => void }) {
  const palette=useAppearance()
  const [svg, setSvg] = useState<string>()
  const [failed, setFailed] = useState(false)
  const [showCode, setShowCode] = useState(false)
  useEffect(() => {
    let live = true
    setFailed(false)
    void import('mermaid').then(async ({ default: mermaid }) => {
      mermaid.initialize({ startOnLoad: false, theme: 'base', themeVariables:{darkMode:palette.preset!=='light',background:colorOf('--canvas'),primaryColor:colorOf('--raised'),primaryTextColor:colorOf('--text'),primaryBorderColor:colorOf('--accent'),lineColor:colorOf('--muted')}, securityLevel: 'strict', suppressErrorRendering: true })
      const { svg } = await mermaid.render(`mirai-diagram-${++diagrams}`, code)
      if (live) setSvg(svg)
    }).catch(() => { if (live) setFailed(true) })
    return () => { live = false }
  }, [code,palette])
  if (failed) return <>{fallback}<p className="rich-note" role="alert">{t('invalidDiagram')}</p></>
  return <div className="mermaid-block">
    <button type="button" className="ghost-button" onClick={onEdit ?? (() => setShowCode(!showCode))}>{showCode ? t('viewDiagram') : t('viewCode')}</button>
    {/* mermaid's strict security level sanitizes the SVG it returns. */}
    {showCode || !svg ? fallback : <div className="mermaid-diagram" onClick={onEdit} role="img" aria-label={t('diagram')}
      ref={el => { if (el && el.innerHTML !== svg) el.innerHTML = svg }}/>}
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
  return <iframe ref={frame} className="html-preview" title={t('htmlPreview')} sandbox="allow-scripts" src="sandbox.html"
    onLoad={event=>event.currentTarget.contentWindow?.postMessage(tab ? {code,scroll:true,position:readTabView(tab,'html')} : code, '*')}/>
}

/** remark-math and rehype-katex, once a block with a "$" asked for them. */
let math: { remark: PluggableList; rehype: PluggableList } | undefined
let loading: Promise<void> | undefined

export function useMath(needed: boolean) {
  const [, setReady] = useState(!!math)
  useEffect(() => {
    if (!needed || math) return
    let live = true
    loading ??= import('./math').then(m => { math = { remark: [m.remarkMath], rehype: [m.rehypeKatex] } })
    void loading.then(() => { if (live) setReady(true) }, () => { loading = undefined })
    return () => { live = false }
  }, [needed])
  return needed ? math : undefined
}

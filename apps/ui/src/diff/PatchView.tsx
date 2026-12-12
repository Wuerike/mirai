import {useLocale} from '../settings/locale'
import { t } from '../settings/text'
import { useMemo, useRef,type CSSProperties } from 'react'
import { projectPatch, type DiffCell, type DiffMode, type PatchBlock } from '../chat/diff'

function Line({cell,mode}:{cell:DiffCell|null;mode:DiffMode}) {
  if (!cell) return <div className="patch-line patch-blank" aria-hidden="true"/>
  let at=0
  return <div className={`patch-line ${cell.kind==='+'?'added':cell.kind==='-'?'removed':''}`}>
    {(mode==='unified' || cell.oldNumber!==undefined) && <span className="patch-number" data-number={cell.oldNumber}/>}
    {(mode==='unified' || cell.oldNumber===undefined) && <span className="patch-number" data-number={cell.newNumber}/>}
    <span className="diff-mark" aria-hidden="true">{cell.kind}</span>
    <span className="patch-code">{cell.words ? cell.words.map(word=>{
      const start=at
      at+=word.text.length
      return word.changed ? <span key={start} className="diff-word">{word.text}</span> : word.text
    }) : cell.text}</span>{cell.noNewline && <span className="patch-eol">{t("Sem nova linha no final")}</span>}
  </div>
}

/** Both panes share row boundaries and vertical position. Each can scroll to the end of its longest line. */
export function PatchView({blocks,mode,wrap}:{blocks:PatchBlock[];mode:DiffMode;wrap:boolean}) {
  const language=useLocale()
  // biome-ignore lint/correctness/useExhaustiveDependencies: gaps are described in the selected language.
  const rows=useMemo(()=>projectPatch(blocks,mode),[blocks,mode,language])
  const panes=useRef<(HTMLDivElement|null)[]>([])
  // biome-ignore lint/a11y/noNoninteractiveTabindex: this scroll region accepts keyboard scrolling and the configurable wrap command.
  return <section className={`patch-layout ${mode}${wrap?' wrapped':''}`} tabIndex={0} aria-label={t("Linhas do diff")}
    style={{'--patch-tracks':rows.length+1} as CSSProperties}>
    {(mode==='split'?['Original',t("Modificado")]:[t("Patch unificado")]).map((label,column)=>
      <section className="patch-column" aria-label={label} key={label}>
        {mode==='split' && <div className="patch-label">{label}</div>}
        <div className="patch-pane" ref={el=>{panes.current[column]=el}}
          onScroll={event=>{
            const other=panes.current[1-column]
            if(other && other.scrollTop!==event.currentTarget.scrollTop)other.scrollTop=event.currentTarget.scrollTop
          }}>
          {rows.map((row,index)=>row.kind==='line' ?
            // biome-ignore lint/suspicious/noArrayIndexKey: immutable patch rows have a stable offset within this projection.
            <Line key={index} cell={row.cells[column]} mode={mode}/> :
            // biome-ignore lint/suspicious/noArrayIndexKey: metadata and gaps can repeat verbatim.
            <div key={index} className={'patch-'+row.kind}>{row.text}</div>)}
        </div>
      </section>)}
  </section>
}

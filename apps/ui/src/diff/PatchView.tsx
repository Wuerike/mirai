import { restoreTabScroll, saveTabScroll } from '../tabs/tabViewState'
import {useLocale} from '../settings/locale'
import { t } from '../settings/text'
import { useLayoutEffect, useMemo, useRef,type CSSProperties } from 'react'
import { projectPatch, type DiffCell, type DiffMode, type PatchBlock, type PatchRow } from '../chat/diff'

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
    }) : cell.text}</span>{cell.noNewline && <span className="patch-eol">{t('noNewlineAtEndOfFile')}</span>}
  </div>
}

// A regular Git patch repeats the same path in three metadata lines. Keep the
// original header in the tooltip and leave unusual headers (renames, modes) intact.
function compactHeaders(rows:PatchRow[], checkout?:'file'|'project') {
  if(!checkout)return rows
  const result:(PatchRow|{kind:'file';text:string;header:string})[]=[]
  for(let i=0;i<rows.length;i++) {
    const row=rows[i]
    if(row.kind!=='meta'){result.push(row);continue}
    const match=/^diff --git a\/(.+) b\/\1$/.exec(row.text)
    if(!match){result.push(row);continue}
    const header=[row.text]
    let status=''
    while(i+1<rows.length) {
      const next=rows[i+1]
      if(next.kind!=='meta')break
      if(next.text.startsWith('new file mode '))status=t('addedFile')
      else if(next.text.startsWith('deleted file mode '))status=t('deletedFile')
      else if(!/^(index [\da-f]+\.\.[\da-f]+|--- |\+\+\+ )/.test(next.text))break
      header.push(next.text)
      i++
    }
    if(checkout==='project') {
      const text=status ? match[1]+' · '+status : match[1]
      result.push({kind:'file',text,header:header.join('\n')})
    }
  }
  return result
}

/** Both panes share row boundaries and vertical position. Each can scroll to the end of its longest line. */
export function PatchView({blocks,mode,wrap,checkout,tab,view="patch"}:{blocks:PatchBlock[];mode:DiffMode;wrap:boolean;checkout?:'file'|'project';tab?:string;view?:string}) {
  const language=useLocale()
  // biome-ignore lint/correctness/useExhaustiveDependencies: gaps are described in the selected language.
  const rows=useMemo(()=>compactHeaders(projectPatch(blocks,mode),checkout),[blocks,mode,language,checkout])
  const panes=useRef<(HTMLDivElement|null)[]>([])
  useLayoutEffect(()=>{
    if(!tab)return
    const mounted=panes.current.slice()
    mounted.forEach((el,column)=>{if(el)restoreTabScroll(el,tab,`${view}-${mode}-${column}`)})
    return ()=>mounted.forEach((el,column)=>{if(el)saveTabScroll(el,tab,`${view}-${mode}-${column}`)})
  },[tab,view,mode])
  // biome-ignore lint/a11y/noNoninteractiveTabindex: this scroll region accepts keyboard scrolling and the configurable wrap command.
  return <section className={`patch-layout ${mode}${wrap?' wrapped':''}`} tabIndex={0} aria-label={t('diffLines')}
    style={{'--patch-tracks':rows.length+1} as CSSProperties}>
    {(mode==='split'?['Original',t('modified')]:[t('unifiedPatch')]).map((label,column)=>
      <section className="patch-column" aria-label={label} key={mode==='split' && column===0 ? 'original' : 'modified'}>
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
            <div key={index} className={'patch-'+row.kind} title={row.kind==='file'?row.header:undefined}>{row.text}</div>)}
        </div>
      </section>)}
  </section>
}

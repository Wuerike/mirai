import type {EditorHandle} from './editorTypes'
import { readTabView, useTabScroll, writeTabView } from '../tabs/tabViewState'
import { shortcut } from '../settings/keyboard'
import {locale} from '../settings/locale'
import { t } from '../settings/text'
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useVirtualizer } from '@tanstack/react-virtual'
import { command, tabKey, type WorkspaceTab } from '@mirai/contracts'
import { errorText } from '../ui/useAction'

const CodeEditor=lazy(()=>import('./CodeEditor'))

type FileTab = Extract<WorkspaceTab,{kind:'file'}>
type Column = {name:string;type:string}
type Result = {columns:Column[];rows:unknown[][];more:boolean;elapsed:number;schema?:Column[]}

const DEFAULT_SQL='SELECT * FROM data LIMIT 1000'
const queries=new Map<string,string>()
const numeric=/^(?:U?(?:TINY|SMALL|BIG|HUGE)?INT(?:EGER)?|DOUBLE|FLOAT|REAL|DECIMAL.*|NUMERIC.*)$/
const ROW_HEIGHT=26

function cellText(value:unknown) {
  if(value===null || value===undefined) return null
  return typeof value==='object' ? JSON.stringify(value) : String(value)
}

/** The rows of a query in a grid that draws only the rows on screen. */
function Grid({result,tab}:{result:Result;tab:string}) {
  const scroller=useRef<HTMLDivElement>(null)
  const rows=useVirtualizer({count:result.rows.length,getScrollElement:()=>scroller.current,estimateSize:()=>ROW_HEIGHT,overscan:20,
    initialOffset:()=>readTabView<{top:number}>(tab,'query-rows')?.top ?? 0})
  useTabScroll(scroller,tab,'query-rows')
  const widths=useMemo(()=>result.columns.map((column,index)=>{
    let longest=Math.max(column.name.length,column.type.length*0.85)
    for(const row of result.rows.slice(0,200)) longest=Math.max(longest,(cellText(row[index]) ?? 'NULL').length)
    return Math.round(Math.min(420,Math.max(72,longest*7.4+24)))
  }),[result])
  const gutter=Math.max(40,String(result.rows.length).length*8+20)
  const template=`${gutter}px ${widths.map(width=>`${width}px`).join(' ')}`
  return <div className="data-grid" ref={scroller}><table className="data-table" aria-rowcount={result.rows.length+1}>
    <thead><tr className="data-row data-head" style={{gridTemplateColumns:template}}>
      <th className="data-index" aria-label={t('row')}>#</th>
      {result.columns.map(column=><th key={column.name} title={`${column.name} · ${column.type}`}>
        <strong>{column.name}</strong><small>{column.type}</small></th>)}
    </tr></thead>
    <tbody style={{height:rows.getTotalSize()}}>
      {rows.getVirtualItems().map(item=>{
        const row=result.rows[item.index]
        return <tr key={item.key} className="data-row" aria-rowindex={item.index+2}
          style={{gridTemplateColumns:template,transform:`translateY(${item.start}px)`}}>
          <td className="data-index">{item.index+1}</td>
          {result.columns.map((column,index)=>{
            const text=cellText(row[index])
            return <td key={column.name} data-number={numeric.test(column.type) || undefined} title={text ?? 'NULL'}>
              {text===null ? <em>NULL</em> : text}</td>
          })}
        </tr>
      })}
    </tbody>
  </table></div>
}

/** SQL over a CSV, Parquet or JSON file: the file is the table `data`. */
function isDataError(message:string){
  return /parquet|csv (?:error|sniffer)|read_(?:csv|json)|malformed json|io error|enoent|failed to read/i.test(message)
}

export function QueryView({file,dirty}:{file:FileTab;dirty:boolean}) {
  const key=tabKey(file)
  const [sql,setSql]=useState(()=>queries.get(key) ?? DEFAULT_SQL)
  const [result,setResult]=useState<Result>()
  const [schema,setSchema]=useState<Column[]>()
  const editor=useRef<EditorHandle>(null)
  const [error,setError]=useState('')
  const [running,setRunning]=useState(false)
  const [tab,setTab]=useState(()=>readTabView<'rows'|'schema'>(key,'query-tab') ?? 'rows')
  const schemaScroll=useRef<HTMLDivElement>(null)
  useTabScroll(schemaScroll,key,'query-schema',tab==='schema' && !!schema)
  function show(view:'rows'|'schema'){setTab(view);writeTabView(key,'query-tab',view)}
  const latest=useRef(sql)
  latest.current=sql
  const run=useCallback(async()=>{
    setRunning(true);setError('')
    try {
      const answer=await window.mirai!.command(command('data.query',file.target,{path:file.path,sql:latest.current,limit:10000,schema:!schema})) as Result
      setResult(answer)
      if(answer.schema) setSchema(answer.schema)
    } catch(err) {
      const message=errorText(err)
      setError(message)
      const line=/LINE\s+(\d+):/i.exec(message)
      if(line&&!isDataError(message))editor.current?.reveal?.(Number(line[1]))
    }
    finally {setRunning(false)}
  },[file,schema])
  const runLatest=useRef(run)
  runLatest.current=run
  // biome-ignore lint/correctness/useExhaustiveDependencies: the first query runs once, when the file opens.
  useEffect(()=>{void runLatest.current()},[key])
  const dataFailure=isDataError(error)
  const line=/LINE\s+(\d+):/i.exec(error)?.[1]
  const summary=dataFailure?(/magic bytes|too small to be a parquet|not a parquet/i.test(error)?t('invalidParquet'):t('cannotReadData')):
    line?t('queryLineError',line):t('queryFailedShort')
  const count=result ? result.rows.length.toLocaleString(locale()) : ''
  return <div className="data-view">
    <p className="data-note query-target">{t('queryTarget',file.path,shortcut('file.save','Mod+S'))}</p>
    <div className="data-query">
      <Suspense><CodeEditor handle={editor} tab={key} view="query-editor" path="consulta.sql" value={sql} compact onSubmit={()=>void runLatest.current()}
        onChange={text=>{setSql(text);queries.set(key,text)}}/></Suspense>
    </div>
    <div className="data-bar">
      <button type="button" className="primary" disabled={running} onClick={()=>void run()} title={t('runQueryAction')+" ("+shortcut("sql.submit","Mod+Enter")+")"}>{running ? t('queryRunning') : t('runQueryAction')}</button>
      <fieldset className="segmented"><legend className="sr-only">{t('show')}</legend>
        <button type="button" aria-pressed={tab==='rows'} onClick={()=>show('rows')}>{t('result')}</button>
        <button type="button" aria-pressed={tab==='schema'} onClick={()=>show('schema')} disabled={!schema}>{t('schema')}</button>
      </fieldset>
      <span className="data-note" role="status">
        {result && !error && `${count}${result.more ? '+' : ''} ${result.rows.length===1 ? t('rowNoun') : t('rowsNoun')} · ${result.elapsed} ms${result.more ? t('queryResultLimitPrefix') : ''}`}
      </span>
      {dirty && <span className="data-note data-warn" title={t('saveBeforeQueryHint')}>{t('queryUsesSavedFile')}</span>}
    </div>
    {error&&<div className="data-error">
      <p role="alert">{summary}</p>
      {dataFailure&&<button type="button" disabled={running} onClick={()=>void run()}>{t('readDataAgain')}</button>}
      <details><summary>{t('technicalInfo')}</summary><pre>{error}</pre></details>
    </div>}
    {tab==='schema' && schema ? <div className="data-grid" ref={schemaScroll}><table className="data-schema">
      <thead><tr><th>{t('column')}</th><th>{t('type')}</th></tr></thead>
      <tbody>{schema.map(column=><tr key={column.name}><td>{column.name}</td><td>{column.type}</td></tr>)}</tbody>
    </table></div> : result && <Grid result={result} tab={key}/>}
  </div>
}

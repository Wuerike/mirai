import { Button, SegmentedControl } from '../ui'
import type {EditorHandle} from './editorTypes'
import { readTabView, useTabScroll, writeTabView } from '../tabs/tabViewState'
import { shortcut } from '../settings/keyboard'
import {locale} from '../settings/locale'
import { t } from '../settings/text'
import { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react'
import { useVirtualizer } from '@tanstack/react-virtual'
import { command, tabKey, type WorkspaceTab } from '@mirai/contracts'
import {DocumentEditor} from './DocumentEditor'
import {QueryIssue} from './QueryIssue'
import {queryLimit,queryProblem,queryResponse,reviewQuery,type Result} from './queryRecovery'

type FileTab = Extract<WorkspaceTab,{kind:'file'}>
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
      {result.columns.map(column=><th key={column.key} title={`${column.name} · ${column.type}`}>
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
            return <td key={column.key} data-number={numeric.test(column.type) || undefined} title={text ?? 'NULL'}>
              {text===null ? <em>NULL</em> : text}</td>
          })}
        </tr>
      })}
    </tbody>
  </table></div>
}

/** SQL over a CSV, Parquet or JSON file: the file is the table `data`. */
export function QueryView({file,dirty}:{file:FileTab;dirty:boolean}) {
  const key=tabKey(file)
  return <QueryPanel key={key} file={file} dirty={dirty}/>
}

function QueryPanel({file,dirty}:{file:FileTab;dirty:boolean}){
  const key=tabKey(file)
  const [sql,setSql]=useState(()=>queries.get(key) ?? DEFAULT_SQL)
  const [result,setResult]=useState<Result>()
  const schema=result?.schema
  const editor=useRef<EditorHandle>(null)
  const [error,setError]=useState<ReturnType<typeof queryProblem>>()
  const [edited,setEdited]=useState(false)
  const [running,setRunning]=useState(false)
  const [tab,setTab]=useState(()=>readTabView<'rows'|'schema'>(key,'query-tab') ?? 'rows')
  const schemaScroll=useRef<HTMLDivElement>(null)
  useTabScroll(schemaScroll,key,'query-schema',tab==='schema' && !!schema)
  function show(view:'rows'|'schema'){setTab(view);writeTabView(key,'query-tab',view)}
  const revision=useRef(0)
  const pending=useRef(false)
  const latest=useRef(sql)
  async function run(){
    if(pending.current)return
    pending.current=true
    const id=revision.current
    const text=latest.current
    setRunning(true)
    try{
      const answer=await queryResponse(()=>window.mirai!.command(command('data.query',file.target,{
        path:file.path,sql:text,limit:queryLimit,schema:true,
      })))
      if(id!==revision.current)return
      if(document.activeElement?.closest('.query-issue'))editor.current?.focus()
      setResult(answer)
      setError(undefined)
      setEdited(false)
    }catch(err){
      if(id===revision.current)setError(queryProblem(err,text))
    }finally{
      pending.current=false
      setRunning(false)
    }
  }
  const initialRun=useEffectEvent(run)
  useEffect(()=>{
    let active=true
    queueMicrotask(()=>{if(active)void initialRun()})
    return ()=>{active=false;revision.current++}
  },[])
  const state=running?'running':error?'failed':edited?'edited':!result?'running':!result.rows.length?'empty':result.more?'limited':'ready'
  const count=result?.rows.length.toLocaleString(locale())
  return <div className="data-view" data-state={state}>
    <p className="data-note query-target">{t('queryTarget',file.path,shortcut('file.save','Mod+S'))}</p>
    <div className="data-query">
      <DocumentEditor handle={editor} tab={key} view="query-editor" path="consulta.sql" value={sql} compact onSubmit={()=>void run()}
        onChange={text=>{
          if(text===latest.current)return
          revision.current++
          latest.current=text
          setSql(text)
          setEdited(true)
          setError(undefined)
          queries.set(key,text)
        }}/>
    </div>
    <div className="data-bar" data-density="compact">
      <Button variant="primary" aria-disabled={running} aria-busy={running} onClick={()=>void run()} title={t('runQueryAction')+" ("+shortcut("sql.submit","Mod+Enter")+")"}>{running ? t('queryRunning') : t('runQueryAction')}</Button>
      <SegmentedControl label={t('show')} value={tab} onChange={show} options={[
        {value:'rows',label:t('result')},{value:'schema',label:t('schema'),disabled:!schema},
      ]}/>
      <span className="data-note" role="status">
        {result&&(error||edited||running)?<span className="query-stale">{t('queryPrevious')}</span>:
          result?`${result.more?t('queryFirstRows',count??''):`${count} ${result.rows.length===1?t('rowNoun'):t('rowsNoun')}`} · ${result.elapsed} ms`:
          state==='edited'?t('queryRunEdited'):null}
      </span>
      {dirty && <span className="data-note data-warn" title={t('saveBeforeQueryHint')}>{t('queryUsesSavedFile')}</span>}
    </div>
    {error&&<QueryIssue {...error} busy={running} stale={!!result} recover={()=>{
      if(!reviewQuery(error.cause))void run()
      else if(error.line)editor.current?.reveal?.(error.line)
      else editor.current?.focus()
    }}/>}
    {tab==='schema' && schema ? <div className="data-grid" ref={schemaScroll}><table className="data-schema">
      <thead><tr><th>{t('column')}</th><th>{t('type')}</th></tr></thead>
      <tbody>{schema.map(column=><tr key={column.key}><td>{column.name}</td><td>{column.type}</td></tr>)}</tbody>
    </table></div> : result && <Grid result={result} tab={key}/>}
  </div>
}

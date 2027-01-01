import { Input } from './ui'
import {Details} from './tabs/TabRecoveryNotice'
import type {ActionReport} from './tabs/tabRecovery'
import {findRanges,findState,highlightMatches,type FindDisclosure,type FindOperation} from './contentMatches'
import {Notice,Recovery} from './ui'
import {Button,IconButton} from './ui'
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { t } from './settings/text'

let nextId=0

export function ContentFindIssue({operation,recover}:{operation:FindOperation;recover:()=>void}){
  const [details,show]=useState(false)
  const issue:ActionReport={intent:'contentFind',operation,cause:'unknown',outcome:'unavailable',attempts:[
    ...operation==='content.highlight'?[{operation:'content.find' as const,result:'ok' as const}]:[],
    {operation,result:'failed'},
  ]}
  return <Recovery><div className="content-find-issue" data-operation={operation} data-density="compact">
    <Notice tone="warn" actions={<>
      <Button size="sm" onClick={recover}>{t('tryAgain')}</Button>
      <Button variant="ghost" size="sm" onClick={()=>show(true)}>{t('tabDetails')}</Button>
    </>}>
      <p role="status">{t(operation==='content.find'?'findContentFailed':'findHighlightFailed')}</p>
    </Notice>
    {details&&<Details issue={issue} close={()=>show(false)}/>}
  </div></Recovery>
}

export function useContentFind(root:RefObject<HTMLElement|null>,scope:RefObject<HTMLElement|null>,ready=true,searchReady=true,disclosure?:FindDisclosure) {
  const [open,setOpen]=useState(false)
  const [query,setQuery]=useState('')
  const input=useRef<HTMLInputElement>(null)
  const opener=useRef<HTMLElement|null>(null)
  const close=useCallback(()=>{
    setOpen(false);setQuery('')
    const source=opener.current?.isConnected?opener.current:scope.current
    source?.focus({preventScroll:true})
    opener.current=null
  },[scope])
  useEffect(()=>{
    if(!ready)return
    function key(event:KeyboardEvent){
      const target=event.target
      const pane=scope.current?.closest('.workspace-pane-content')
      if(!(target instanceof Element)||!pane||(target.closest('.workspace-pane-content')!==pane&&target.getAttribute('aria-controls')!==pane.id)||target.closest('.monaco-editor,dialog,[popover]:popover-open'))return
      if(event.key==='Escape'&&target.closest('.content-find,.content-find-issue')){
        event.preventDefault();event.stopImmediatePropagation()
        close()
        return
      }
      if((event.ctrlKey||event.metaKey)&&!event.altKey&&!event.shiftKey&&event.key.toLowerCase()==='f'){
        event.preventDefault();event.stopImmediatePropagation()
        if(target instanceof HTMLElement&&!target.closest('.content-find,.content-find-issue'))opener.current=target
        setOpen(true)
        requestAnimationFrame(()=>{input.current?.focus();input.current?.select()})
      }
    }
    window.addEventListener('keydown',key,true)
    return ()=>window.removeEventListener('keydown',key,true)
  },[scope,ready,close])
  return {open,query,bar:open?<ContentFind root={root} input={input} query={query} setQuery={setQuery} searchReady={searchReady} disclosure={disclosure} close={close}/>:null}
}

function ContentFind({root,input,close,query,setQuery,searchReady,disclosure}:{root:RefObject<HTMLElement|null>;input:RefObject<HTMLInputElement|null>;close:()=>void;query:string;setQuery:(query:string)=>void;searchReady:boolean;disclosure?:FindDisclosure}){
  const [matches,setMatches]=useState<Range[]>([])
  const [index,setIndex]=useState(0)
  const [id]=useState(()=>++nextId)
  const [retry,repeat]=useState(0)
  const focused=useRef(0)
  const [failed,setFailed]=useState(false)
  const [partial,setPartial]=useState(false)
  useLayoutEffect(()=>{
    const element=root.current
    if(focused.current!==retry){focused.current=retry;input.current?.focus()}
    setFailed(false)
    setPartial(false)
    if(!query||!searchReady){setMatches([]);return}
    if(!element){setMatches([]);setFailed(true);return}
    let frame=0,observer:MutationObserver|undefined,active=true
    function stop(){
      active=false
      observer?.disconnect()
      cancelAnimationFrame(frame)
    }
    function fail(){stop();setMatches([]);setFailed(true)}
    const refresh=()=>{
      if(!active)return
      try{setMatches(findRanges(element,query,disclosure))}
      catch{fail()}
    }
    try{
      observer=new MutationObserver(()=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(refresh)})
      observer.observe(element,{childList:true,characterData:true,subtree:true})
      refresh()
    }catch{fail()}
    return stop
  },[root,query,searchReady,retry,input,disclosure])
  const active=matches.length?index%matches.length:0
  useLayoutEffect(()=>{
    const match=matches[active]
    if(!match)return
    // Keep keyboard navigation and the count usable when highlights are unsupported.
    try{
      disclosure?.reveal(match)
      match.startContainer.parentElement?.scrollIntoView({block:'nearest',inline:'nearest'})
      const clear=highlightMatches(id,matches,active)
      setPartial(false)
      return clear
    }catch{setPartial(true)}
  },[matches,active,id,disclosure])
  const problem=failed?'content.find':partial&&matches.length?'content.highlight':undefined
  const state=findState(query,searchReady,matches.length,problem)
  function move(step:number){if(matches.length)setIndex((active+step+matches.length)%matches.length)}
  return <>
    <div className="content-find" data-density="compact" data-state={state}>
      <Input ref={input} type="search" aria-label={t('findInContent')} placeholder={t('findInContent')} value={query}
        onChange={event=>{setQuery(event.target.value);setIndex(0)}} onKeyDown={event=>{
          if(event.key==='Enter'){event.preventDefault();move(event.shiftKey?-1:1)}
        }}/>
      <span role="status" aria-busy={state==='loading'} aria-label={state==='empty'?t('findContentEmpty'):undefined}>
        {state==='failed'||state==='idle'?null:state==='loading'?t('loading'):`${matches.length?active+1:0}/${matches.length}`}
      </span>
      <IconButton icon="up" label={t('previous')} disabled={!matches.length} onClick={()=>move(-1)}/>
      <IconButton icon="down" label={t('next')} disabled={!matches.length} onClick={()=>move(1)}/>
      <IconButton icon="close" title={t('closeSearch')} label={t('closeSearch')} onClick={close}/>
    </div>
    {problem&&<ContentFindIssue operation={problem} recover={()=>repeat(value=>value+1)}/>}
  </>
}

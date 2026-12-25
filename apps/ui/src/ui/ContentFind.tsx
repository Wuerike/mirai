import { Input } from './Input'
import { IconButton } from './Button'
import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { t } from '../settings/text'

let nextId=0

function findRanges(root:HTMLElement,query:string) {
  const matches:Range[]=[]
  if(!query)return matches
  const pattern=new RegExp(query.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'),'giu')
  const walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT)
  const groups=new Map<Element,Text[]>()
  for(let node=walker.nextNode();node;node=walker.nextNode()){
    const parent=node.parentElement
    if(!parent || parent.closest('script,style,[hidden],[aria-hidden=true]') || !parent.getClientRects().length)continue
    const block=parent.closest('p,li,pre,h1,h2,h3,h4,h5,h6,td,th,div,summary,button')??parent
    const nodes=groups.get(block)??[]
    nodes.push(node as Text)
    groups.set(block,nodes)
  }
  for(const nodes of groups.values()){
    const text=nodes.map(node=>node.data).join('')
    for(const match of text.matchAll(pattern)){
      const range=document.createRange()
      let start=match.index,end=start+match[0].length
      for(const node of nodes){
        if(start>=0&&start<node.length){range.setStart(node,start);start=-1}
        if(end<=node.length){range.setEnd(node,end);break}
        if(start>=0)start-=node.length
        end-=node.length
      }
      if(range.getClientRects().length)matches.push(range)
    }
  }
  return matches
}

export function useContentFind(root:RefObject<HTMLElement|null>,scope:RefObject<HTMLElement|null>,ready=true,searchReady=true) {
  const [open,setOpen]=useState(false)
  const [query,setQuery]=useState('')
  const input=useRef<HTMLInputElement>(null)
  useEffect(()=>{
    if(!ready)return
    function key(event:KeyboardEvent){
      const target=event.target
      const pane=scope.current?.closest('.workspace-pane-content')
      if(!(target instanceof Element)||!pane||(target.closest('.workspace-pane-content')!==pane&&target.getAttribute('aria-controls')!==pane.id)||target.closest('.monaco-editor,dialog,[popover]:popover-open'))return
      if((event.ctrlKey||event.metaKey)&&!event.altKey&&!event.shiftKey&&event.key.toLowerCase()==='f'){
        event.preventDefault();event.stopImmediatePropagation()
        setOpen(true)
        requestAnimationFrame(()=>{input.current?.focus();input.current?.select()})
      }
    }
    window.addEventListener('keydown',key,true)
    return ()=>window.removeEventListener('keydown',key,true)
  },[scope,ready])
  return {open,query,bar:open?<ContentFind root={root} input={input} query={query} setQuery={setQuery} searchReady={searchReady} close={()=>{setOpen(false);setQuery('');scope.current?.focus({preventScroll:true})}}/>:null}
}

function ContentFind({root,input,close,query,setQuery,searchReady}:{root:RefObject<HTMLElement|null>;input:RefObject<HTMLInputElement|null>;close:()=>void;query:string;setQuery:(query:string)=>void;searchReady:boolean}){
  const [matches,setMatches]=useState<Range[]>([])
  const [index,setIndex]=useState(0)
  const [id]=useState(()=>++nextId)
  useLayoutEffect(()=>{
    const element=root.current
    if(!element||!searchReady){setMatches([]);return}
    let frame=0
    const refresh=()=>setMatches(findRanges(element,query))
    const observer=new MutationObserver(()=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(refresh)})
    observer.observe(element,{childList:true,characterData:true,subtree:true})
    refresh()
    return ()=>{observer.disconnect();cancelAnimationFrame(frame)}
  },[root,query,searchReady])
  const active=matches.length?index%matches.length:0
  useLayoutEffect(()=>{
    const all='mirai-find-'+id,current=all+'-active'
    CSS.highlights.set(all,new Highlight(...matches))
    const match=matches[active]
    if(match){
      CSS.highlights.set(current,new Highlight(match))
      match.startContainer.parentElement?.scrollIntoView({block:'nearest',inline:'nearest'})
    }
    return ()=>{CSS.highlights.delete(all);CSS.highlights.delete(current)}
  },[matches,active,id])
  // Each open search owns its highlights in the document-wide registry.
  useLayoutEffect(()=>{
    const style=document.createElement('style')
    style.textContent=`::highlight(mirai-find-${id}) { background: #eab30866; color: inherit; } ::highlight(mirai-find-${id}-active) { background: #f59e0b; color: #171717; }`
    document.head.append(style)
    return ()=>style.remove()
  },[id])
  function move(step:number){if(matches.length)setIndex((active+step+matches.length)%matches.length)}
  return <div className="content-find" data-density="compact">
    <Input ref={input} type="search" aria-label={t('findInContent')} placeholder={t('findInContent')} value={query}
      onChange={event=>{setQuery(event.target.value);setIndex(0)}} onKeyDown={event=>{
        if(event.key==='Enter'){event.preventDefault();move(event.shiftKey?-1:1)}
        if(event.key==='Escape'){event.preventDefault();close()}
      }}/>
    <span role="status" aria-busy={!!query&&!searchReady}>{query&&!searchReady?t('loading'):`${matches.length?active+1:0}/${matches.length}`}</span>
    <IconButton icon="up" label={t('previous')} disabled={!matches.length} onClick={()=>move(-1)}/>
    <IconButton icon="down" label={t('next')} disabled={!matches.length} onClick={()=>move(1)}/>
    <IconButton icon="close" title={t('closeSearch')} label={t('closeSearch')} onClick={close}/>
  </div>
}

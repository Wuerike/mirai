import {createContext, useContext, useId, useLayoutEffect, useRef, useState, type ReactNode} from 'react'
import {createPortal} from 'react-dom'
import {t} from '../settings/text'
import {positionRecovery} from './recoveryPlacement'
import {IconButton} from './Button'

export const RecoverySource=createContext<string|undefined>(undefined)
export const NoticeSource=createContext<string|undefined>(undefined)

type Destination={list:HTMLDivElement; localSource:boolean;register:()=>()=>void}
export const RecoveryContext=createContext<Destination|null|undefined>(undefined)

/** One non-modal stack per workspace. Only the presentation moves. The owner
 * keeps the operation, its lifetime and the decision about safe retries. */
export function RecoveryLayer({children,inherit=false,localSource=false}:{children:ReactNode;inherit?:boolean;localSource?:boolean}){
  const outer=useContext(RecoveryContext)
  const origin=useRef<HTMLElement|null>(null)
  const [update,announce]=useState('')
  const [destination,setDestination]=useState<Destination|null>(null)
  const [count,setCount]=useState(0)
  const [expanded,expand]=useState(true)
  const toggle=useRef<HTMLButtonElement>(null)
  const layer=useRef<HTMLElement>(null)
  const list=useRef<HTMLDivElement>(null)
  const id=useId()
  useLayoutEffect(()=>{
    if(inherit){setDestination(null);return}
    if(!list.current)return
    let registered=0
    setDestination({list:list.current,localSource,register(){
      if(!registered)expand(true)
      setCount(++registered)
      return ()=>setCount(--registered)
    }})
  },[inherit,localSource])
  useLayoutEffect(()=>{
    const node=layer.current
    if(inherit||!node||!expanded||!count)return
    // Portals bubble React events through the source tree, so handle Escape
    // at the DOM boundary before a pane or menu handles it.
    const dialog=node.closest('dialog')
    function keyDown(event:KeyboardEvent){
      if(event.key!=='Escape'||event.defaultPrevented||event.isComposing||
        event.target instanceof Element&&event.target.closest('dialog')!==dialog)return
      event.preventDefault()
      event.stopPropagation()
      expand(false)
      toggle.current?.focus({preventScroll:true})
    }
    node.addEventListener('keydown',keyDown,true)
    return ()=>node.removeEventListener('keydown',keyDown,true)
  },[expanded,count,inherit])
  const visible=count>0&&!inherit
  useLayoutEffect(()=>{
    const panel=layer.current,items=list.current
    if(!panel||!items||!visible)return
    let focused:Element|null=null
    let index=0
    const remember=(event:FocusEvent)=>{
      const target=event.target
      focused=target instanceof Element&&items.contains(target)?target:null
      if(focused)index=Array.from(items.children).findIndex(item=>item.contains(focused))
      if(target instanceof Node&&panel.contains(target)&&event.relatedTarget instanceof HTMLElement&&
        !panel.contains(event.relatedTarget))origin.current=event.relatedTarget
    }
    document.addEventListener('focusin',remember,true)
    // Keep each source as the notice's accessible name. A consecutive
    // group only needs one visible heading.
    function groupHeadings(){
      let previous:string|null=null
      for(const notice of items?.querySelectorAll('.notice')??[]){
        const title=notice.querySelector(':scope > .notice-title[data-inherited]')
        title?.toggleAttribute('data-repeated',!!previous&&title.textContent===previous)
        previous=title?.textContent??null
      }
    }
    groupHeadings()
    const groups=new MutationObserver(()=>{
      groupHeadings()
      // A pending action may have been disabled before its notice disappeared.
      // Respect an explicit focus transfer by the owner or the user.
      if(!focused||focused.isConnected||items.hidden||!items.childElementCount||document.activeElement!==document.body)return
      focused=null
      const next=items.children[Math.min(index,items.childElementCount-1)]
      const action=next?.querySelector<HTMLElement>('button:enabled:not([aria-disabled=true]),a[href],textarea:enabled')
      const target=action??toggle.current
      target?.focus({preventScroll:true})
    })
    groups.observe(items,{childList:true,subtree:true,characterData:true})
    const stop=positionRecovery(panel,items)
    return ()=>{
      groups.disconnect()
      stop()
      document.removeEventListener('focusin',remember,true)
      const previous=origin.current
      origin.current=null
      if(!previous||document.activeElement!==document.body)return
      if(previous.isConnected)previous.focus({preventScroll:true})
      if(document.activeElement!==document.body)return
      // A successful retry can remove the trigger itself. Keep focus in
      // the same surface, without reopening a menu or scrolling the page.
      const owner=panel.parentElement
      const replacement=owner?.querySelectorAll<HTMLElement>('button:enabled,input:enabled,textarea:enabled,[tabindex="0"]')
      for(const target of replacement??[]){
        if(panel.contains(target)||target.closest('[inert]')||!target.checkVisibility({visibilityProperty:true}))continue
        const r=target.getBoundingClientRect()
        if(!target.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)))continue
        target.focus({preventScroll:true})
        if(document.activeElement===target)break
      }
    }
  },[visible])
  useLayoutEffect(()=>{
    const items=list.current
    announce('')
    if(!items||!visible)return
    if(expanded){
      if(!items.contains(document.activeElement))items.scrollTop=0
      return
    }
    const summary=()=>Array.from(items.querySelectorAll('[role=status],[role=alert]'))
      .filter(el=>el.closest('dialog')===items.closest('dialog'))
      .map(el=>[el.closest('.notice')?.querySelector('.notice-title')?.textContent,el.textContent].filter(Boolean).join('. '))
    let previous=summary()
    const changes=new MutationObserver(()=>{
      const next=summary()
      const changed=next.filter(text=>!previous.includes(text))
      previous=next
      if(changed.length)announce([...new Set(changed)].join(' '))
    })
    changes.observe(items,{subtree:true,childList:true,characterData:true})
    return ()=>changes.disconnect()
  },[expanded,visible])
  const label=(!expanded&&update?t('recoveryChanged')+' · ':'')+t(expanded?'hideRecoveries':'showRecoveries',count)
  return <RecoveryContext.Provider value={inherit?outer:destination}>
    {children}
    {!inherit&&<section ref={layer} className="recovery-layer" data-density="header" aria-label={t('recoveryMessages')}>
      {/* Changing both title and aria-label makes Orca announce each change twice. */}
      <IconButton ref={toggle} title="" icon={expanded?'collapse':'alert'} label={label} aria-controls={id}
        data-count={!expanded&&count>1?(count>99?'99+':count):undefined}
        data-updated={!expanded&&!!update||undefined} aria-expanded={expanded} onClick={()=>expand(!expanded)}/>
      <div id={id} className="recovery-list" ref={list} hidden={!expanded}/>
      <span className="sr-only" aria-live="polite" aria-atomic="true">{update}</span>
    </section>}
  </RecoveryContext.Provider>
}

/** Keep dialog feedback in the modal and allow isolated stories without a host. */
export function Recovery({children,local=false,source}:{children:ReactNode;local?:boolean;source?:string}){
  const destination=useContext(RecoveryContext)
  const inherited=useContext(RecoverySource)
  const host=local?undefined:destination
  useLayoutEffect(()=>host?.register(),[host])
  if(host===undefined)return <NoticeSource.Provider value={source??(local?undefined:inherited)}>{children}</NoticeSource.Provider>
  return host?createPortal(
    <RecoveryContext.Provider value={undefined}>
      <NoticeSource.Provider value={source??(host.localSource?undefined:inherited)}>{children}</NoticeSource.Provider>
    </RecoveryContext.Provider>,host.list):null
}

export function RecoveryScope({active,children}:{active:boolean;children:ReactNode}){
  const destination=useContext(RecoveryContext)
  return <RecoveryContext.Provider value={active?destination:null}>{children}</RecoveryContext.Provider>
}

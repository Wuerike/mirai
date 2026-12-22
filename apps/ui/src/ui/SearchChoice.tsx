import {useId,useLayoutEffect,useRef,useState,type KeyboardEvent,type ReactNode} from 'react'
import {Icon} from '../Icon'
import {t} from '../settings/text'

export interface Choice {value:string;label:string;group?:string}

export function SearchChoice({label,value,options,disabled,change,preference,placeholder,preview}:{
  label:string;value:string;options:Choice[];disabled?:boolean;change:(value:string)=>void
  preference?:string;placeholder?:string;preview?:(value:string)=>ReactNode
}){
  const id=useId()
  const trigger=useRef<HTMLButtonElement>(null)
  const popup=useRef<HTMLDivElement>(null)
  const field=useRef<HTMLInputElement>(null)
  const restoreFocus=useRef(false)
  useLayoutEffect(()=>{
    const button=trigger.current
    if(!button)return
    if(disabled){
      restoreFocus.current=restoreFocus.current||document.activeElement===button
      const cancel=()=>{if(document.activeElement!==button)restoreFocus.current=false}
      document.addEventListener('focusin',cancel)
      return ()=>document.removeEventListener('focusin',cancel)
    }
    if(restoreFocus.current&&document.activeElement===document.body)button.focus({preventScroll:true})
    restoreFocus.current=false
  },[disabled])
  const [open,setOpen]=useState(false)
  const [query,setQuery]=useState('')
  const [cursor,move]=useState<string>()
  const current=options.find(item=>item.value===value)?.label??value
  const term=query.trim().toLowerCase()
  const filtered=term?options.filter(item=>(item.label+' '+item.value).toLowerCase().includes(term)):options
  const optionId=(index:number)=>id+'-item-'+index
  const groups=new Map<string,Choice[]>()
  for(const item of filtered){
    const group=item.group??''
    const entries=groups.get(group)
    if(entries)entries.push(item)
    else groups.set(group,[item])
  }
  const matches=[...groups.values()].flat()
  const active=matches.findIndex(item=>item.value===cursor)
  function close(){
    popup.current?.hidePopover()
    trigger.current?.focus({preventScroll:true})
  }
  function choose(item:Choice){
    if(disabled)return
    close()
    if(item.value!==value){
      restoreFocus.current=true
      change(item.value)
      requestAnimationFrame(()=>{if(!trigger.current?.disabled)restoreFocus.current=false})
    }
  }
  useLayoutEffect(()=>{
    const panel=popup.current,button=trigger.current
    if(!panel||!button||!open)return
    function place(){
      if(!panel||!button)return
      const box=button.getBoundingClientRect()
      if(!button.getClientRects().length||box.bottom<0||box.top>innerHeight){panel.hidePopover();return}
      const below=innerHeight-box.bottom-12,above=box.top-12
      const flip=below<320&&above>below
      const width=Math.min(innerWidth-16,420,Math.max(260,box.width))
      Object.assign(panel.style,{width:width+'px',left:Math.max(8,Math.min(box.left,innerWidth-width-8))+'px',
        maxHeight:Math.min(320,flip?above:below)+'px',
        top:flip?'auto':box.bottom+4+'px',bottom:flip?innerHeight-box.top+4+'px':'auto'})
    }
    place()
    field.current?.focus({preventScroll:true})
    const observer=new ResizeObserver(place)
    observer.observe(button)
    window.addEventListener('resize',place)
    window.addEventListener('scroll',place,true)
    return ()=>{observer.disconnect();window.removeEventListener('resize',place);window.removeEventListener('scroll',place,true)}
  },[open])
  useLayoutEffect(()=>{
    if(open&&active>=0)document.getElementById(id+'-item-'+active)?.scrollIntoView({block:'nearest'})
  },[open,id,active])
  function navigate(event:KeyboardEvent<HTMLInputElement>){
    if(event.nativeEvent.isComposing)return
    const key=event.key
    if(key==='Tab'){popup.current?.hidePopover();return}
    if(!['Escape','ArrowDown','ArrowUp','Home','End','Enter'].includes(key))return
    if(query&&(key==='Home'||key==='End'))return
    event.preventDefault()
    event.stopPropagation()
    if(key==='Escape'){close();return}
    if(key==='Enter'){
      // Typing never preselects a partial match. Only navigation or an unambiguous exact name commits.
      const exact=matches.filter(item=>item.value===query.trim()||item.label===query.trim())
      if(active>=0)choose(matches[active])
      else if(exact.length===1)choose(exact[0])
      return
    }
    const count=matches.length
    if(!count)return
    const next=key==='Home'?0:key==='End'?count-1:key==='ArrowDown'?(active+1)%count:active<1?count-1:active-1
    move(matches[next].value)
  }
  let index=0
  return <div className="choice" data-choice={preference??'branch'}>
    <button type="button" className="choice-trigger" ref={trigger} disabled={disabled} value={value} data-preference={preference}
      aria-label={[label,current].filter(Boolean).join(' · ')} title={current||label} popoverTarget={id} aria-expanded={open}
      aria-controls={id} aria-haspopup="dialog" onKeyDown={event=>{
        if(event.key==='ArrowDown'||event.key==='ArrowUp'){
          event.preventDefault()
          popup.current?.showPopover()
        }
      }}>
      <span>{current||placeholder}</span><Icon name="chevron"/>
    </button>
    <div className="menu choice-popup" ref={popup} id={id} popover="auto" role="dialog" aria-label={label}
      onToggle={event=>{
        const opening=event.newState==='open'
        setOpen(opening)
        setQuery('')
        move(opening?value:undefined)
      }}>
      <small>{label}{current&&' · '+current}</small>
      <input role="combobox" ref={field} autoComplete="off" spellCheck={false} aria-label={label}
        aria-autocomplete="list" aria-controls={id+'-options'} aria-expanded={open}
        aria-activedescendant={active>=0?optionId(active):undefined} placeholder={t('filterChoices')} value={query}
        onChange={event=>{setQuery(event.target.value);move(undefined)}} onKeyDown={navigate}/>
      <small role="status">{matches.length?t('choiceCount',matches.length):t('noChoicesFound')}</small>
      <div className="choice-options" id={id+'-options'} role="listbox" aria-label={label}>
        {[...groups].map(([group,items])=><fieldset key={group}>
          {group&&<legend>{group}</legend>}
          {items.map(item=><button type="button" key={item.value} id={optionId(index++)} role="option" tabIndex={-1}
            value={item.value} data-theme-id={preference?item.value:undefined}
            aria-selected={value===item.value} data-active={cursor===item.value||undefined}
            onMouseMove={preview?()=>move(item.value):undefined} onMouseDown={event=>event.preventDefault()} onClick={()=>choose(item)}>{item.label}</button>)}
        </fieldset>)}
      </div>
      {open&&cursor&&preview&&<div data-theme-preview className="choice-preview">{preview(cursor)}</div>}
    </div>
  </div>
}

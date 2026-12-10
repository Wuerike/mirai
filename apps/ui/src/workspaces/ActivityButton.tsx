import {useLayoutEffect,useRef,useState} from 'react'
import {Icon} from '../Icon'
import type {Activity} from './WorkspaceForm'

export function ActivityButton({activity,label,active,connected,visit,reuse}:{
  activity:Activity;label:string;active:boolean;connected:boolean;visit:()=>void;reuse:()=>void
}){
  const menu=useRef<HTMLDivElement>(null)
  const [point,setPoint]=useState<{x:number;y:number}>()
  function show(x:number,y:number){setPoint({x,y})}
  useLayoutEffect(()=>{
    if(!point)return
    const {x,y}=point
    const el=menu.current!
    el.showPopover()
    el.style.left=Math.max(0,Math.min(x,window.innerWidth-el.offsetWidth))+'px'
    el.style.top=Math.max(0,Math.min(y,window.innerHeight-el.offsetHeight))+'px'
    el.querySelector('button')?.focus()
    const dismiss=(e:PointerEvent)=>{if(!el.contains(e.target as Node))setPoint(undefined)}
    const dismissOnEscape=(e:KeyboardEvent)=>{if(e.key==='Escape'){setPoint(undefined);(el.previousElementSibling as HTMLButtonElement)?.focus()}}
    document.addEventListener('pointerdown',dismiss,true)
    document.addEventListener('keydown',dismissOnEscape)
    return ()=>{el.hidePopover();document.removeEventListener('pointerdown',dismiss,true);document.removeEventListener('keydown',dismissOnEscape)}
  },[point])
  return <><button type="button" aria-haspopup="menu" className={active?'active-workspace':undefined} onClick={visit}
    onContextMenu={e=>{e.preventDefault();show(e.clientX,e.clientY)}} onKeyDown={e=>{
      if(e.key==='ContextMenu' || (e.shiftKey && e.key==='F10')){
        e.preventDefault();const bounds=e.currentTarget.getBoundingClientRect();show(bounds.left,bounds.bottom)
      }
    }}><Icon name="folder"/><span>{label}</span></button>
    <div ref={menu} popover="manual" role="menu" className="activity-menu" aria-label={'Ações de '+activity.title}>
      <button type="button" role="menuitem" disabled={!connected} onClick={()=>{setPoint(undefined);reuse()}}>Nova atividade com estes repositórios…</button>
    </div></>
}

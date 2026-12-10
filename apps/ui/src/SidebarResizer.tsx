import { useState } from 'react'

const key='mirai.sidebar.width', initial=400, min=220, max=560
export const rail=48
const clamp=(value:number)=>Math.round(Math.min(max,Math.max(min,value)))

export function useSidebarWidth() {
  const [width,setWidth]=useState(()=>clamp(Number(localStorage.getItem(key)) || initial))
  function resize(value:number){
    const next=clamp(value)
    setWidth(next);localStorage.setItem(key,String(next))
  }
  return [width,resize] as const
}

export function SidebarResizer({width,resize}:{width:number;resize:(value:number)=>void}) {
  return <hr className="sidebar-resizer" aria-orientation="vertical" aria-label="Largura da barra lateral" tabIndex={0}
    aria-valuenow={width} aria-valuemin={min} aria-valuemax={max} title="Arraste para ajustar; clique duas vezes para voltar ao padrão"
    onPointerDown={e=>{e.preventDefault();e.currentTarget.setPointerCapture(e.pointerId)}}
    onPointerMove={e=>{if(e.currentTarget.hasPointerCapture(e.pointerId))resize(e.clientX-rail)}}
    onDoubleClick={()=>resize(initial)}
    onKeyDown={e=>{
      if(e.key==='ArrowLeft'){e.preventDefault();resize(width-16)}
      if(e.key==='ArrowRight'){e.preventDefault();resize(width+16)}
      if(e.key==='Home'){e.preventDefault();resize(min)}
      if(e.key==='End'){e.preventDefault();resize(max)}
    }}/>
}

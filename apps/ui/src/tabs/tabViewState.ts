import { createContext,useLayoutEffect, type RefObject } from 'react'

export const TabViewContext=createContext<string|undefined>(undefined)

const views = new Map<string,Map<string,unknown>>()

export function readTabView<T>(tab:string, view:string):T|undefined {
  return views.get(tab)?.get(view) as T|undefined
}

export function writeTabView(tab:string, view:string, value:unknown) {
  let states=views.get(tab)
  if(!states){states=new Map();views.set(tab,states)}
  states.set(view,value)
}

export function forgetTabViews(tab:string) {
  views.delete(tab)
}

type ScrollPosition = {top:number; left:number}

export function restoreTabScroll(el:HTMLElement,tab:string,view:string) {
  const saved=readTabView<ScrollPosition>(tab,view)
  if(saved)el.scrollTo(saved.left,saved.top)
}

export function saveTabScroll(el:HTMLElement,tab:string,view:string) {
  writeTabView(tab,view,{top:el.scrollTop,left:el.scrollLeft})
}

export function useTabScroll(ref:RefObject<HTMLElement|null>,tab:string,view:string,ready=true) {
  useLayoutEffect(()=>{
    const el=ref.current
    if(!ready || !el)return
    const saved=readTabView<ScrollPosition>(tab,view)
    function stop(){
      el?.removeEventListener('load',restore,true)
      el?.removeEventListener('wheel',stop)
      el?.removeEventListener('pointerdown',stop)
      el?.removeEventListener('keydown',stop)
    }
    function restore(){
      if(!el || !saved)return
      el.scrollTo(saved.left,saved.top)
      if(el.scrollTop>=saved.top && el.scrollLeft>=saved.left)stop()
    }
    if(saved){
      el.addEventListener('load',restore,true)
      el.addEventListener('wheel',stop,{passive:true})
      el.addEventListener('pointerdown',stop)
      el.addEventListener('keydown',stop)
      restore()
    }
    return ()=>{stop();saveTabScroll(el,tab,view)}
  },[ref,tab,view,ready])
}

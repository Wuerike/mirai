import { useCallback, useLayoutEffect, useRef } from 'react'

type Switch = {destination:string; transition:ViewTransition; ready?:()=>void}

/** Keep the previous frame until the destination's tab strip has mounted. */
export function useActivitySwitch(current:string|undefined,loaded:boolean){
  const pending=useRef<Switch | undefined>(undefined)
  useLayoutEffect(()=>{
    if(loaded && pending.current?.destination===current)pending.current?.ready?.()
  },[current,loaded])
  const cancel=useCallback(()=>{
    const previous=pending.current
    pending.current=undefined
    if(!previous)return
    previous.ready?.()
    // Skipping before the first frame rejects ready even if the update succeeds.
    void previous.transition.ready.catch(error=>{
      if(error.name!=='AbortError')throw error
    })
    previous.transition.skipTransition()
  },[])
  useLayoutEffect(()=>cancel,[cancel])
  return (destination:string,select:()=>void)=>{
    cancel()
    if(!document.startViewTransition || document.hidden || matchMedia('(prefers-reduced-motion: reduce)').matches){
      select()
      return
    }
    const transition=document.startViewTransition({
      types:['activity'],
      update:()=>new Promise<void>(resolve=>{
        const request=pending.current
        if(request?.transition!==transition)return resolve()
        // Do not hold the interface for slow or failed reads.
        const timeout=setTimeout(resolve,100)
        request.ready=()=>{clearTimeout(timeout);resolve()}
        select()
      }),
    })
    pending.current={destination,transition}
    void transition.finished.finally(()=>{
      if(pending.current?.transition===transition)pending.current=undefined
    })
  }
}

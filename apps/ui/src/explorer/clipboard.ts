import { useSyncExternalStore } from 'react'
import type { Clip } from './rules'

/** The tree's own Copiar/Recortar: one per window, so a copy in one scope pastes in another. */
let current: Clip | undefined
let copying:Promise<void>|undefined
const listeners = new Set<() => void>()
export const clipboard = {
  get: () => current,
  pending:()=>copying,
  prepare(read:()=>Promise<Clip|undefined>){
    clipboard.set(undefined)
    const job=read().then(next=>{
      if(copying!==job)return
      copying=undefined
      if(next)clipboard.set(next)
    })
    copying=job
    return job
  },
  set(next: Clip | undefined) { current = next; for (const listener of listeners) listener() },
  subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener) } },
}
export const useClip = () => useSyncExternalStore(clipboard.subscribe, clipboard.get)

/** The files copied in the system's file manager, or none when the window runs outside the desktop app. */
export async function systemFiles(){
  const files=await window.mirai?.clipboardFiles?.()??[]
  if(!Array.isArray(files)||files.some(file=>typeof file!=='string'||!file))throw Error()
  return files
}

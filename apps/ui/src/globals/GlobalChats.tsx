import { Icon } from '../Icon'
import { useEffect, useRef } from 'react'
import type { Event, Target } from '@mirai/contracts'
import type { Session } from '../navigation'

export function GlobalChats({environments,sessions,current,onOpen,onCreate}: {
  environments:{id:string;label:string;connected?:boolean}[];sessions:Session[];current?:string;onOpen:(target:Target)=>void;onCreate:()=>void
}) {
  return <section className="nav-group globals" aria-label="Conversas globais"><h2>Globais</h2>
    <button type="button" aria-haspopup="dialog" disabled={!environments.some(env=>env.connected)} onClick={onCreate}><Icon name="add"/>Nova global</button>
    {sessions.map(s=><button type="button" key={s.key} aria-current={current===s.key ? 'page' : undefined}
      onClick={()=>onOpen(s.target)}><Icon name="globe"/>{s.title}{environments.length>1 ? ' · '+(environments.find(env=>env.id===s.target.environmentId)?.label ?? s.target.environmentId) : ''}</button>)}
  </section>
}

export function GlobalActivity({event,onOpen}:{event?:Event;onOpen:(target:Target)=>void}) {
  const seen=useRef(event?.sequence ?? 0)
  useEffect(()=>{
    if (event && event.sequence>seen.current) {
      seen.current=event.sequence
      onOpen(event.payload.destination as Target)
    }
  },[event,onOpen])
  return event && <button type="button" onClick={()=>onOpen(event.payload.destination as Target)}>Abrir {String(event.payload.title)}</button>
}

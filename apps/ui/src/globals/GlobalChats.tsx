import { Icon } from '../Icon'
import { useEffect, useRef, useState } from 'react'
import { command, type Event, type Target } from '@mirai/contracts'
import { ProviderPicker } from '../sessions/ProviderPicker'
import type { Session } from '../navigation'

export function GlobalChats({environments,sessions,current,onOpen}: {
  environments:{id:string;label:string}[];sessions:Session[];current?:string;onOpen:(target:Target)=>void
}) {
  const [provider,setProvider]=useState('codex')
  const [busy,setBusy]=useState(false), [error,setError]=useState('')
  async function open(environmentId:string) {
    setBusy(true);setError('')
    try { const result=await window.mirai!.command(command('global.open',{environmentId},{provider}));onOpen(result.target as Target) }
    catch(err){setError(String(err))} finally{setBusy(false)}
  }
  return <section className="nav-group globals" aria-label="Conversas globais"><h2>Globais</h2>
    <div className="global-controls"><ProviderPicker label="Provedor da nova global" value={provider} onChange={setProvider}/>
    {environments.map(env=><button type="button" key={env.id} disabled={busy} onClick={()=>void open(env.id)}>
      <Icon name="add"/>Nova global{environments.length>1 ? ' · '+env.label : ''}</button>)}</div>
    {sessions.map(s=><button type="button" key={s.key} aria-current={current===s.key ? 'page' : undefined}
      onClick={()=>onOpen(s.target)}><Icon name="globe"/>{s.title}{environments.length>1 ? ' · '+s.target.environmentId : ''}</button>)}
    {error && <p role="alert">{error}</p>}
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

import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Icon } from './Icon'

type Props = {
  kind:'sessão'|'terminal'; name:string; disabled?:boolean; children:ReactNode
  rename?:(name:string)=>Promise<unknown>; end?:()=>Promise<unknown>
}

export function ActivityItemRow({kind,name,disabled,children,rename,end}:Props) {
  const [editing,setEditing]=useState(false),[draft,setDraft]=useState('')
  const [busy,setBusy]=useState(false),[error,setError]=useState('')
  const input=useRef<HTMLInputElement>(null),pencil=useRef<HTMLButtonElement>(null)
  useEffect(()=>{if(editing) input.current?.select()},[editing])
  function finish(){setEditing(false);requestAnimationFrame(()=>pencil.current?.focus())}
  async function act(run:()=>Promise<unknown>) {
    setBusy(true);setError('')
    try {await run();if(editing) finish()}
    catch(err){setError(String(err))} finally {setBusy(false)}
  }
  return <div className="session-row">{editing && rename ? <form className="session-rename" onSubmit={event=>{
      event.preventDefault();if(!busy && !disabled && draft.trim()) void act(()=>rename(draft.trim()))
    }}>
      <input ref={input} aria-label={kind==='terminal' ? 'Nome do terminal' : 'Nome da sessão'} value={draft} required disabled={busy}
        onChange={event=>setDraft(event.target.value)} onKeyDown={event=>{if(event.key==='Escape') finish()}}/>
      <button className="session-icon" type="submit" disabled={busy || disabled || !draft.trim()} aria-label="Salvar nome" title="Salvar nome"><Icon name="check"/></button>
      <button className="session-icon" type="button" disabled={busy} onClick={finish} aria-label="Cancelar" title="Cancelar"><Icon name="close"/></button>
    </form> : <>{children}{(rename || end) && <div className="session-row-tools">
      {rename && <button ref={pencil} type="button" className="session-icon" disabled={busy || disabled}
        onClick={()=>{setError('');setDraft(name);setEditing(true)}} aria-label={`Renomear ${kind} ${name}`} title={`Renomear ${kind}`}><Icon name="edit"/></button>}
      {end && <button type="button" className="session-icon end-session" disabled={busy || disabled} onClick={()=>void act(end)}
        aria-label={`Encerrar ${kind} ${name}`} title={`Encerrar ${kind}`}><Icon name="stop"/></button>}
    </div>}</>}
    {error && <p role="alert">{error}</p>}
  </div>
}

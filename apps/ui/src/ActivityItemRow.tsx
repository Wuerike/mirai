import { t } from './settings/text'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Icon } from './Icon'
import { useAction } from './ui/useAction'

type Props = {
  kind:'sessão'|'terminal'; name:string; disabled?:boolean; children:ReactNode
  rename?:(name:string)=>Promise<unknown>; end?:()=>Promise<unknown>
}

export function ActivityItemRow({kind,name,disabled,children,rename,end}:Props) {
  const [editing,setEditing]=useState(false),[draft,setDraft]=useState('')
  const {busy,error,setError,run}=useAction()
  const input=useRef<HTMLInputElement>(null),pencil=useRef<HTMLButtonElement>(null)
  useEffect(()=>{if(editing) input.current?.select()},[editing])
  function finish(){setEditing(false);requestAnimationFrame(()=>pencil.current?.focus())}
  async function act(action:()=>Promise<unknown>) {
    const wasEditing=editing
    if(await run(async()=>{await action();return true}) && wasEditing) finish()
  }
  const kindName=kind==='terminal' ? kind : t('sessionNoun')
  return <div className="session-row">{editing && rename ? <form className="session-rename" onSubmit={event=>{
      event.preventDefault();if(!busy && !disabled && draft.trim()) void act(()=>rename(draft.trim()))
    }}>
      <input ref={input} aria-label={kind==='terminal' ? t('terminalName') : t('sessionName')} value={draft} required disabled={busy}
        autoComplete="off" spellCheck={false} onChange={event=>setDraft(event.target.value)} onKeyDown={event=>{if(event.key==='Escape') finish()}}/>
      <button className="session-icon" type="submit" disabled={busy || disabled || !draft.trim()} aria-label={t('saveName')} title={t('saveName')}><Icon name="check"/></button>
      <button className="session-icon" type="button" disabled={busy} onClick={finish} aria-label={t('cancel')} title={t('cancel')}><Icon name="close"/></button>
    </form> : <>{children}{(rename || end) && <div className="session-row-tools">
      {rename && <button ref={pencil} type="button" className="session-icon" disabled={busy || disabled}
        onClick={()=>{setError('');setDraft(name);setEditing(true)}} aria-label={t('renameItemOfType', kindName, name)} title={t('renameNamedItem', kindName)}><Icon name="edit"/></button>}
      {end && <button type="button" className="session-icon end-session" disabled={busy || disabled} onClick={()=>void act(end)}
        aria-label={t('endItemOfType', kindName, name)} title={t('endNamedItem', kindName)}><Icon name="stop"/></button>}
    </div>}</>}
    {error && <p role="alert">{error}</p>}
  </div>
}

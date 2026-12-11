import { useId, useRef, useState } from 'react'
import type { Target, WorkspaceTab } from '@mirai/contracts'
import { Icon } from '../Icon'
import { createUntitledFile } from '../files/FileView'
import { useCreateSession } from '../sessions/SessionActions'
import { createTerminal } from '../worktrees/Terminals'

type Props = {activity:Target; resourceTarget:Target; open:(tab:WorkspaceTab)=>void}

export function NewTabMenu({activity,resourceTarget,open}:Props) {
  const menuId=useId()
  const menu=useRef<HTMLElement>(null)
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  const createSession=useCreateSession(activity)

  async function create(kind:'session'|'file'|'terminal') {
    if(busy) return
    setBusy(true);setError('')
    try {
      let tab:WorkspaceTab
      if(kind==='session') tab={kind,target:await createSession()}
      else if(kind==='terminal') tab=await createTerminal(resourceTarget)
      else tab=await createUntitledFile(resourceTarget)
      if(menu.current){menu.current.hidePopover();open(tab)}
    } catch(err){setError(String(err))} finally {setBusy(false)}
  }

  return <>
    <button type="button" aria-label="Nova aba" title="Nova aba" className="icon-button" popoverTarget={menuId}><Icon name="add"/></button>
    <section ref={menu} id={menuId} popover="auto" className="new-tab-menu" aria-label="Criar em nova aba"
      onToggle={event=>{
        if(event.newState==='open') menu.current?.querySelector('button')?.focus()
        else setError('')
      }}>
      <button type="button" disabled={busy} onClick={()=>void create('session')}><Icon name="chat"/>Nova sessão</button>
      <button type="button" disabled={busy} onClick={()=>void create('file')}><Icon name="file"/>Novo arquivo</button>
      <button type="button" disabled={busy} onClick={()=>void create('terminal')}><Icon name="terminal"/>Novo terminal</button>
      {error && <p role="alert">{error}</p>}
    </section>
  </>
}

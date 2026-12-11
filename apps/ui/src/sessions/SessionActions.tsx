import { command, type Target } from '@mirai/contracts'
import { useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { Icon } from '../Icon'
import type { Session } from '../navigation'
import { SessionDefaultsContext } from './defaults'

export function useCreateSession(target:Target) {
  const {accessMode}=useContext(SessionDefaultsContext)
  const retry=useRef<{key:string;id:string}>(undefined)
  return async () => {
    const key=JSON.stringify([target.environmentId,target.workspaceId,accessMode])
    if(retry.current?.key!==key)retry.current={key,id:crypto.randomUUID()}
    const result=await window.mirai!.command(command('session.create',target,{accessMode},retry.current.id))
    retry.current=undefined
    return result.target as Target
  }
}

export function NewSession({target,connected,onOpen}:{target:Target;connected:boolean;onOpen:(target:Target)=>void}) {
  const createSession=useCreateSession(target)
  const [busy,setBusy]=useState(false),[error,setError]=useState('')
  async function create() {
    setBusy(true);setError('')
    try {onOpen(await createSession())}
    catch(err){setError(String(err))} finally {setBusy(false)}
  }
  return <div className="new-session">
    <button type="button" className="create-session" disabled={busy || !connected} onClick={()=>void create()}><Icon name="add"/><span>Nova sessão</span></button>
  {error && <p role="alert">{error}</p>}</div>
}

export function SessionRow({session,archived,connected,children}:{session:Session;archived?:boolean;connected:boolean;children:ReactNode}) {
  const [edit,setEdit]=useState(false),[title,setTitle]=useState(session.title)
  const [busy,setBusy]=useState(false),[error,setError]=useState('')
  const input=useRef<HTMLInputElement>(null),pencil=useRef<HTMLButtonElement>(null)
  useEffect(()=>{if(edit)input.current?.select()},[edit])
  function finishEdit(){setEdit(false);requestAnimationFrame(()=>pencil.current?.focus())}
  async function act(action:'session.rename'|'session.end') {
    setBusy(true);setError('')
    try {
      await window.mirai!.command(command(action,session.target,action==='session.rename'?{title}:{}))
      if(action==='session.rename')finishEdit()
    } catch(err){setError(String(err))} finally {setBusy(false)}
  }
  return <div className="session-row">{edit ? <form className="session-rename" onSubmit={e=>{e.preventDefault();void act('session.rename')}}>
      <input ref={input} aria-label="Nome da sessão" value={title} onChange={e=>setTitle(e.target.value)} required
        onKeyDown={e=>{if(e.key==='Escape')finishEdit()}}/>
      <button className="session-icon" type="submit" disabled={busy || !connected || !title.trim()} aria-label="Salvar nome" title="Salvar nome"><Icon name="check"/></button>
      <button className="session-icon" type="button" onClick={finishEdit} aria-label="Cancelar" title="Cancelar"><Icon name="close"/></button></form> : <>
      {children}{!archived && <div className="session-row-tools">
        <button ref={pencil} type="button" className="session-icon" onClick={()=>{setError('');setTitle(session.title);setEdit(true)}} disabled={busy || !connected}
          aria-label={`Renomear sessão ${session.title}`} title="Renomear sessão"><Icon name="edit"/></button>
        <button type="button" className="session-icon end-session" disabled={busy || !connected} onClick={()=>void act('session.end')}
          aria-label={`Encerrar sessão ${session.title}`} title="Encerrar sessão"><Icon name="stop"/></button>
      </div>}</>}
    {error && <p role="alert">{error}</p>}
  </div>
}

export function ResumeSession({sessions,open,close}:{sessions:Session[];open:(target:Target)=>void;close:()=>void}) {
  const dialog=useRef<HTMLDialogElement>(null)
  const [busy,setBusy]=useState(false),[error,setError]=useState('')
  useEffect(()=>{const el=dialog.current!;el.showModal();return ()=>el.close()},[])
  async function resume(session:Session) {
    setBusy(true);setError('')
    try {
      const result=await window.mirai!.command(command('session.resume',session.target))
      close();open(result.target as Target)
    } catch(err){setError(String(err))} finally {setBusy(false)}
  }
  return <dialog ref={dialog} className="tab-picker" aria-label="Retomar sessão" onCancel={close}>
    <h2>Retomar sessão</h2><div className="picker-items">{sessions.map(s=><button type="button" key={s.key} disabled={busy} onClick={()=>void resume(s)}>
      {s.title}{s.ended ? ' · encerrada' : ''}</button>)}</div>
    {!sessions.length && <p>Nenhuma outra sessão nesta atividade.</p>}
    {error && <p role="alert">{error}</p>}<button type="button" disabled={busy} onClick={close}>Cancelar</button>
  </dialog>
}

import { command, type Target } from '@mirai/contracts'
import { useContext, useRef, useState, type ReactNode } from 'react'
import { ActivityItemRow } from '../ActivityItemRow'
import type { Session } from '../navigation'
import { SessionDefaultsContext } from './defaults'
import { Dialog } from '../ui/Dialog'
import { useAction } from '../ui/useAction'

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

export function SessionRow({session,archived,connected,children}:{session:Session;archived?:boolean;connected:boolean;children:ReactNode}) {
  return <ActivityItemRow kind="sessão" name={session.title} disabled={!connected}
    rename={archived ? undefined : title=>window.mirai!.command(command('session.rename',session.target,{title}))}
    end={archived ? undefined : ()=>window.mirai!.command(command('session.end',session.target))}>{children}</ActivityItemRow>
}

export function ResumeSession({sessions,open,close}:{sessions:Session[];open:(target:Target)=>void;close:()=>void}) {
  const {busy,error,run}=useAction()
  async function resume(session:Session) {
    const result=await run(()=>window.mirai!.command(command('session.resume',session.target)))
    if(result){close();open(result.target as Target)}
  }
  return <Dialog label="Retomar sessão" onClose={close}>
    <h2>Retomar sessão</h2>
    {sessions.length ? <div className="picker-items">{sessions.map(s=><button type="button" key={s.key} disabled={busy} onClick={()=>void resume(s)}>
      <span>{s.title}</span>{s.ended && <small>encerrada</small>}</button>)}</div> : <p>Nenhuma outra sessão nesta atividade.</p>}
    {error && <p role="alert">{error}</p>}
    <div className="dialog-actions"><button type="button" disabled={busy} onClick={close}>Cancelar</button></div>
  </Dialog>
}


export function TitleSuggestion({session, connected}: {session:Session; connected:boolean}) {
  const suggestion = session.titleSuggestion
  const [editing, setEditing] = useState(false)
  const [title, setTitle] = useState(suggestion ?? '')
  const {busy, error, run} = useAction()
  const decide = (decision: 'accept' | 'edit' | 'dismiss') => run(() =>
    window.mirai!.command(command('session.decideTitle', session.target, {suggestion, decision, title})))
  return <section className="notice chat-notice" aria-label="Sugestão de título">
    {editing ? <form className="dialog-actions" onSubmit={e => { e.preventDefault(); void decide('edit') }}>
      <label>Nome da sessão <input value={title} onChange={e=>setTitle(e.target.value)} required /></label>
      <button type="submit" disabled={busy || !connected || !title.trim()}>Salvar</button>
      <button type="button" onClick={()=>setEditing(false)}>Cancelar</button>
    </form> : <>
      <p>Título sugerido: <strong>{suggestion}</strong></p>
      <div className="dialog-actions">
        <button type="button" disabled={!connected || busy} onClick={()=>void decide('accept')}>Aceitar</button>
        <button type="button" disabled={!connected || busy} onClick={()=>setEditing(true)}>Editar</button>
        <button type="button" disabled={!connected || busy} onClick={()=>void decide('dismiss')}>Dispensar</button>
      </div></>}
    {error && <p role="alert">{error}</p>}
  </section>
}

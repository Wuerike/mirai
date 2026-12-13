import { t } from '../settings/text'
import { command, type Target } from '@mirai/contracts'
import { useContext, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { ActivityItemRow } from '../ActivityItemRow'
import type { Session } from '../navigation'
import { SessionDefaultsContext } from './defaults'
import { Dialog } from '../ui/Dialog'
import { useAction } from '../ui/useAction'

export function useCreateSession(target:Target) {
  const {accessMode,provider}=useContext(SessionDefaultsContext)
  const retry=useRef<{key:string;id:string}>(undefined)
  return async () => {
    const key=JSON.stringify([target.environmentId,target.workspaceId,accessMode])
    if(retry.current?.key!==key)retry.current={key,id:crypto.randomUUID()}
    const result=await window.mirai!.command(command('session.create',target,{accessMode,provider},retry.current.id))
    retry.current=undefined
    return result.target as Target
  }
}

export function SessionRow({session,archived,connected,end,children}:{end:()=>Promise<unknown>;session:Session;archived?:boolean;connected:boolean;children:ReactNode}) {
  return <ActivityItemRow kind="sessão" name={session.title} disabled={!connected}
    rename={archived ? undefined : title=>window.mirai!.command(command('session.rename',session.target,{title}))}
    end={archived ? undefined : end}>{children}</ActivityItemRow>
}

export function ResumeSession({sessions,open,close}:{sessions:Session[];open:(target:Target)=>void;close:()=>void}) {
  const {busy,error,run}=useAction()
  async function resume(session:Session) {
    const result=await run(()=>window.mirai!.command(command('session.resume',session.target)))
    if(result){close();open(result.target as Target)}
  }
  return <Dialog label={t("Retomar sessão")} onClose={close}>
    <h2>{t("Retomar sessão")}</h2>
    {sessions.length ? <div className="picker-items">{sessions.map(s=><button type="button" key={s.key} disabled={busy} onClick={()=>void resume(s)}>
      <span>{s.title}</span>{s.ended && <small>{t("encerrada")}</small>}</button>)}</div> : <p>{t("Nenhuma outra sessão nesta atividade.")}</p>}
    {error && <p role="alert">{error}</p>}
    <div className="dialog-actions"><button type="button" disabled={busy} onClick={close}>{t("Cancelar")}</button></div>
  </Dialog>
}


export function TitleSuggestion({session, connected}: {session:Session; connected:boolean}) {
  const suggestion = session.titleSuggestion
  const [editing, setEditing] = useState(false)
  const [title, setTitle] = useState(suggestion ?? '')
  const input = useRef<HTMLInputElement>(null)
  const editButton = useRef<HTMLButtonElement>(null)
  const restoreEditFocus = useRef(false)
  const header = useRef<HTMLElement>(null)
  const [announcement,setAnnouncement] = useState('')
  const {busy, error, run} = useAction()
  useLayoutEffect(()=>{
    if(editing){input.current?.focus();input.current?.select()}
    else if(restoreEditFocus.current){restoreEditFocus.current=false;editButton.current?.focus()}
  },[editing])
  function cancelEdit(){
    restoreEditFocus.current=true
    setEditing(false)
  }
  async function decide(decision: 'accept' | 'edit' | 'dismiss'){
    const result=await run(()=>window.mirai!.command(command('session.decideTitle',session.target,{suggestion,decision,title})))
    if(result && header.current){
      setEditing(false)
      setAnnouncement(decision==='dismiss' ? t("Sugestão dispensada.") : decision==='edit' ? t("Título salvo.") : t("Título aceito."))
      document.getElementById('chat-message')?.focus()
    }
  }
  return <header ref={header} className={suggestion ? 'session-title-heading' : 'sr-only'}>
    <h1>{session.title}</h1>
    <span className="sr-only" role="status">{announcement}</span>
    {suggestion && <section className="title-suggestion" aria-label={t("Sugestão de título")}>
      {editing ? <form className="dialog-actions" onKeyDown={e=>{if(e.key==='Escape'){e.preventDefault();cancelEdit()}}}
        onSubmit={e=>{e.preventDefault();void decide('edit')}}>
        <label>{t("Nome da sessão")} <input ref={input} value={title} onChange={e=>setTitle(e.target.value)} required /></label>
        <button type="submit" disabled={busy || !connected || !title.trim()}>{t("Salvar")}</button>
        <button type="button" onClick={cancelEdit}>{t("Cancelar")}</button>
      </form> : <>
        <p>{t("Título sugerido:")} <strong>{suggestion}</strong></p>
        <div className="dialog-actions">
          <button type="button" disabled={!connected || busy} onClick={()=>void decide('accept')}>{t("Aceitar")}</button>
          <button type="button" ref={editButton} disabled={!connected || busy} onClick={()=>{setTitle(suggestion);setEditing(true)}}>{t("Editar")}</button>
          <button type="button" disabled={!connected || busy} onClick={()=>void decide('dismiss')}>{t("Dispensar")}</button>
        </div></>}
      {error && <p role="alert">{error}</p>}
    </section>}
  </header>
}

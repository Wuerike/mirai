import { command, type Target } from '@mirai/contracts'
import { useContext, useEffect, useRef, useState } from 'react'
import { Icon } from '../Icon'
import type { Session } from '../navigation'
import type { WorkspaceProject } from '../worktrees/ProjectRow'
import { SessionDefaultsContext } from './defaults'

export function NewSession({target,connected,onOpen}:{target:Target;connected:boolean;onOpen:(target:Target)=>void}) {
  const {accessMode}=useContext(SessionDefaultsContext)
  const [repos,setRepos]=useState<WorkspaceProject[]>()
  const [busy,setBusy]=useState(false),[error,setError]=useState('')
  const retry=useRef<{key:string;id:string}>(undefined)
  async function create(worktreeId?:string) {
    setBusy(true);setError('')
    const key=JSON.stringify([target.workspaceId,worktreeId,accessMode])
    if(retry.current?.key!==key)retry.current={key,id:crypto.randomUUID()}
    try {
      const {target:session}=await window.mirai!.command(command('session.create',target,{accessMode,...(worktreeId ? {worktreeId} : {})},retry.current.id))
      retry.current=undefined;setRepos(undefined);onOpen(session as Target)
    } catch(err){setError(String(err))} finally {setBusy(false)}
  }
  async function chooseRepo() {
    if(repos){setRepos(undefined);return}
    setBusy(true);setError('')
    try {
      const result=await window.mirai!.command(command('workspace.projects',target))
      setRepos((result.projects as WorkspaceProject[]).filter(project=>project.state==='Pronta'))
    } catch(err){setError(String(err))} finally {setBusy(false)}
  }
  return <div className="new-session"><div className="session-buttons">
    <button type="button" className="nav-session" disabled={busy || !connected} onClick={()=>void create()}><Icon name="add"/>Nova sessão</button>
    <button type="button" className="icon-button" disabled={busy || !connected} aria-label="Escolher repo para a nova sessão" aria-expanded={!!repos} onClick={()=>void chooseRepo()}><Icon name="chevron"/></button>
  </div>{repos && <section aria-label="Repositórios da atividade">{repos.length ? repos.map(repo=>
    <button type="button" className="nav-session" key={repo.worktreeId} disabled={busy || !connected} onClick={()=>void create(repo.worktreeId)}>{repo.name}</button>) : <small>Nenhum repo pronto.</small>}</section>}
  {error && <p role="alert">{error}</p>}</div>
}

export function SessionActions({session}:{session:Session}) {
  const [edit,setEdit]=useState(false),[title,setTitle]=useState(session.title)
  const [busy,setBusy]=useState(false),[error,setError]=useState('')
  async function act(action:'session.rename'|'session.end') {
    setBusy(true);setError('')
    try {
      await window.mirai!.command(command(action,session.target,action==='session.rename'?{title}:{}))
      setEdit(false)
    } catch(err){setError(String(err))} finally {setBusy(false)}
  }
  return <details className="session-actions"><summary>Ações da sessão</summary>
    {edit ? <form onSubmit={e=>{e.preventDefault();void act('session.rename')}}>
      <label>Nome da sessão<input value={title} onChange={e=>setTitle(e.target.value)} required/></label>
      <button type="submit" disabled={busy || !title.trim()}>Salvar nome</button>
      <button type="button" onClick={()=>setEdit(false)}>Cancelar</button></form> :
      <button type="button" onClick={()=>{setTitle(session.title);setEdit(true)}}>Renomear sessão</button>}
    <button type="button" disabled={busy} onClick={()=>void act('session.end')}>Encerrar sessão</button>
    {error && <p role="alert">{error}</p>}
  </details>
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

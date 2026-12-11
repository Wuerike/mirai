import { Icon } from '../Icon'
import { AccessModePicker } from '../sessions/AccessModePicker'
import { useSessionAccessMode } from '../sessions/defaults'
import { useState, type FormEvent } from 'react'
import { command, isRecord, type Target } from '@mirai/contracts'
import type { Session } from '../navigation'

export function NewAssignment({primary,tree,onOpen}:{primary:Target;tree?:{id:string;name:string};onOpen:(target:Target)=>void}) {
  const [accessMode,setAccessMode]=useSessionAccessMode()
  const [open,setOpen]=useState(false),[title,setTitle]=useState(''),[instruction,setInstruction]=useState('')
  const [intent,setIntent]=useState('read'),[busy,setBusy]=useState(false),[error,setError]=useState('')
  async function submit(event:FormEvent) {
    event.preventDefault()
    if (busy) return
    setBusy(true);setError('')
    try {
      const result=await window.mirai!.command(command('assignment.start',primary,{title,instruction,intent,accessMode,worktreeIds:tree ? [tree.id] : []}))
      setOpen(false);setTitle('');setInstruction('');onOpen(result.target as Target)
    } catch(err) {setError(String(err))} finally {setBusy(false)}
  }
  const where=tree?.name ?? 'raiz'
  return open ? <form onSubmit={submit} aria-label={'Nova adicional em '+where}>
    <label>Nome da sessão<input value={title} required onChange={e=>setTitle(e.target.value)}/></label>
    <label>Tarefa<textarea value={instruction} required onChange={e=>setInstruction(e.target.value)}/></label>
    <AccessModePicker label="Modo de acesso da adicional" value={accessMode} onChange={setAccessMode}/>
    <label>Intenção<select value={intent} onChange={e=>setIntent(e.target.value)}><option value="read">Revisão</option><option value="edit">Edição</option></select></label>
    <button type="submit" disabled={busy || !title.trim() || !instruction.trim()}>Iniciar adicional</button>
    <button type="button" disabled={busy} onClick={()=>setOpen(false)}>Cancelar</button>
    {error && <p role="alert">{error}</p>}
  </form> : <button type="button" onClick={()=>{setAccessMode(undefined);setOpen(true)}}>Nova adicional · {where}</button>
}

const labels:Record<string,string>={active:'Em andamento',blocked:'Aguarda decisão de edição',completed:'Concluída',cancelled:'Encerrada',declined:'Edição recusada'}

export function SessionLink({session,current,open}:{session:Session;current:boolean;open:()=>void}) {
  const job=session.assignment
  const pending=session.pendingRequests
  const waiting=pending.some(r=>r.payload.kind==='approval') ? 'Aprovação pendente' : pending.length || session.question ? 'Pergunta pendente' : undefined
  const status=waiting ?? (job && (labels[job.state] ?? job.state))
  return <button type="button" className="nav-session" aria-current={current ? 'page' : undefined} onClick={open}>
    <Icon name={session.role==='branch' ? 'branchFrom' : 'chat'}/><span className="nav-session-title">{session.title}</span>
    {status && <small className={waiting || job?.state==='blocked' ? 'nav-status attention' : 'nav-status'}>{status}</small>}
  </button>
}

export function AssignmentSummary({session}:{session:Session}) {
  const job=session.assignment
  if (!job) return null
  const questions=session.question?.payload.questions
  return <div className="assignment-summary">
    <span>{job.goal}</span><span>{job.names.join(', ') || 'Raiz da atividade'} · {job.intent==='read' ? 'Revisão' : 'Edição'} · {labels[job.state] ?? job.state}</span>
    {Array.isArray(questions) && questions.filter(isRecord).map(q=><span key={String(q.id)}>Pergunta pendente · {String(q.question)}</span>)}
  </div>
}

export function AssignmentPanel({session,onOpen,own=true,archived}:{archived?:boolean;session:Session;onOpen:(target:Target)=>void;own?:boolean}) {
  const [error,setError]=useState(''),[busy,setBusy]=useState(false)
  const job=session.assignment
  if (!job) return null
  const conflict=session.conflict?.payload
  const blockers=Array.isArray(conflict?.blockers) ? conflict.blockers.filter(isRecord) : []
  async function act(action:string,decision?:string) {
    setBusy(true);setError('')
    try {await window.mirai!.command(command(action,session.target,decision ? {decision,token:conflict?.token} : {}))}
    catch(err) {setError(String(err))} finally {setBusy(false)}
  }
  return <section className="assignment-panel" aria-label={'Atribuição '+session.title}>
    <AssignmentSummary session={session}/>
    {session.authorization && <p>Edição autorizada por {String(session.authorization.payload.actor)} · {new Date(Number(session.authorization.payload.time)).toLocaleString()}</p>}
    {!archived && blockers.length>0 && <div className="review"><h3>Conflito de edição</h3>
      <p>{session.title} · {job.goal}</p>
      {blockers.map(b=><div key={JSON.stringify([b.tree,b.target])}>
        <p>{isRecord(b.tree) && String(b.tree.name)} · {String(b.title)} · {String(b.goal)}</p>
        <button type="button" onClick={()=>onOpen(b.target as Target)}>Abrir sessão em andamento · {String(b.title)}</button>
      </div>)}
      <button type="button" disabled={busy} onClick={()=>void act('assignment.decide','allow')}>Autorizar segunda edição</button>
      <button type="button" disabled={busy} onClick={()=>void act('assignment.decide','deny')}>Recusar segunda edição</button>
    </div>}
    {own && !archived && job.intent==='read' && job.state==='active' && session.accessMode!=='read-only' &&
      <button type="button" disabled={busy} onClick={()=>void act('assignment.promote')}>Permitir edição</button>}
    {own && ['active','blocked'].includes(job.state) &&
      <button type="button" disabled={busy} onClick={()=>void act('assignment.end')}>Encerrar atribuição</button>}
    {error && <p role="alert">{error}</p>}
  </section>
}

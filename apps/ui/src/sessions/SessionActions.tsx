import type { ReorderProps } from '../workspaces/OrderedSection'
import { Icon } from '../Icon'
import { t } from '../settings/text'
import { command, type Target, type TitleDecision } from '@mirai/contracts'
import { createPortal } from 'react-dom'
import { useContext, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { ActivityItemRow } from '../ActivityItemRow'
import type { Session } from '../navigation'
import { SessionDefaultsContext } from './defaults'
import { Dialog } from '../ui/Dialog'
import { useAction } from '../ui/useAction'
import { composerFieldId } from '../chat/composerTarget'

export function useCreateSession(target:Target) {
  const {accessMode,provider,model,effort}=useContext(SessionDefaultsContext)
  const retry=useRef<{key:string;id:string}>(undefined)
  return async () => {
    const key=JSON.stringify([target.environmentId,target.workspaceId,accessMode,provider,model,effort])
    if(retry.current?.key!==key)retry.current={key,id:crypto.randomUUID()}
    const result=await window.mirai!.command(command('session.create',target,{accessMode,provider,...model&&{model},...effort&&{effort}},retry.current.id))
    retry.current=undefined
    return result.target as Target
  }
}

export function SessionLink({session,current,open,reorder}:{reorder:ReorderProps;session:Session;current:boolean;open:()=>void}) {
  const approval=session.pendingRequests.some(request=>request.payload.kind==='approval')
  const question=session.pendingRequests.some(request=>request.payload.kind==='question')
  return <button type="button" className="nav-session" {...reorder} title={session.title} aria-current={current ? 'page' : undefined} onClick={open}>
    <Icon name="chat"/><span className="nav-session-title">{session.title}</span>
    {(approval || question) && <small className="nav-status">
      {approval && <span className="attention">{t('approvalPending')}</span>}
      {question && <span className="attention">{approval && ' · '}{t('questionPending')}</span>}
    </small>}
  </button>
}

export function SessionRow({session,archived,connected,end,children}:{end:()=>Promise<unknown>;session:Session;archived?:boolean;connected:boolean;children:ReactNode}) {
  return <ActivityItemRow kind="sessão" name={session.title} disabled={!connected}
    rename={archived ? undefined : title=>window.mirai!.command(command('session.rename',session.target,{title}))}
    end={archived ? undefined : end}>{children}</ActivityItemRow>
}

export function ActivityResume({title,sessions,connected,open}:{
  title:string; sessions:Session[]; connected:boolean; open:(target:Target)=>void
}) {
  const [show,setShow]=useState(false)
  const trigger=useRef<HTMLButtonElement>(null)
  if(!sessions.length)return null
  function close(){
    setShow(false)
    requestAnimationFrame(()=>trigger.current?.focus())
  }
  return <>
    <button type="button" ref={trigger} className="session-icon activity-resume" aria-haspopup="dialog"
      title={t('endedSessions')} aria-label={t('endedSessionsInActivity',title)} disabled={!connected}
      onClick={()=>setShow(true)}><Icon name="archive"/></button>
    {show&&createPortal(<ResumeSession sessions={sessions} activityTitle={title} close={close} open={open}/>,document.body)}
  </>
}

function ResumeSession({sessions,open,close,activityTitle}:{sessions:Session[];open:(target:Target)=>void;close:()=>void;activityTitle?:string}) {
  const {busy,error,run}=useAction()
  async function resume(session:Session) {
    const result=await run(()=>window.mirai!.command(command('session.resume',session.target)))
    if(result){close();open(result.target as Target)}
  }
  return <Dialog label={t('endedSessions')} onClose={close}>
    <h2>{t('endedSessions')}</h2>
    {activityTitle&&<p>{activityTitle}</p>}
    {sessions.length ? <div className="picker-items">{sessions.map(s=><button type="button" key={s.key} disabled={busy} onClick={()=>void resume(s)}>
      <span>{s.title}</span>{s.ended && <small>{t('sessionEndedAdjective')}</small>}</button>)}</div> : <p>{t('noOtherSessionsInThisActivity')}</p>}
    {error && <p role="alert">{error}</p>}
    <div className="dialog-actions"><button type="button" disabled={busy} onClick={close}>{t('cancel')}</button></div>
  </Dialog>
}


export function TitleSuggestion({session, connected}: {session:Session; connected:boolean}) {
  const offer = session.titleOffer
  const [editing, setEditing] = useState(false)
  const [title, setTitle] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const editButton = useRef<HTMLButtonElement>(null)
  const restoreEditFocus = useRef(false)
  const [announcement,setAnnouncement] = useState('')
  const {busy, error, run, setError} = useAction()
  useLayoutEffect(()=>{
    if(editing){input.current?.focus();input.current?.select()}
    else if(restoreEditFocus.current){restoreEditFocus.current=false;editButton.current?.focus()}
  },[editing])
  function cancelEdit(){
    restoreEditFocus.current=true
    setError('')
    setEditing(false)
  }
  async function decide(decision: TitleDecision, name?:string){
    if(!offer || busy || !connected)return
    const result=await run(()=>window.mirai!.command(command('session.decideTitle',session.target,{offerId:offer.id,decision,...name!==undefined&&{title:name}})))
    if(result){
      setEditing(false)
      setAnnouncement(decision==='dismiss' ? t('suggestionDismissed') : decision==='edit' ? t('titleSaved') : t('titleAccepted'))
      document.getElementById(composerFieldId(session.key))?.focus()
    }
  }
  const visible = offer && !session.ended && !session.pendingRequests.length
  return <>
    <h1 className="sr-only">{session.title}</h1>
    <span className="sr-only" role="status">{announcement}</span>
    {visible && <div className="pending-dock">
      <section className="request-card question pending title-suggestion" aria-label={t('titleSuggestion')}>
        <header className="request-header">{t('titleSuggestion')}</header>
        {editing ? <form className="title-name-form" onKeyDown={e=>{if(e.key==='Escape'&&!busy){e.preventDefault();e.stopPropagation();cancelEdit()}}}
          onSubmit={e=>{e.preventDefault();void decide('edit',title)}}>
          <label>{t('sessionName')} <input ref={input} value={title} onChange={e=>setTitle(e.target.value)} required disabled={busy||!connected}/></label>
          <div className="request-actions">
            <button type="submit" className="primary" disabled={busy || !connected || !title.trim()}>{t('save')}</button>
            <button type="button" className="ghost-button" disabled={busy} onClick={cancelEdit}>{t('cancel')}</button>
          </div>
        </form> : <>
          <div className="request-options">
            {offer.names.map(name=><button key={name} type="button" className="request-option" disabled={!connected || busy}
              onClick={()=>void decide('accept',name)}>{name}</button>)}
          </div>
          <div className="request-actions">
            <button type="button" ref={editButton} className="ghost-button" disabled={!connected || busy}
              onClick={()=>{setError('');setTitle(offer.names[0]);setEditing(true)}}>{t('setAnotherName')}</button>
            <button type="button" className="ghost-button" disabled={!connected || busy} onClick={()=>void decide('dismiss')}>{t('dismiss')}</button>
          </div>
        </>}
        {error && <p className="request-error" role="alert">{error}</p>}
      </section>
    </div>}
  </>
}

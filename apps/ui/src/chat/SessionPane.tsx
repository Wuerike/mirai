import { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { command, type SessionViewConfirmation, type SessionViewStatus, type Target } from '@mirai/contracts'
import type { Session } from '../navigation'
import { t } from '../settings/text'
import { errorText } from '../ui/useAction'
import { composerFieldId, composerKey } from './composerTarget'
import { SessionView } from './SessionView'

const TerminalView=lazy(()=>import('../worktrees/TerminalView'))

type Snapshot={scope:string;sequence?:number;status?:SessionViewStatus;error?:string}

export function SessionPane({session,connected,archived,focused,children}:{
  session:Session; connected:boolean; archived?:boolean; focused:boolean; children:(locked:boolean,openTerminal?:(confirmation:SessionViewConfirmation)=>void)=>ReactNode
}) {
  const target=JSON.stringify(session.target)
  const provider=session.provider??'claude'
  const scope=composerKey(session.target)+provider
  const event=session.viewState
  const sequence=event?.sequence
  const [snapshot,setSnapshot]=useState<Snapshot>()
  const [transition,setTransition]=useState<'terminal'|'chat'>()
  const [requested,setRequested]=useState<SessionViewConfirmation>()
  const restoreFocus=useRef(false)
  const mutation=useRef(0)
  const runningTask=session.tasks.some(task=>task.state==='running')
  const pending=session.pendingRequests.length
  const queued=session.queue.items.length
  // Changes in the blockers can make the terminal available without a change of view.
  // biome-ignore lint/correctness/useExhaustiveDependencies: changes in the view, blockers and installation recheck the live status.
  useEffect(()=>{
    if(!connected||archived)return
    const currentMutation=mutation.current
    let active=true
    void window.mirai!.command(command('session.view',JSON.parse(target) as Target)).then(result=>{
      if(active&&mutation.current===currentMutation)setSnapshot({scope,sequence,status:result as SessionViewStatus})
    }).catch(error=>{
      if(active&&mutation.current===currentMutation)setSnapshot({scope,sequence,error:errorText(error)})
    })
    return ()=>{active=false}
  },[scope,target,sequence,connected,archived,session.running,runningTask,pending,queued])

  const fresh=snapshot?.scope===scope&&snapshot.sequence===sequence?snapshot:undefined
  const actual=fresh?.status??(event?.payload.provider===provider ? event.payload as SessionViewStatus : undefined)
  const current:SessionViewStatus=actual??{provider,view:'chat',phase:'idle',canOpenTerminal:false,canReturnToChat:false}
  const phase=transition==='terminal'&&current.phase==='idle' ? 'opening' : current.phase
  const status={...current,phase,canOpenTerminal:connected&&current.canOpenTerminal,canReturnToChat:connected&&current.canReturnToChat}
  const locked=phase!=='idle'
  useLayoutEffect(()=>{
    if(!locked&&focused&&restoreFocus.current){
      restoreFocus.current=false
      document.getElementById(composerFieldId(session.key))?.focus({preventScroll:true})
    }
  },[locked,focused,session.key])

  async function change(destination:'terminal'|'chat',confirmation?:SessionViewConfirmation) {
    mutation.current++
    setTransition(destination)
    try{
      if(destination==='chat')restoreFocus.current=true
      const result=await window.mirai!.command(command(
        destination==='terminal'?'session.viewTerminal':'session.viewChat',session.target,
        confirmation?{confirmation,confirmedPolicy:true}:{}))
      setSnapshot({scope,sequence,status:result as SessionViewStatus})
    } finally {
      setTransition(undefined)
    }
  }

  if(archived)return children(false)
  return <>
    <SessionView status={status} requested={requested} dismissRequested={()=>setRequested(undefined)} onTerminal={confirmation=>change('terminal',confirmation)} onChat={()=>change('chat')}/>
    {fresh?.error&&<p role="alert" className="chat-note">{fresh.error}</p>}
    {status.terminalId ?
      <Suspense fallback={<p role="status">{t('openingTerminal')}</p>}>
        <TerminalView target={session.target} terminalId={status.terminalId} focused={focused} interactive={phase==='terminal'}/>
      </Suspense> : children(locked,setRequested)}
  </>
}

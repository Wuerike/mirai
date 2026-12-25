import { Input, IconButton } from './ui'
import {createPortal} from 'react-dom'
import { t } from './settings/text'
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { useAction } from './ui/useAction'

export function InlineName({name,label,disabled,rename,finish,errorHost}:{name:string;label:string;disabled?:boolean;rename:(name:string)=>Promise<unknown>;finish:()=>void;errorHost?:HTMLElement|null}) {
  const [draft,setDraft]=useState(name)
  const {busy,error,setError,run}=useAction()
  const input=useRef<HTMLInputElement>(null)
  useLayoutEffect(()=>{input.current?.focus();input.current?.select()},[])
  return <form className="session-rename" data-density="compact" onSubmit={async event=>{
    event.preventDefault()
    if(busy||disabled||!draft.trim())return
    if(await run(async()=>{await rename(draft.trim());return true}))finish()
    else requestAnimationFrame(()=>input.current?.focus())
  }}>
    <Input ref={input} aria-label={label} value={draft} required disabled={busy||disabled}
      autoComplete="off" spellCheck={false} onChange={event=>{setError('');setDraft(event.target.value)}}
      onKeyDown={event=>{if(event.key==='Escape'&&!busy){event.preventDefault();finish()}}}/>
    <IconButton icon="check" type="submit" disabled={busy||disabled||!draft.trim()} label={t('saveName')} title={t('saveName')}/>
    <IconButton icon="close" disabled={busy} onClick={finish} label={t('cancel')} title={t('cancel')}/>
    {error&&(errorHost?createPortal(<p className="tab-rename-error" role="alert">{error}</p>,errorHost):<p role="alert">{error}</p>)}
  </form>
}

type Props = {
  kind:'sessão'|'terminal'; name:string; disabled?:boolean; children:ReactNode
  rename?:(name:string)=>Promise<unknown>; end?:()=>Promise<unknown>
}

export function ActivityItemRow({kind,name,disabled,children,rename,end}:Props) {
  const [editing,setEditing]=useState(false)
  const {busy,error,setError,run}=useAction()
  const row=useRef<HTMLDivElement>(null),restore=useRef('[data-rename-item]'),restorePending=useRef(false)
  useLayoutEffect(()=>{
    if(!editing&&restorePending.current){restorePending.current=false;row.current?.querySelector<HTMLElement>(restore.current)?.focus()}
  },[editing])
  function finish(){restorePending.current=true;setEditing(false)}
  function start(){
    restore.current=document.activeElement?.matches('.nav-session')?'.nav-session':'[data-rename-item]'
    setError('');setEditing(true)
  }
  const kindName=kind==='terminal' ? kind : t('sessionNoun')
  return <div className="session-row" ref={row}>{editing&&rename ? <InlineName name={name} label={kind==='terminal'?t('terminalName'):t('sessionName')}
    disabled={disabled} rename={rename} finish={finish}/> : <>{children}{(rename || end) && <div className="session-row-tools" data-density="compact">
      {rename && <IconButton icon="edit" data-rename-item disabled={busy || disabled} onClick={start} label={t('renameItemOfType', kindName, name)} title={t('renameNamedItem', kindName)}/>}
      {end && <IconButton icon="stop" data-end-session disabled={busy || disabled} onClick={()=>void run(end)} label={t('endItemOfType', kindName, name)} title={t('endNamedItem', kindName)}/>}
    </div>}</>}
    {error && <p role="alert">{error}</p>}
  </div>
}

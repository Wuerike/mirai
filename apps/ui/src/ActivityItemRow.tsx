import {IconButton,Notice,Recovery} from './ui'
import {t} from './settings/text'
import {useLayoutEffect,useRef,useState,type ReactNode} from 'react'
import type {Target} from '@mirai/contracts'
import {ActivityRename,useActivityEdit} from './workspaces/ActivityRename'
import {useAction} from './ui/useAction'

type Props={
  kind:'sessão'|'terminal';name:string;disabled?:boolean;children:ReactNode
  target?:Target;terminalId?:string;endDisabled?:boolean;end?:()=>Promise<unknown>
}

export function ActivityItemRow({kind,name,disabled,children,target,terminalId,endDisabled,end}:Props){
  const {edit,update}=useActivityEdit(target,terminalId)
  const [focus,setFocus]=useState(false)
  const {busy,error,setError,run}=useAction()
  const row=useRef<HTMLDivElement>(null),restore=useRef(edit?.restore??'[data-rename-item]'),restorePending=useRef(false)
  useLayoutEffect(()=>{
    if(!edit&&restorePending.current){
      restorePending.current=false
      row.current?.querySelector<HTMLElement>(restore.current)?.focus()
    }
  },[edit])
  function finish(restoreFocus:boolean){restorePending.current=restoreFocus;update()}
  function start(){
    restore.current=document.activeElement?.matches('.nav-session')?'.nav-session':'[data-rename-item]'
    setError('')
    setFocus(true)
    update({draft:name,base:name,restore:restore.current})
  }
  const kindName=kind==='terminal'?kind:t('sessionNoun')
  return <div className="session-row" ref={row}>{edit&&target?
    <ActivityRename target={target} terminalId={terminalId} edit={edit} update={update} focus={focus} disabled={disabled} finish={finish}/>:
    <>{children}{(target||end)&&<div className="session-row-tools" data-density="compact" data-action-surface="highlight">
      {target&&<IconButton icon="edit" data-rename-item disabled={busy||disabled} onClick={start} label={t('renameItemOfType',kindName,name)} title={t('renameNamedItem',kindName)}/>}
      {end&&<IconButton variant="danger" icon="stop" data-end-session disabled={busy||disabled||endDisabled} onClick={()=>void run(end)} label={t('endItemOfType',kindName,name)} title={t('endNamedItem',kindName)}/>}
    </div>}</>}
    {error&&<Recovery source={name}><Notice tone="error" role="alert">{error}</Notice></Recovery>}
  </div>
}

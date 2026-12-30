import {Recovery} from '../ui'
import { OrderedSection } from '../workspaces/OrderedSection'
import { stripKey } from '../tabs/useTabStrips'
import { t } from '../settings/text'
import {useEffect,useLayoutEffect,useMemo,useRef,useState,useSyncExternalStore} from 'react'
import {command,tabKey,type Target,type WorkspaceTab} from '@mirai/contracts'
import {Icon} from '../Icon'
import { ActivityItemRow } from '../ActivityItemRow'
import {terminalDirectory,type TerminalRecord} from './terminalRecovery'
import {TerminalIssue} from './TerminalIssue'

export type {TerminalRecord} from './terminalRecovery'
export function terminalTab(record:TerminalRecord):WorkspaceTab {
  return {kind:'terminal',target:record.target,name:record.name,path:record.path,terminalId:record.id}
}
export async function createTerminal(target:Target,reattach=false,action?:{command:string;intent:'review'|'execute'}) {
  return terminalTab(await window.mirai!.command(command(reattach?'terminal.open':'terminal.create',target,action)) as unknown as TerminalRecord)
}
const outstanding=new Map<string,ReturnType<typeof terminalDirectory>>()

export function Terminals({target,currentId,open,close}:{target:Target;currentId?:string;open:(item:WorkspaceTab)=>void;close:(id:string)=>void}) {
  const scope=stripKey(target)
  const {environmentId,workspaceId}=target
  const directory=useMemo(()=>outstanding.get(scope)??terminalDirectory({environmentId,workspaceId},request=>window.mirai!.command(request)),[scope,environmentId,workspaceId])
  const {items,cause,pending,busy,ended}=useSyncExternalStore(directory.subscribe,directory.snapshot)
  const [closed,setClosed]=useState('')
  const group=useRef<HTMLDivElement>(null)
  const trigger=useRef<{button:Element|null;id?:string;link?:HTMLElement|null}|null>(null)
  useEffect(()=>{
    if(!ended)return
    setClosed(ended.name)
    const timer=setTimeout(()=>setClosed(''),4500)
    return ()=>clearTimeout(timer)
  },[ended])
  useLayoutEffect(()=>{
    const previous=trigger.current
    if(!previous)return
    const {id,button,link}=previous
    if(id?pending.get(id)?.busy:busy)return
    trigger.current=null
    if(document.activeElement!==document.body&&document.activeElement!==button)return
    const row=id?group.current?.querySelector<HTMLElement>(`[data-terminal-id="${CSS.escape(id)}"]`):undefined
    const destination=row?.querySelector<HTMLElement>('[data-end-session]:enabled')??
      group.current?.querySelector<HTMLElement>('.nav-session:enabled')??
      link
    destination?.focus()
  },[pending,busy])
  function remember(id?:string){
    trigger.current={id,button:document.activeElement,link:group.current?.closest('.nav-activity')?.querySelector<HTMLElement>('.nav-activity-link')}
  }
  async function stop(item:TerminalRecord){
    remember(item.id)
    outstanding.set(scope,directory)
    try{
      await directory.stop(item,record=>close(tabKey(terminalTab(record))))
    }finally{
      if(!directory.snapshot().pending.size)outstanding.delete(scope)
    }
  }
  const rows=items.map(item=>pending.get(item.id)?.item??item)
  for(const {item} of pending.values())if(!items.some(row=>row.id===item.id))rows.push(item)
  if(!rows.length&&!cause&&!closed)return null
  return <div className="terminal-directory" ref={group}>
    {closed&&<p className="field-hint" role="status" data-terminal-ended>{t('shellEnded',closed)}</p>}
    {cause&&<Recovery><TerminalIssue cause={cause} stale={!!items.length} busy={busy} recover={()=>{
      remember()
      void directory.refresh()
    }}/></Recovery>}
    <OrderedSection scope={scope} kind="terminals" items={rows} identify={item=>item.id}>
      {(item,props)=>{
        const action=pending.get(item.id)
        const disabled=!!cause||!!action
        return <div key={item.id} data-terminal-id={item.id}>
          <ActivityItemRow kind="terminal" name={item.name} target={item.target} terminalId={item.id} disabled={disabled} end={()=>stop(item)}>
            <button type="button" className="nav-session" {...props} disabled={disabled} draggable={!disabled&&props.draggable}
              aria-current={currentId===item.id?'page':undefined} title={item.path}
              onClick={()=>open(terminalTab(item))}><Icon name="terminal"/><span>{t('terminalPrefix')} {item.name}</span></button>
          </ActivityItemRow>
          {action?.issue&&<Recovery source={item.name}><TerminalIssue issue={action.issue} cause={action.issue.cause} outcome={action.outcome} busy={action.busy} recover={()=>void stop(item)}/></Recovery>}
        </div>
      }}
    </OrderedSection>
  </div>
}

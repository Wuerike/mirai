import { OrderedSection } from '../workspaces/OrderedSection'
import { stripKey } from '../tabs/useTabStrips'
import { t } from '../settings/text'
import {useEffect,useState} from 'react'
import {command,tabKey,type Target,type WorkspaceTab} from '@mirai/contracts'
import {Icon} from '../Icon'
import { ActivityItemRow } from '../ActivityItemRow'
import { errorText } from '../ui/useAction'

export interface TerminalRecord {target:Target;name:string;path:string;id:string}
export function terminalTab(record:TerminalRecord):WorkspaceTab {
  return {kind:'terminal',target:record.target,name:record.name,path:record.path,terminalId:record.id}
}
export async function createTerminal(target:Target,reattach=false,action?:{command:string;intent:'review'|'execute'}) {
  return terminalTab(await window.mirai!.command(command(reattach?'terminal.open':'terminal.create',target,action)) as unknown as TerminalRecord)
}
export function Terminals({target,currentId,open,close}:{target:Target;currentId?:string;open:(item:WorkspaceTab)=>void;close:(id:string)=>void}) {
  const [items,setItems]=useState<TerminalRecord[]>([])
  const [closed,setClosed]=useState('')
  useEffect(()=>{
    if(!closed)return
    const timer=setTimeout(()=>setClosed(''),4500)
    return ()=>clearTimeout(timer)
  },[closed])
  const [error,setError]=useState('')
  const {workspaceId,environmentId}=target
  useEffect(()=>{
    let active=true,timer:ReturnType<typeof setTimeout>
    async function refresh(){
      try{
        const result=await window.mirai!.command(command('terminal.list',{workspaceId,environmentId}))
        if(active)setItems(result.terminals as TerminalRecord[])
      }catch(err){if(active)setError(errorText(err))}
      if(active)timer=setTimeout(()=>void refresh(),750)
    }
    void refresh()
    return ()=>{active=false;clearTimeout(timer)}
  },[workspaceId,environmentId])
  async function terminate(item:TerminalRecord){
    await window.mirai!.command(command('terminal.close',item.target,{id:item.id}))
    setClosed(item.name)
    setItems(list=>list.filter(t=>t.id!==item.id));close(tabKey(terminalTab(item)))
  }
  async function rename(item:TerminalRecord,name:string){
    await window.mirai!.command(command('terminal.rename',item.target,{id:item.id,name}))
    setItems(list=>list.map(t=>t.id===item.id ? {...t,name} : t))
  }
  if(!items.length && !error && !closed)return null
  return <>
    {closed&&<p className="field-hint" role="status">{t('shellEnded',closed)}</p>}
    <OrderedSection scope={stripKey(target)} kind="terminals" items={items} identify={item=>item.id}>
    {(item,props)=><ActivityItemRow kind="terminal" name={item.name} key={item.id} rename={name=>rename(item,name)} end={()=>terminate(item)}>
      <button type="button" className="nav-session" {...props} aria-current={currentId===item.id ? 'page' : undefined} title={item.path}
        onClick={()=>open(terminalTab(item))}><Icon name="terminal"/><span>{t('terminalPrefix')} {item.name}</span></button>
    </ActivityItemRow>}
    </OrderedSection>
    {error && <p role="alert">{error}</p>}</>
}

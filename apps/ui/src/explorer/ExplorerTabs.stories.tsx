import {ExplorerTabs, type ExplorerTab} from './ExplorerTabs'
import {ExplorerSearch} from './ExplorerSearch'
import {useRef, useState} from 'react'
import {t} from '../settings/text'

export default {title:'Ações'}

export function Explorador(){
  const field=useRef<HTMLInputElement>(null)
  const [query,setQuery]=useState('')
  const [open,setOpen]=useState(false)
  const [status,setStatus]=useState('')
  const [tab,select]=useState<ExplorerTab>('files')
  return <div className="right-sidebar" style={{width:300,maxWidth:'100%',minWidth:238,resize:'horizontal',overflow:'auto',background:'var(--explorer-bg)'}}>
    <ExplorerTabs selected={tab} select={select} changed={124} dot="pending"
      find={()=>{setOpen(true);requestAnimationFrame(()=>field.current?.select())}}
      collapseFolders={()=>setStatus(t('collapseFolders'))}/>
    {tab==='files'&&open&&<ExplorerSearch field={field} query={query} change={setQuery}
      close={()=>{
        setOpen(false)
        setQuery('')
        field.current?.closest('.right-sidebar')?.querySelector<HTMLButtonElement>('.explorer-tab[aria-selected=true]')?.focus()
      }}/>}
    <p role="status">{status}</p>
  </div>
}

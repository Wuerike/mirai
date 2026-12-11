import { lazy, Suspense, useEffect, useState } from 'react'
import { command, type Target } from '@mirai/contracts'
import type { OpenFile } from '../files/FileView'

import {createTerminal} from './Terminals'

export interface CheckoutTool {kind:'diff'|'terminal';target:Target; name:string;path:string;terminalId?:string}
export type WorkspaceItem = OpenFile | CheckoutTool
const TerminalView = lazy(()=>import('./TerminalView'))

export function ToolButtons({target,name,path,open}:{target:Target;name:string;path:string;open:(item:WorkspaceItem)=>void}) {
  const [busy,setBusy] = useState(false)
  const [feedback,setFeedback] = useState('')
  const [error,setError] = useState('')
  async function editor() {
    setBusy(true);setFeedback('');setError('')
    try {await window.mirai!.command(command('editor.open',target));setFeedback('Abertura solicitada ao VS Code')}
    catch (err) {setError(String(err))} finally {setBusy(false)}
  }
  return <><div className="tool-actions">
    <button type="button" onClick={()=>open({kind:'diff',target,name,path})}>Diff</button>
    <button type="button" onClick={()=>void createTerminal(target,true).then(tab=>open(tab as CheckoutTool)).catch(err=>setError(String(err)))}>Terminal</button>
    <button type="button" disabled={busy} onClick={()=>void editor()}>VS Code</button>
  </div>{feedback && <p role="status">{feedback}</p>}{error && <p role="alert">{error}</p>}</>
}

function DiffView({target}:{target:Target}) {
  const [revision,refresh] = useState(0)
  const [sections,setSections] = useState<[string,string][]>()
  const [error,setError] = useState('')
  useEffect(()=>{
    let active=true
    setError('')
    void window.mirai!.command(command('worktree.diff',target,{revision})).then(data=>{
      if (active) setSections([['Commits da atividade',String(data.committed)],['No índice',String(data.staged)],
        ['Alterações locais',String(data.working)]].filter((s):s is [string,string]=>!!s[1]))
    }).catch(err=>{if(active) setError(String(err))})
    return ()=>{active=false}
  },[target,revision])
  return <div className="diff-view"><button type="button" onClick={()=>refresh(n=>n+1)}>Atualizar diff</button>
    {error && <p role="alert">{error}</p>}
    {sections?.length === 0 && <p>Checkout sem alterações.</p>}
    {sections?.map(([label,diff])=><section key={label}><h3>{label}</h3><pre>{diff}</pre></section>)}
  </div>
}

export function Tools({item,onChat}:{item:CheckoutTool;onChat?:(target:Target)=>void}) {
  return <section>
    {item.kind==='diff' ? <DiffView target={item.target}/> :
      <Suspense fallback={<p role="status">Abrindo terminal…</p>}><TerminalView target={item.target} terminalId={item.terminalId} onChat={onChat}/></Suspense>}
  </section>
}

import { lazy, Suspense, useEffect, useState } from 'react'
import { command, type Target } from '@mirai/contracts'
import type { OpenFile } from '../files/FileView'
import { Icon } from '../Icon'
import { errorText } from '../ui/useAction'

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
    catch (err) {setError(errorText(err))} finally {setBusy(false)}
  }
  return <><div className="tool-actions">
    <button type="button" onClick={()=>open({kind:'diff',target,name,path})}><Icon name="diff"/>Diff</button>
    <button type="button" onClick={()=>void createTerminal(target,true).then(tab=>open(tab as CheckoutTool)).catch(err=>setError(errorText(err)))}><Icon name="terminal"/>Terminal</button>
    <button type="button" disabled={busy} onClick={()=>void editor()}><Icon name="code"/>VS Code</button>
  </div>{feedback && <p className="field-hint" role="status">{feedback}</p>}{error && <p role="alert">{error}</p>}</>
}

/** A unified diff with its additions and removals colored as in the chat's diff cards. */
function UnifiedDiff({text}:{text:string}) {
  let at=0
  return <div className="diff-card"><div className="diff-body unified">{text.replace(/\n$/,'').split('\n').map(line=>{
    const key=at
    at+=line.length+1
    const meta=/^(?:diff |index |--- |\+\+\+ |new file|deleted file|similarity|rename |old mode|new mode)/.test(line)
    const kind=meta ? ' meta' : line.startsWith('@@') ? ' hunk' : line.startsWith('+') ? ' added' : line.startsWith('-') ? ' removed' : ''
    return <div key={key} className={`diff-line${kind}`}>{line || ' '}</div>
  })}</div></div>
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
    }).catch(err=>{if(active) setError(errorText(err))})
    return ()=>{active=false}
  },[target,revision])
  return <div className="diff-view">
    <div className="actions"><button type="button" onClick={()=>refresh(n=>n+1)}><Icon name="refresh"/>Atualizar diff</button></div>
    {error && <p role="alert">{error}</p>}
    {!sections && !error && <p role="status">Carregando diff…</p>}
    {sections?.length === 0 && <p>Checkout sem alterações.</p>}
    {sections?.map(([label,diff])=><section key={label}><h2>{label}</h2><UnifiedDiff text={diff}/></section>)}
  </div>
}

export function Tools({item,onChat}:{item:CheckoutTool;onChat?:(target:Target)=>void}) {
  return <section className="tool-view">
    {item.kind==='diff' ? <DiffView target={item.target}/> :
      <Suspense fallback={<p className="tool-loading" role="status">Abrindo terminal…</p>}><TerminalView target={item.target} terminalId={item.terminalId} onChat={onChat}/></Suspense>}
  </section>
}

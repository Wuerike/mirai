import {TerminalViewIssue} from './TerminalViewIssue'
import {TerminalIssue} from './TerminalIssue'
import {useState} from 'react'
import {t} from '../settings/text'

export default {title:'Composições'}

export function RecuperacaoDeTerminais(){
  const [ready,setReady]=useState(false)
  return <section style={{maxWidth:320}}>
    <h2>{t('terminalPrefix')}</h2>
    {ready?<p data-ready role="status">Portal</p>:
      <TerminalIssue cause="serviceDisconnected" stale recover={()=>setReady(true)}/>}
  </section>
}

export function RecuperacaoDoTerminal(){
  const [ready,setReady]=useState(false)
  return <section style={{maxWidth:320}}>
    <h2>{t('interactiveTerminal')}</h2>
    {ready?<p data-ready role="status">Portal</p>:
      <TerminalViewIssue operation="terminal.read" cause="serviceDisconnected" state="unknown" recover={()=>setReady(true)}/>}
  </section>
}

export function RecuperacaoDaRevisaoDeComando(){
  const [ready,setReady]=useState(false)
  return <section style={{maxWidth:320}}>{ready?<p data-ready role="status">Mirai</p>:
    <TerminalViewIssue operation="terminal.submitReview" cause="revisionUnavailable" state="review" consumed recover={()=>setReady(true)}/>}</section>
}

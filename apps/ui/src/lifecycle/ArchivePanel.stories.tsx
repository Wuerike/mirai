import {DeletionIssue} from './DeletionIssue'
import {CleanupIssue} from './CleanupIssue'
import {MemoryIssue} from './MemoryIssue'
import {ArchiveRecovery} from './ArchiveRecovery'
import {useState} from 'react'
import {t} from '../settings/text'

export default {title:'Composições'}

export function RecuperacaoDoArquivo(){
  const [ready,setReady]=useState(false)
  return <section style={{maxWidth:560}}>
    <h2>{t('archiveActivity')}</h2>
    {ready?<p data-ready role="status">Portal</p>:
      <ArchiveRecovery operation="workspace.archive" outcome="unknown" cause="serviceDisconnected" recover={()=>setReady(true)}/>}
  </section>
}

export function RecuperacaoDaMemoria(){
  const [ready,setReady]=useState(false)
  return <section style={{maxWidth:560}}>
    <h2>{t('activityMemory')}</h2>
    {ready?<p data-ready role="status">Portal</p>:
      <MemoryIssue operation="memory.approve" outcome="unknown" cause="serviceDisconnected" recover={()=>setReady(true)}/>}
  </section>
}

export function RecuperacaoDaLimpeza(){
  const [ready,setReady]=useState(false)
  return <section style={{maxWidth:560}}>
    <h2>{t('removalPreview')}</h2>
    {ready?<p data-ready role="status">Portal</p>:
      <CleanupIssue operation="cleanup.confirm" outcome="unknown" cause="serviceDisconnected" recover={()=>setReady(true)}/>}
  </section>
}

export function RecuperacaoDaExclusao(){
  const [ready,setReady]=useState(false)
  return <section style={{maxWidth:560}}>
    <h2>{t('deleteActivity')}</h2>
    {ready?<p data-ready role="status">Portal</p>:
      <DeletionIssue outcome="unknown" cause="serviceDisconnected" recover={()=>setReady(true)}/>}
  </section>
}

import {SearchIssue} from './SearchIssue'
import {TrashIssue} from './TrashIssue'
import {TransferIssue} from './TransferIssue'
import {NameIssue} from './NameIssue'
import {TreeIssue} from './TreeIssue'
import {RootIssue} from './RootIssue'
import {useState} from 'react'
import {t} from '../settings/text'

export default {title:'Composições'}

export function RecuperacaoDasRaizes(){
  const [ready,setReady]=useState(false)
  return <section style={{maxWidth:320}}>
    <h2>{t('activityProjects')}</h2>
    {ready?<p data-ready role="status">Portal</p>:
      <RootIssue operation="workspace.projects" outcome="unavailable" cause="serviceDisconnected" recover={()=>setReady(true)}/>}
  </section>
}

export function RecuperacaoDaArvore(){
  const [ready,setReady]=useState(false)
  return <section style={{maxWidth:320}}>
    <h2>{t('drafts')}</h2>
    {ready?<p data-ready role="status">Portal</p>:
      <TreeIssue operation="files.list" cause="EACCES" recover={()=>setReady(true)}/>}
  </section>
}

export function RecuperacaoDeNomes(){
  const [ready,setReady]=useState(false)
  return <section style={{maxWidth:320}}>
    <h2>{t('newFile')}</h2>
    {ready?<p data-ready role="status">guide.txt</p>:
      <NameIssue operation="files.create" cause="anItemWithThatNameAlreadyExists" outcome="unchanged"
        recover={()=>setReady(true)} cancel={()=>setReady(true)}/>}
  </section>
}

export function RecuperacaoDeTransferencias(){
  const [ready,setReady]=useState(false)
  return <section style={{maxWidth:320}}>
    <h2>{t('paste')}</h2>
    {ready?<p data-ready role="status">guide.txt</p>:
      <TransferIssue operation="files.copy" cause="ENOSPC" outcome="changed" done={1} total={2}
        recover={()=>setReady(true)} cancel={()=>setReady(true)}/>}
  </section>
}

export function RecuperacaoDaLixeira(){
  const [ready,setReady]=useState(false)
  return <section style={{maxWidth:320}}>
    <h2>{t('moveToTrash')}</h2>
    {ready?<p data-ready role="status">guide.txt</p>:
      <TrashIssue operation="files.trash" cause="couldNotMoveToTrash" outcome="changed" done={1} total={2}
        recover={()=>setReady(true)}/>}
  </section>
}

export function RecuperacaoDaBusca(){
  const [ready,setReady]=useState(false)
  return <section style={{maxWidth:320}}>
    <h2>{t('fileSearch')}</h2>
    {ready?<p data-ready role="status">guide.txt</p>:
      <SearchIssue cause="EACCES" inaccessible={2} recover={()=>setReady(true)}/>}
  </section>
}

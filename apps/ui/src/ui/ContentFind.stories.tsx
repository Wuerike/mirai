import {ContentFindIssue, useContentFind} from '../ContentFind'
import {useRef, useState} from 'react'
import {t} from '../settings/text'

export default {title:'Composições'}

export function RecuperacaoDaBuscaNoConteudo(){
  const [ready,setReady]=useState(false)
  return <section style={{maxWidth:320}}>
    <h2>{t('findInContent')}</h2>
    {ready?<p data-ready role="status">Portal</p>:
      <ContentFindIssue operation="content.find" recover={()=>setReady(true)}/>}
  </section>
}

function FindSample({name}:{name:string}){
  const content=useRef<HTMLDivElement>(null)
  const find=useContentFind(content,content)
  return <section className="workspace-pane-content" style={{minHeight:180}}>
    {find.bar}
    <div ref={content} tabIndex={-1} data-find-sample>
      <h2>{name}</h2>
      <p>Mirai · <strong>Portal</strong></p>
      <p>Portal</p>
    </div>
  </section>
}

export function BuscasIndependentes(){
  return <div style={{display:'grid',gap:16,gridTemplateColumns:'1fr 1fr'}}>
    <FindSample name="A"/><FindSample name="B"/>
  </div>
}

import MarkdownEditor from './MarkdownEditor'
import {SnippetIssue} from './SnippetIssue'
import {DraftCopyIssue,DraftRecovery} from './DraftRecovery'
import {SaveAsConflict} from './SaveUntitledDialog'
import {SaveAsIssue} from './SaveAsIssue'
import {QueryIssue} from './QueryIssue'
import {ImageIssue} from './ImageIssue'
import {MarkdownIssue} from './MarkdownIssue'
import {FileIssue} from './FileIssue'
import {CloseDraftIssue} from './UnsavedDialog'
import {useState} from 'react'
import {Button} from '../ui'
import {t} from '../settings/text'

export default {title:'Composições'}

export function RecuperacaoDeDocumentos(){
  const [ready,setReady]=useState(false)
  return <section style={{maxWidth:320}}>
    <h2>{t('drafts')}</h2>
    {ready?<p data-ready role="status">Portal</p>:
      <FileIssue operation="files.hold" cause="EACCES" recover={()=>setReady(true)}/>}
  </section>
}

export function RecuperacaoDoCodigo(){
  const [ready,setReady]=useState(false)
  return <section style={{maxWidth:320}}>
    <h2>{t('untitledFileName',1)}</h2>
    {ready?<p data-ready role="status">Portal</p>:
      <FileIssue operation="draft.put" cause="EACCES" state="unknown" untitled hasText recover={()=>setReady(true)}/>}
  </section>
}

export function RecuperacaoDoMarkdown(){
  const [ready,setReady]=useState(false)
  return <section style={{maxWidth:320}}>
    <h2>{t('markdownDocument')}</h2>
    {ready?<p data-ready role="status">Portal</p>:
      <MarkdownIssue operation="markdown.load" cause="unknown" recover={()=>setReady(true)} source={()=>setReady(true)}/>}
  </section>
}

export function RecuperacaoDaImagem(){
  const [ready,setReady]=useState(false)
  return <section style={{maxWidth:320}}>
    <h2>Portal.png</h2>
    {ready?<p data-ready role="status">Portal</p>:
      <ImageIssue operation="files.readBinary" cause="EACCES" recover={()=>setReady(true)} reveal={()=>setReady(true)}/>}
  </section>
}

export function RecuperacaoDaConsulta(){
  const [ready,setReady]=useState(false)
  return <section style={{maxWidth:320}}>
    <h2>SQL</h2>
    {ready?<p data-ready role="status">Portal</p>:
      <QueryIssue cause="querySyntax" line={2} stale recover={()=>setReady(true)}/>}
  </section>
}

export function RecuperacaoDeSalvarComo(){
  const [ready,setReady]=useState(false)
  return <section style={{maxWidth:320}}>
    <h2>{t('saveUntitledAs')}</h2>
    {ready?<p data-ready role="status">Portal</p>:
      <SaveAsIssue issue={{intent:'saveAs',operation:'files.list',cause:'EACCES',outcome:'unavailable',
        attempts:[{operation:'files.list',result:'failed'}]}} recover={()=>setReady(true)}/>}
  </section>
}

function mockDisk(){
  const previous=window.mirai
  const files=new Map([['docs/portal.txt','Portal 2']])
  window.mirai={subscribe:()=>()=>{},pickFolders:async()=>[],command:async request=>{
    const name=String(request.payload.path)
    const path=`/demo/${name}`
    if(request.action==='files.create'){
      files.set(name,String(request.payload.content))
      return {path,identities:['demo']}
    }
    return {path,content:files.get(name)}
  }}
  return ()=>{window.mirai=previous}
}

export const ConflitoAoSalvar={
  beforeEach:mockDisk,
  render:function Conflict(){
    const [open,show]=useState(true)
    return open?<DraftRecovery file={{kind:'file',target:{environmentId:'demo',workspaceId:'demo'},path:'docs/portal.txt'}}
      text="Portal 1" canCompare conflict={{disk:'Portal 2',changed:false,saving:false,overwrite:()=>show(false)}}/>:
      <Button onClick={()=>show(true)}>{t('save')}</Button>
  },
}

export const DivergenciaAoSalvarComo={
  beforeEach:mockDisk,
  render:function Conflict(){
    const [open,show]=useState(true)
    return open?<SaveAsConflict file={{kind:'file',target:{environmentId:'demo',workspaceId:'demo'},path:'docs/portal.txt'}}
      text="Portal 1" onClose={()=>show(false)} onDiscard={()=>show(false)}/>:
      <Button onClick={()=>show(true)}>{t('saveAsReview')}</Button>
  },
}

export function RecuperacaoDeAlteracoesPendentes(){
  const [ready,setReady]=useState(false)
  return <section className="pending-story" style={{maxWidth:320}}>
    <h2>{t('saveChangesToFile','Portal.txt')}</h2>
    {ready?<p data-ready role="status">Portal</p>:<>
      <CloseDraftIssue issue={{intent:'checkDraft',operation:'draft.read',cause:'EACCES',outcome:'unknown',
        attempts:[{operation:'draft.read',result:'failed'}]}}/>
      <Button onClick={()=>setReady(true)}>{t('closeDraftCheck')}</Button>
    </>}
  </section>
}

export function RecuperacaoDeCopia(){
  const [ready,setReady]=useState(false)
  return <section style={{maxWidth:320}}>
    <h2>{t('saveCopy')}</h2>
    {ready?<p data-ready role="status">Portal</p>:
      <DraftCopyIssue issue={{intent:'saveCopy',operation:'files.create',cause:'serviceDisconnected',outcome:'unknown',
        attempts:[{operation:'files.create',result:'failed'},{operation:'files.nameStatus',result:'failed'}]}} recovery={()=>setReady(true)}/>}
  </section>
}

export function RecuperacaoDeTrecho(){
  const [ready,setReady]=useState(false)
  return <section style={{maxWidth:320}}>
    <h2>{t('sendSelection')}</h2>
    {ready?<p data-ready role="status">Portal</p>:
      <SnippetIssue issue={{intent:'sendSelection',operation:'composer.draft.write',cause:'ENOSPC',outcome:'unchanged',
        attempts:[{operation:'composer.draft.write',result:'failed'}]}} recover={()=>setReady(true)} cancel={()=>setReady(true)}/>}
  </section>
}

export function RecuperacaoDoMenuDeBlocos(){
  const [ready,setReady]=useState(false)
  return <section style={{maxWidth:320}}>{ready?<p data-ready role="status">Mirai</p>:
    <MarkdownIssue operation="markdown.block" cause="unknown" recover={()=>setReady(true)} source={()=>setReady(true)}/>}</section>
}

export function SecoesELinks(){
  const [text,edit]=useState('# Portal\n\n## API\n\n[config.json](./config(v2).json)\n\n### JSON\n\n{}\n\n# UI\n\n[App.tsx](./App.tsx)')
  const [destination,setDestination]=useState('')
  return <section className="workspace-pane-content" style={{display:'flex',flexDirection:'column',height:520}}>
    <MarkdownEditor target={{environmentId:'story'}} tab="sections" path="guide.md" value={text}
      openFile={path=>setDestination(path)} openSource={()=>{}} onChange={edit}/>
    <output>{destination}</output>
  </section>
}
